import { Injectable, Logger } from '@nestjs/common';
import { kanbanRepository, MinionEntrada } from './kanban.repository';
import { MidiasService } from '../midias/midias.service';
import { KanbanAvisosService } from './kanban-avisos.service';

type Etapa = 'aguardando_atendimento' | 'em_analise' | 'aguardando_terceiro' | 'finalizado';

/**
 * Aceita `minion` como lista ou como objeto único (o front manda das duas formas).
 * Retorna null quando o campo não veio no payload — nesse caso o update é parcial
 * e os minions atuais não devem ser tocados.
 */
function normalizarMinions(valor: unknown): MinionEntrada[] | null {
  if (valor === undefined) return null;
  if (valor === null) return [];

  const lista = Array.isArray(valor) ? valor : [valor];
  return lista
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      docTypeLabel: typeof item.docTypeLabel === 'string' ? item.docTypeLabel : '',
      descricao: typeof item.descricao === 'string' ? item.descricao : '',
    }));
}

/** Item da venda do Celta que o cliente reclamou (gravado na lista `itensReclamados`). */
export type ItemReclamado = {
  venda: string;
  item: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  quantidadeVendida: number;
  /** Nota de venda do item: "158080" ou "Cupom 123456". Só existe quando preenchida. */
  nota?: string;
};

/** NF-e de devolução emitida pelo cliente, vinculada ao atendimento (lista `notasDevolucao`). */
export type NotaDevolucao = {
  chave: string;
  numero: string;
  serie: string;
  emitente: string;
  cnpj: string;
  /** AAAA-MM-DD */
  dataEmissao: string;
  valor: number;
};

/**
 * Data da venda (coluna date). Ausente = undefined (update não mexe);
 * "", null ou inválida = null; usa só o AAAA-MM-DD do começo do texto, o que
 * cobre o ISO completo que o GET /kanban devolve e o front reenvia.
 */
