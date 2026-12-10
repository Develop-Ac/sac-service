import { Injectable } from '@nestjs/common';
import { ErpApiService } from './erp-api.service';

/* =============================================================================
   BUSCA DA VENDA NO CELTA (atendimento do SAC)
   -----------------------------------------------------------------------------
   O "Nº da venda" do atendimento é a NFS da EMPRESA 3 (venda/pré-venda, sem
   nota). A nota ou cupom é outra NFS, na EMPRESA 1, e não há coluna que ligue as
   duas: a nota sugerida é a do mesmo cliente, emitida entre a data da venda e
   30 dias depois, com ao menos um produto das vendas.

   O vendedor que fez o orçamento só aparece na OBSERVACAO da venda, na linha
   que a intranet grava: `Intranet ORC-008485 - vendedor 359 LEANDRO CAVALCANTE`.
   ============================================================================= */

export type ItemVenda = {
  venda: string;
  item: number;
  codigo: string;
  descricao: string;
  quantidadeVendida: number;
  quantidadeDevolvida: number;
};
/** documento = CPF_CNPJ do Celta só com dígitos (a API do ERP devolve com máscara). */
export type ClienteVenda = { codigo: number; nome: string; telefone: string; documento: string };
export type VendaCelta =
  | { venda: string; situacao: 'ok'; dataVenda: string; cliente: ClienteVenda; vendedor: string; itens: ItemVenda[] }
  | { venda: string; situacao: 'cancelada' | 'em_aberto' | 'nao_encontrada'; motivo: string };
export type NotaSugerida = {
  numero: number;
  serie: string;
  tipo: 'nfe' | 'cupom';
  emissao: string;
  valor: number;
  produtosEmComum: number;
  /** Códigos dos produtos que a nota tem em comum com as vendas pedidas. */
  codigos: string[];
};
export type RespostaVendaCelta = {
  vendas: VendaCelta[];
  dataVenda: string | null;
  cliente: ClienteVenda | null;
  vendedor: string | null;
  notas: NotaSugerida[];
  avisos: string[];
};

type VendaOk = Extract<VendaCelta, { situacao: 'ok' }>;

const EMPRESA_VENDA = 3;
const EMPRESA_NOTA = 1;
const DIAS_JANELA_NOTA = 30;
const ORCAMENTO_NA_OBSERVACAO = /Intranet ORC-\d+ - vendedor (\d+) ([^\r\n]+)/i;

function dataIso(valor: unknown): string {
  if (valor == null || valor === '') return '';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor).slice(0, 10);
}

function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

const texto = (v: unknown) => String(v ?? '').trim();

@Injectable()
export class VendaCeltaService {
  constructor(private readonly erp: ErpApiService) {}

  async buscar(numeros: string[]): Promise<RespostaVendaCelta> {
    const linhas = await this.erp.pedir('/erp/nf-saida', {
      empresa: EMPRESA_VENDA,
      campos:
        'NFS,DT_EMISSAO,STATUS,DT_CANCELAMENTO,CLI_CODIGO,REP_CODIGO,OBSERVACAO,cliente.CLI_NOME,cliente.CELULAR,cliente.FONE,cliente.CPF_CNPJ',
      f: `NFS:em:${numeros.join(',')}`,
      limite: 5,
    });
    const porNumero = new Map(linhas.map((l) => [texto(l.NFS), l]));
    const validas = numeros.map((n) => porNumero.get(n)).filter((l) => l && situacao(l) === 'ok');

    // Nome do vendedor à parte: REPRESENTANTES repete o código por empresa e,
    // como relação da venda, multiplicaria a linha.
    const nomes = new Map<string, string>();
    if (validas.length) {
      const codigos = [...new Set(validas.map((l) => texto(l.REP_CODIGO)).filter(Boolean))];
      if (codigos.length) {
        const reps = await this.erp.pedir('/erp/representantes', {
          campos: 'REP_CODIGO,REP_NOME',
          f: `REP_CODIGO:em:${codigos.join(',')}`,
        });
        for (const r of reps) {
          const cod = texto(r.REP_CODIGO);
          if (!nomes.get(cod) && texto(r.REP_NOME)) nomes.set(cod, texto(r.REP_NOME));
        }
      }
    }

    const itensPorVenda = new Map<string, ItemVenda[]>();
    if (validas.length) {
      const itens = await this.erp.pedir('/erp/nfs-itens', {
        empresa: EMPRESA_VENDA,
        campos: 'NFS,ITEM,PRO_CODIGO,QUANTIDADE,QTDE_DEVOLVIDA,produto.PRO_DESCRICAO',
        f: `NFS:em:${validas.map((l) => texto(l.NFS)).join(',')}`,
        ordenar: 'NFS,ITEM',
        limite: 1000,
      });
      for (const i of itens) {
        const venda = texto(i.NFS);
        const lista = itensPorVenda.get(venda) ?? [];
        lista.push({
          venda,
          item: Number(i.ITEM),
          codigo: texto(i.PRO_CODIGO),
          descricao: texto(i.PRO_DESCRICAO),
          quantidadeVendida: Number(i.QUANTIDADE || 0),
          quantidadeDevolvida: Number(i.QTDE_DEVOLVIDA || 0),
        });
        itensPorVenda.set(venda, lista);
      }
    }

    const vendas: VendaCelta[] = numeros.map((venda) => {
      const l = porNumero.get(venda);
      if (!l) return { venda, situacao: 'nao_encontrada', motivo: `Venda ${venda} não encontrada no Celta.` };
      const s = situacao(l);
      if (s === 'cancelada') return { venda, situacao: s, motivo: `Venda ${venda} está cancelada no Celta.` };
      if (s === 'em_aberto') {
        return { venda, situacao: s, motivo: `Venda ${venda} ainda está em aberto no Celta (pré-venda).` };
      }
      return {
        venda,
        situacao: 'ok',
        dataVenda: dataIso(l.DT_EMISSAO),
        cliente: {
          codigo: Number(l.CLI_CODIGO),
          nome: texto(l.CLI_NOME),
          telefone: texto(l.CELULAR) || texto(l.FONE),
          documento: texto(l.CPF_CNPJ).replace(/\D/g, ''),
        },
        vendedor: vendedor(l, nomes),
        itens: itensPorVenda.get(venda) ?? [],
      };
    });

    const ok = vendas.filter((v): v is VendaOk => v.situacao === 'ok');
    if (!ok.length) return { vendas, dataVenda: null, cliente: null, vendedor: null, notas: [], avisos: [] };

    const [cabeca] = ok;
    const avisos: string[] = [];
    if (new Set(ok.map((v) => v.cliente.codigo)).size > 1) {
      const lista = ok.map((v) => `${v.venda} (cliente ${v.cliente.codigo})`).join(', ');
      avisos.push(`As vendas são de clientes diferentes: ${lista}. Os dados do atendimento são os da venda ${cabeca.venda}.`);
    }

    return {
      vendas,
      dataVenda: cabeca.dataVenda,
      cliente: cabeca.cliente,
      vendedor: cabeca.vendedor,
      notas: await this.notasSugeridas(ok, cabeca.cliente.codigo),
      avisos,
    };
  }

