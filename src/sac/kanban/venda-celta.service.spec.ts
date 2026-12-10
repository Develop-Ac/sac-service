import { VendaCeltaService } from './venda-celta.service';
import type { ErpApiService } from './erp-api.service';

// Fatos reais do Celta (05/12/2026): venda 587373 da empresa 3 e a nota 159403 da empresa 1.
const OBS_587373 =
  'Pedido do balcao\r\nIntranet ORC-008485 - vendedor 359 LEANDRO CAVALCANTE\r\nAlcada: desconto liberado';

const venda587373 = {
  NFS: 587373,
  DT_EMISSAO: '2026-12-04',
  STATUS: 2,
  DT_CANCELAMENTO: null,
  CLI_CODIGO: 32768,
  REP_CODIGO: 200,
  OBSERVACAO: OBS_587373,
  CLI_NOME: 'CLIENTE TESTE',
  CELULAR: ' 65999990000 ',
  FONE: '6533330000',
  CPF_CNPJ: '012.345.678-90',
};

type Dados = {
  vendas?: any[];
  reps?: any[];
  itensVenda?: any[];
  notas?: any[];
  itensNota?: any[];
};

function montar(d: Dados = {}) {
  const pedir = jest.fn(async (caminho: string, params: any) => {
    if (caminho === '/erp/representantes') return d.reps ?? [{ REP_CODIGO: 200, REP_NOME: 'FERNANDO' }];
    if (caminho === '/erp/nf-saida' && params.empresa === 3) return d.vendas ?? [venda587373];
    if (caminho === '/erp/nfs-itens' && params.empresa === 3) {
      return d.itensVenda ?? [
        { NFS: 587373, ITEM: 1, PRO_CODIGO: 27044, QUANTIDADE: 1, QTDE_DEVOLVIDA: 0, PRO_DESCRICAO: 'FAROL X' },
      ];
    }
    if (caminho === '/erp/nf-saida' && params.empresa === 1) {
      return d.notas ?? [
        { NFS: 492298, NOTA_FISCAL: 159403, SERIE: '1', MODELO: '55', DT_EMISSAO: '2026-12-04', TOTAL_NOTA: 350.5 },
      ];
    }
    if (caminho === '/erp/nfs-itens' && params.empresa === 1) {
      return d.itensNota ?? [
        { NFS: 492298, PRO_CODIGO: 11226 },
        { NFS: 492298, PRO_CODIGO: 27044 },
      ];
    }
    throw new Error(`pedido inesperado: ${caminho} ${JSON.stringify(params)}`);
  });
  const service = new VendaCeltaService({ pedir } as unknown as ErpApiService);
  return { service, pedir };
}

const pedido = (pedir: jest.Mock, caminho: string, empresa?: number) =>
  pedir.mock.calls.find(([c, p]) => c === caminho && p.empresa === empresa)?.[1];