export function normalizarDataVenda(valor: unknown): Date | null | undefined {
  if (valor === undefined) return undefined;
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(valor)) return null;
  const dia = new Date(`${valor.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(dia.getTime()) ? null : dia;
}

/**
 * Lista de itens reclamados (jsonb). Ausente = undefined; não lista ou lista
 * vazia = null; cada item sai só com as seis chaves e os tipos do contrato.
 */
export function normalizarItensReclamados(valor: unknown): ItemReclamado[] | null | undefined {
  if (valor === undefined) return undefined;
  if (!Array.isArray(valor) || valor.length === 0) return null;
  const texto = (v: unknown) => (v == null ? '' : String(v));
  const numero = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return valor
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => {
      const nota = texto(item.nota).trim();
      return {
        venda: texto(item.venda),
        item: numero(item.item),
        codigo: texto(item.codigo),
        descricao: texto(item.descricao),
        quantidade: numero(item.quantidade),
        quantidadeVendida: numero(item.quantidadeVendida),
        ...(nota ? { nota } : {}),
      };
    });
}

/**
 * Notas de devolução vinculadas (jsonb). Ausente = undefined; não lista ou
 * lista vazia = null; cada item sai só com as sete chaves do contrato e item
 * sem chave de acesso é descartado.
 */
export function normalizarNotasDevolucao(valor: unknown): NotaDevolucao[] | null | undefined {
  if (valor === undefined) return undefined;
  if (!Array.isArray(valor) || valor.length === 0) return null;
  const texto = (v: unknown) => (v == null ? '' : String(v).trim());
  const lista = valor
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !!texto(item.chave))
    .map((item) => ({
      chave: texto(item.chave),
      numero: texto(item.numero),
      serie: texto(item.serie),
      emitente: texto(item.emitente),
      cnpj: texto(item.cnpj),
      dataEmissao: texto(item.dataEmissao).slice(0, 10),
      valor: Number.isFinite(Number(item.valor)) ? Number(item.valor) : 0,
    }));
  return lista.length ? lista : null;
}

/**
 * Texto do movimento que a troca de etapa grava na linha do tempo.
 * Sem `antes` = atendimento novo; etapa igual = null (nada a gravar).
 */
export function movimentoDaTransicao(
  antes: string | null | undefined,
  depois: string | null | undefined,
  solucao?: string | null,
): string | null {
  if (!antes) return 'Atendimento aberto';
  if (antes === depois) return null;
  if (depois === 'finalizado') {
    const texto = (solucao ?? '').trim();
    return texto ? `Atendimento concluído: ${texto}` : 'Atendimento concluído';
  }
  if (antes === 'finalizado') return 'Atendimento reaberto';
  if (depois === 'aguardando_terceiro') return 'Aguardando terceiro';
  if (depois === 'em_analise') return antes === 'aguardando_terceiro' ? 'Atendimento retomado' : 'Atendimento iniciado';
  return 'Voltou para solicitado';
}

@Injectable()
export class kanbanService {
  private readonly logger = new Logger(kanbanService.name);

  constructor(
    private readonly repo: kanbanRepository,
    private readonly midias: MidiasService,
    private readonly avisos: KanbanAvisosService,
  ) {}

  /**
   * Avisa quem abriu o card quando ele ENTRA em `finalizado` (não quando um
   * card já concluído é apenas editado). Fire-and-forget: o card já está
   * gravado e a promessa só resolve usuários; nunca volta erro para a rota.
   */
  private avisarSeFinalizou(antes: string | null | undefined, depois: string | null | undefined, id: string) {
    if (depois !== 'finalizado' || antes === 'finalizado') {
      if (depois === 'finalizado') this.logger.log(`card ${id} já estava finalizado — sem novo aviso`);
      return;
    }
    this.logger.log(`card ${id}: ${antes ?? '(novo)'} → finalizado, avisando quem criou`);
    void this.repo
      .findById(id)
      .then((card) => (card ? this.avisos.cardFinalizado(card) : undefined))
      .catch((e) => console.warn(`[avisos] card ${id} finalizado: ${(e as Error).message}`));
  }

  /**
   * Grava o movimento da troca de etapa na linha do tempo. Não gera aviso e
   * nunca derruba a gravação do atendimento: falha vira só um aviso no log.
   */
  private async gravarMovimento(
    kanbanId: string,
    antes: string | null | undefined,
    depois: string | null | undefined,
    autor: string | null | undefined,
    solucao?: string | null,
  ) {
    const texto = movimentoDaTransicao(antes, depois, solucao);
    if (!texto) return;
    try {
      await this.repo.criarAtualizacao({ kanbanId, tipo: 'movimento', texto, autor: autor?.trim() || null });
    } catch (e) {
      this.logger.warn(`card ${kanbanId}: movimento "${texto}" não gravado: ${(e as Error).message}`);
    }
  }

  async deleteKanban(id: string) {
    // Limpa os objetos no bucket antes de remover o card
    // (o cascade do banco não alcança o MinIO).
    await this.midias.removerTodasDoKanban(id);
    // A FK de sac_kanban_minion é NO ACTION: sem apagar antes, o delete falha.
    await this.repo.removerMinion(id);
    await this.repo.delete(id);
    return { ok: true };
  }

  async getKanban() {
    const kanbans = await this.repo.findMany();
    const ids = kanbans.map((k) => k.id);
    const midiasPorKanban = await this.midias.listarPorKanbanIds(ids);

    const minionsPorKanban = new Map<string, { docTypeLabel: string; descricao: string }[]>();
    for (const row of await this.repo.findMinionByKanbanIds(ids)) {
      const item = { docTypeLabel: row.docTypeLabel, descricao: row.descricao };
      const lista = minionsPorKanban.get(row.sac_kanban_id);
      if (lista) lista.push(item);
      else minionsPorKanban.set(row.sac_kanban_id, [item]);
    }

    const result: Record<Etapa, any[]> = {
      aguardando_atendimento: [],
      em_analise: [],
      aguardando_terceiro: [],
      finalizado: [],
    };

    for (const k of kanbans) {
      const midias = midiasPorKanban.get(k.id) ?? [];
      // Cria cópia e converte BigInt para string
      const kCopy = {
        ...k,
        createdAt: typeof k.createdAt === 'bigint' ? k.createdAt.toString() : k.createdAt,
        // `imagens` continua sendo string[] para não quebrar o frontend atual;
        // `midias` traz key, tipo e mime para quem já consome o formato novo.
        imagens: midias.map((m) => m.url),
        midias,
        minion: minionsPorKanban.get(k.id) ?? [],
      };
      const etapa = (kCopy as any).etapa ?? (kCopy.data && (kCopy.data as any).etapa);
      if (Object.hasOwn(result, etapa)) result[etapa as Etapa].push(kCopy);
    }

    return result;
  }

  async updateEtapa(id: string, etapa: Etapa, autor?: string | null) {
    const anterior = await this.repo.findById(id);
    await this.repo.updateEtapa(id, etapa);
    // Sem `anterior` o card não existe: não há transição a registrar.
    if (anterior) await this.gravarMovimento(id, anterior.etapa, etapa, autor, anterior.solucao);
    this.avisarSeFinalizou(anterior?.etapa, etapa, id);
    return { ok: true };
  }

  /** `autor` = nome do usuário da sessão (x-user-id); vai como autor do movimento. */
  async createKanban(data: any, autor?: string | null) {
    // Converte timestamp para ISO-8601 se necessário
    if (data.data && typeof data.data === 'string' && /^\d+$/.test(data.data)) {
      data.data = new Date(Number(data.data)).toISOString();
    }
    // `data` vazio/inválido derrubaria o PUT inteiro no Prisma (DateTime): o
    // front manda "" quando conclui um card recém-criado sem recarregar a
    // tela. No update, ausente = mantém o valor; no create, assume agora.
    if (data.data === '' || data.data === null || (typeof data.data === 'string' && Number.isNaN(Date.parse(data.data)))) {
      delete data.data;
    }
    if (!data.id || !(await this.repo.findById(data.id))) {
      data.data ??= new Date().toISOString();
    }
    data.dataVenda = normalizarDataVenda(data.dataVenda);
    data.itensReclamados = normalizarItensReclamados(data.itensReclamados);
    data.notasDevolucao = normalizarNotasDevolucao(data.notasDevolucao);

    // null = campo ausente no payload, então os minions atuais ficam como estão.
    const minions = normalizarMinions(data.minion);

    if (data.id) {
      const existing = await this.repo.findById(data.id);
      if (existing) {
        await this.repo.update(data.id, data);
        // Movimento e aviso logo depois da etapa gravada, antes das mídias: se o upload
        // falhar, a nova tentativa já encontra a etapa trocada e não registraria mais nada.
        // Etapa ausente no payload = não mudou.
        if (data.etapa && existing.etapa) {
          await this.gravarMovimento(data.id, existing.etapa, data.etapa, autor, data.solucao ?? existing.solucao);
        }
        // O front conclui pelo PUT completo (solução + etapa), não pela rota de etapa.
        this.avisarSeFinalizou(existing.etapa, data.etapa, data.id);
        // Só mexe nas mídias quando elas vierem no payload: sem essa checagem,
        // um update parcial (ex.: apenas a etapa) apagaria os anexos existentes.
        await this.midias.sincronizarEntradas(data.id, data.imagens);
        if (minions) await this.repo.salvarMinions(data.id, minions);
        return { ok: true, updated: true };
      }
    }

    const created = await this.repo.create(data);
    // Antes das mídias, pelo mesmo motivo do update.
    await this.gravarMovimento(created.id, null, created.etapa, autor);
    // Fato gravado → avisa o setor Sac (sem await: fire-and-forget).
    this.avisos.cardCriado(created);
    // Card que já nasce concluído (raro) também avisa quem abriu.
    this.avisarSeFinalizou(null, created.etapa, created.id);
    await this.midias.sincronizarEntradas(created.id, data.imagens);
    if (minions) await this.repo.salvarMinions(created.id, minions);
    return { ok: true, created: true };
  }
}