  /** Notas e cupons do cliente na empresa 1, da venda mais antiga até 30 dias depois, com produto em comum. */
  private async notasSugeridas(vendas: VendaOk[], cliente: number): Promise<NotaSugerida[]> {
    const inicio = vendas.map((v) => v.dataVenda).sort()[0];
    // Ordem ascendente de propósito: DESC no Firebird é muito mais lento; o recorte de período limita o volume.
    const linhas = await this.erp.pedir('/erp/nf-saida', {
      empresa: EMPRESA_NOTA,
      campos: 'NFS,NOTA_FISCAL,SERIE,MODELO,DT_EMISSAO,TOTAL_NOTA',
      f: [`CLI_CODIGO:igual:${cliente}`, `DT_EMISSAO:entre:${inicio},${somarDias(inicio, DIAS_JANELA_NOTA)}`, 'DT_CANCELAMENTO:nulo'],
      ordenar: 'DT_EMISSAO',
      limite: 300,
    });
    const candidatas = linhas.filter((l) => ['55', '65'].includes(texto(l.MODELO)) && texto(l.NOTA_FISCAL));
    if (!candidatas.length) return [];

    const itens = await this.erp.pedir('/erp/nfs-itens', {
      empresa: EMPRESA_NOTA,
      campos: 'NFS,PRO_CODIGO',
      f: `NFS:em:${candidatas.map((l) => texto(l.NFS)).join(',')}`,
      limite: 5000,
    });
    const daVenda = new Set(vendas.flatMap((v) => v.itens.map((i) => i.codigo)));
    const comuns = new Map<string, Set<string>>();
    for (const i of itens) {
      const codigo = texto(i.PRO_CODIGO);
      if (!daVenda.has(codigo)) continue;
      const nfs = texto(i.NFS);
      comuns.set(nfs, (comuns.get(nfs) ?? new Set()).add(codigo));
    }

    return candidatas
      .map((l) => {
        const codigos = [...(comuns.get(texto(l.NFS)) ?? [])];
        return {
          numero: Number(l.NOTA_FISCAL),
          serie: texto(l.SERIE),
          tipo: texto(l.MODELO) === '55' ? ('nfe' as const) : ('cupom' as const),
          emissao: dataIso(l.DT_EMISSAO),
          valor: Number(l.TOTAL_NOTA || 0),
          produtosEmComum: codigos.length,
          codigos,
        };
      })
      .filter((n) => n.produtosEmComum > 0)
      .sort((a, b) => b.produtosEmComum - a.produtosEmComum || a.emissao.localeCompare(b.emissao));
  }
}

/** STATUS 1 = pré-venda em aberto, 2 = concluída, 3 = cancelada. */
function situacao(l: any): 'ok' | 'cancelada' | 'em_aberto' {
  if (Number(l.STATUS) === 3 || texto(l.DT_CANCELAMENTO)) return 'cancelada';
  return Number(l.STATUS) === 2 ? 'ok' : 'em_aberto';
}

/** Quem faturou e, se o orçamento da intranet foi de outro vendedor, quem vendeu. */
function vendedor(l: any, nomes: Map<string, string>): string {
  const faturou = nomes.get(texto(l.REP_CODIGO)) ?? '';
  const orc = ORCAMENTO_NA_OBSERVACAO.exec(String(l.OBSERVACAO ?? ''));
  if (!orc || orc[1] === texto(l.REP_CODIGO)) return faturou;
  // Representante sem nome no cadastro: fica só quem vendeu, sem "Faturada p/ ," vazio.
  return faturou ? `Faturada p/ ${faturou}, realizada por ${orc[2].trim()}` : orc[2].trim();
}