describe('VendaCeltaService.buscar', () => {
  it('venda válida: cabeçalho, vendedor do orçamento, item e nota sugerida', async () => {
    const { service, pedir } = montar();
    const r = await service.buscar(['587373']);

    expect(r.vendas).toEqual([
      {
        venda: '587373',
        situacao: 'ok',
        dataVenda: '2026-12-04',
        cliente: { codigo: 32768, nome: 'CLIENTE TESTE', telefone: '65999990000', documento: '01234567890' },
        vendedor: 'Faturada p/ FERNANDO, realizada por LEANDRO CAVALCANTE',
        itens: [
          { venda: '587373', item: 1, codigo: '27044', descricao: 'FAROL X', quantidadeVendida: 1, quantidadeDevolvida: 0 },
        ],
      },
    ]);
    expect(r.dataVenda).toBe('2026-12-04');
    expect(r.cliente?.codigo).toBe(32768);
    expect(r.vendedor).toBe('Faturada p/ FERNANDO, realizada por LEANDRO CAVALCANTE');
    expect(r.notas).toEqual([
      { numero: 159403, serie: '1', tipo: 'nfe', emissao: '2026-12-04', valor: 350.5, produtosEmComum: 1, codigos: ['27044'] },
    ]);
    expect(r.avisos).toEqual([]);

    expect(pedido(pedir, '/erp/nf-saida', 3)).toMatchObject({ f: 'NFS:em:587373', limite: 5 });
    expect(pedido(pedir, '/erp/nf-saida', 3).campos).not.toContain('representante');
    expect(pedido(pedir, '/erp/nf-saida', 3).campos).toContain('cliente.CPF_CNPJ');
    expect(pedido(pedir, '/erp/representantes')).toMatchObject({ f: 'REP_CODIGO:em:200' });
    expect(pedido(pedir, '/erp/nfs-itens', 3)).toMatchObject({ f: 'NFS:em:587373', ordenar: 'NFS,ITEM' });
    expect(pedido(pedir, '/erp/nfs-itens', 1)).toMatchObject({ f: 'NFS:em:492298' });
  });

  it('representante sem nome no cadastro: vendedor fica só quem realizou a venda', async () => {
    const { service } = montar({ reps: [] });
    const r = await service.buscar(['587373']);
    expect(r.vendedor).toBe('LEANDRO CAVALCANTE');
  });

  it('janela da nota: mesmo cliente, da venda até +30 dias, sem cancelada, ordem ascendente', async () => {
    const { pedir, service } = montar();
    await service.buscar(['587373']);
    expect(pedido(pedir, '/erp/nf-saida', 1)).toMatchObject({
      f: ['CLI_CODIGO:igual:32768', 'DT_EMISSAO:entre:2026-12-04,2027-01-03', 'DT_CANCELAMENTO:nulo'],
      ordenar: 'DT_EMISSAO',
      limite: 300,
    });
  });

  it('todo pedido com empresa: venda e itens dela na 3, nota e itens dela na 1', async () => {
    const { pedir, service } = montar();
    await service.buscar(['587373']);
    for (const [caminho, params] of pedir.mock.calls) {
      if (caminho === '/erp/representantes') continue;
      expect([1, 3]).toContain(params.empresa);
    }
    expect(pedir.mock.calls.filter(([, p]) => p.empresa === 3)).toHaveLength(2);
    expect(pedir.mock.calls.filter(([, p]) => p.empresa === 1)).toHaveLength(2);
  });

  it('cancelada, em aberto e inexistente: só o motivo, sem itens nem notas', async () => {
    const { service, pedir } = montar({
      vendas: [
        { ...venda587373, NFS: 1, STATUS: 3, DT_CANCELAMENTO: '2026-12-05' },
        { ...venda587373, NFS: 2, STATUS: 2, DT_CANCELAMENTO: '2026-12-05' },
        { ...venda587373, NFS: 3, STATUS: 1 },
      ],
    });
    const r = await service.buscar(['1', '2', '3', '4']);

    expect(r.vendas).toEqual([
      { venda: '1', situacao: 'cancelada', motivo: 'Venda 1 está cancelada no Celta.' },
      { venda: '2', situacao: 'cancelada', motivo: 'Venda 2 está cancelada no Celta.' },
      { venda: '3', situacao: 'em_aberto', motivo: 'Venda 3 ainda está em aberto no Celta (pré-venda).' },
      { venda: '4', situacao: 'nao_encontrada', motivo: 'Venda 4 não encontrada no Celta.' },
    ]);
    expect(r).toMatchObject({ dataVenda: null, cliente: null, vendedor: null, notas: [], avisos: [] });
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('orçamento do mesmo vendedor que faturou: só o nome', async () => {
    const { service } = montar({
      vendas: [{ ...venda587373, OBSERVACAO: 'Intranet ORC-008485 - vendedor 200 FERNANDO\r\nAlcada: x' }],
    });
    expect((await service.buscar(['587373'])).vendedor).toBe('FERNANDO');
  });

  it('observação sem a linha do orçamento: só o nome', async () => {
    const { service } = montar({ vendas: [{ ...venda587373, OBSERVACAO: 'Entregar pela manha' }] });
    expect((await service.buscar(['587373'])).vendedor).toBe('FERNANDO');
  });

  it('telefone: celular; na falta, o fixo; sem nenhum, vazio', async () => {
    const semCelular = montar({ vendas: [{ ...venda587373, CELULAR: '  ' }] });
    expect((await semCelular.service.buscar(['587373'])).cliente?.telefone).toBe('6533330000');

    const semNada = montar({ vendas: [{ ...venda587373, CELULAR: null, FONE: null }] });
    expect((await semNada.service.buscar(['587373'])).cliente?.telefone).toBe('');
  });

  it('notas: mais produtos em comum primeiro, depois a mais antiga; sem produto em comum ou modelo fora fica de fora', async () => {
    const { service } = montar({
      vendas: [venda587373, { ...venda587373, NFS: 587388, DT_EMISSAO: '2026-12-03' }],
      itensVenda: [
        { NFS: 587373, ITEM: 1, PRO_CODIGO: 27044, QUANTIDADE: 1, QTDE_DEVOLVIDA: 0, PRO_DESCRICAO: 'FAROL X' },
        { NFS: 587388, ITEM: 1, PRO_CODIGO: 11226, QUANTIDADE: 2, QTDE_DEVOLVIDA: 0, PRO_DESCRICAO: 'LANTERNA Y' },
      ],
      notas: [
        { NFS: 10, NOTA_FISCAL: 100, SERIE: '1', MODELO: '65', DT_EMISSAO: '2026-12-03', TOTAL_NOTA: 10 },
        { NFS: 11, NOTA_FISCAL: 101, SERIE: '1', MODELO: '55', DT_EMISSAO: '2026-12-05', TOTAL_NOTA: 20 },
        { NFS: 12, NOTA_FISCAL: 102, SERIE: '1', MODELO: '55', DT_EMISSAO: '2026-12-02', TOTAL_NOTA: 30 },
        { NFS: 13, NOTA_FISCAL: 103, SERIE: '1', MODELO: '55', DT_EMISSAO: '2026-12-06', TOTAL_NOTA: 40 },
        { NFS: 14, NOTA_FISCAL: 104, SERIE: '1', MODELO: '57', DT_EMISSAO: '2026-12-06', TOTAL_NOTA: 50 },
        { NFS: 15, NOTA_FISCAL: null, SERIE: '1', MODELO: '55', DT_EMISSAO: '2026-12-06', TOTAL_NOTA: 60 },
      ],
      itensNota: [
        { NFS: 10, PRO_CODIGO: 27044 },
        { NFS: 11, PRO_CODIGO: 27044 },
        { NFS: 11, PRO_CODIGO: 11226 },
        { NFS: 12, PRO_CODIGO: 11226 },
        { NFS: 13, PRO_CODIGO: 99999 },
        { NFS: 14, PRO_CODIGO: 27044 },
      ],
    });
    const r = await service.buscar(['587373', '587388']);

    expect(r.notas.map((n) => [n.numero, n.tipo, n.produtosEmComum])).toEqual([
      [101, 'nfe', 2],
      [102, 'nfe', 1],
      [100, 'cupom', 1],
    ]);
    // 27044 está nas notas 101 e 100: aparece nos códigos das duas.
    expect(r.notas.map((n) => [n.numero, [...n.codigos].sort()])).toEqual([
      [101, ['11226', '27044']],
      [102, ['11226']],
      [100, ['27044']],
    ]);
  });

  it('documento: CNPJ mascarado sai só com dígitos; sem cadastro, vazio', async () => {
    const cnpj = montar({ vendas: [{ ...venda587373, CPF_CNPJ: ' 12.345.678/0001-90 ' }] });
    expect((await cnpj.service.buscar(['587373'])).cliente?.documento).toBe('12345678000190');

    const sem = montar({ vendas: [{ ...venda587373, CPF_CNPJ: null }] });
    expect((await sem.service.buscar(['587373'])).cliente?.documento).toBe('');
  });

  it('janela começa na venda mais antiga', async () => {
    const { service, pedir } = montar({
      vendas: [venda587373, { ...venda587373, NFS: 587388, DT_EMISSAO: '2026-12-20' }],
    });
    await service.buscar(['587388', '587373']);
    expect(pedido(pedir, '/erp/nf-saida', 1).f[1]).toBe('DT_EMISSAO:entre:2026-12-04,2027-01-03');
  });

  it('vendas de clientes diferentes: aviso e cabeçalho da primeira pedida', async () => {
    const { service, pedir } = montar({
      vendas: [venda587373, { ...venda587373, NFS: 586970, CLI_CODIGO: 47164, CLI_NOME: 'OUTRO' }],
    });
    const r = await service.buscar(['586970', '587373']);

    expect(r.cliente?.codigo).toBe(47164);
    expect(r.avisos).toEqual([
      'As vendas são de clientes diferentes: 586970 (cliente 47164), 587373 (cliente 32768). Os dados do atendimento são os da venda 586970.',
    ]);
    expect(pedido(pedir, '/erp/nf-saida', 1).f[0]).toBe('CLI_CODIGO:igual:47164');
  });
});
