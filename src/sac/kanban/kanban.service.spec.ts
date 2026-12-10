import { kanbanService, movimentoDaTransicao } from './kanban.service';
import type { kanbanRepository } from './kanban.repository';
import type { MidiasService } from '../midias/midias.service';
import type { KanbanAvisosService } from './kanban-avisos.service';

describe('kanbanService.getKanban', () => {
  it('agrupa os atendimentos nas quatro etapas e devolve createdAt como string', async () => {
    const etapas = ['aguardando_atendimento', 'em_analise', 'aguardando_terceiro', 'finalizado'];
    const repo = {
      findMany: jest.fn().mockResolvedValue(
        etapas.map((etapa, i) => ({ id: `k${i}`, etapa, createdAt: BigInt(1700000000000 + i) })),
      ),
      findMinionByKanbanIds: jest.fn().mockResolvedValue([]),
    } as unknown as kanbanRepository;
    const midias = { listarPorKanbanIds: jest.fn().mockResolvedValue(new Map()) } as unknown as MidiasService;

    const service = new kanbanService(repo, midias, {} as KanbanAvisosService);
    const result = await service.getKanban();

    expect(Object.keys(result)).toEqual(etapas);
    for (const etapa of etapas) {
      const lista = result[etapa as keyof typeof result];
      expect(lista).toHaveLength(1);
      expect(typeof lista[0].createdAt).toBe('string');
    }
  });
});

describe('kanbanService.createKanban: dataVenda e itensReclamados', () => {
  function montar() {
    const repo = {
      findById: jest.fn().mockResolvedValue({ id: 'k1', etapa: 'em_analise' }),
      update: jest.fn().mockResolvedValue({}),
      salvarMinions: jest.fn(),
    } as unknown as kanbanRepository;
    const midias = { sincronizarEntradas: jest.fn() } as unknown as MidiasService;
    const service = new kanbanService(repo, midias, {} as KanbanAvisosService);
    const gravado = () => (repo.update as jest.Mock).mock.calls[0][1];
    return { service, gravado };
  }

  it.each(['2026-12-04', '2026-12-04T00:00:00.000Z'])('"%s" grava o dia 04', async (dataVenda) => {
    const { service, gravado } = montar();
    await service.createKanban({ id: 'k1', dataVenda });
    expect(gravado().dataVenda).toEqual(new Date('2026-12-04T00:00:00.000Z'));
  });

  it('"" grava null', async () => {
    const { service, gravado } = montar();
    await service.createKanban({ id: 'k1', dataVenda: '', itensReclamados: [] });
    expect(gravado().dataVenda).toBeNull();
    expect(gravado().itensReclamados).toBeNull();
  });

  it('lista suja sai só com as seis chaves e os tipos certos', async () => {
    const { service, gravado } = montar();
    await service.createKanban({
      id: 'k1',
      itensReclamados: [
        { venda: 587373, item: '1', codigo: 27044, descricao: 'PALHETA', quantidade: '2', quantidadeVendida: 3, lixo: 'x' },
        null,
      ],
    });
    expect(gravado().itensReclamados).toEqual([
      { venda: '587373', item: 1, codigo: '27044', descricao: 'PALHETA', quantidade: 2, quantidadeVendida: 3 },
    ]);
  });

  it('payload sem os campos não os envia', async () => {
    const { service, gravado } = montar();
    await service.createKanban({ id: 'k1', etapa: 'em_analise' });
    expect(gravado().dataVenda).toBeUndefined();
    expect(gravado().itensReclamados).toBeUndefined();
    expect(gravado().notasDevolucao).toBeUndefined();
  });

  it('item com nota leva a chave nota aparada; nota vazia não cria a chave', async () => {
    const { service, gravado } = montar();
    const base = { venda: '587373', item: 1, codigo: '27044', descricao: 'PALHETA', quantidade: 1, quantidadeVendida: 1 };
    await service.createKanban({
      id: 'k1',
      itensReclamados: [{ ...base, nota: ' Cupom 123456 ' }, { ...base, item: 2, nota: '  ' }],
    });
    expect(gravado().itensReclamados).toEqual([{ ...base, nota: 'Cupom 123456' }, { ...base, item: 2 }]);
    expect(Object.keys(gravado().itensReclamados[1])).toHaveLength(6);
  });

  it('notasDevolucao suja sai só com as sete chaves; item sem chave é descartado', async () => {
    const { service, gravado } = montar();
    await service.createKanban({
      id: 'k1',
      notasDevolucao: [
        { chave: '51261212345678000199550010000012341000012345', numero: 1234, serie: 1, emitente: 'CLIENTE X',
          cnpj: '12345678000199', dataEmissao: '2026-12-08T10:00:00-04:00', valor: '150.5', lixo: 'x' },
        { numero: '999' },
        null,
      ],
    });
    expect(gravado().notasDevolucao).toEqual([
      { chave: '51261212345678000199550010000012341000012345', numero: '1234', serie: '1', emitente: 'CLIENTE X',
        cnpj: '12345678000199', dataEmissao: '2026-12-08', valor: 150.5 },
    ]);
  });

  it.each([[[]], [null], ['x']])('notasDevolucao %p grava null', async (notasDevolucao) => {
    const { service, gravado } = montar();
    await service.createKanban({ id: 'k1', notasDevolucao });
    expect(gravado().notasDevolucao).toBeNull();
  });
});

describe('movimentoDaTransicao', () => {
  it.each([
    [null, 'aguardando_atendimento', 'Atendimento aberto'],
    ['aguardando_atendimento', 'em_analise', 'Atendimento iniciado'],
    ['em_analise', 'aguardando_terceiro', 'Aguardando terceiro'],
    ['aguardando_terceiro', 'em_analise', 'Atendimento retomado'],
    ['em_analise', 'finalizado', 'Atendimento concluído: troca do produto'],
    ['finalizado', 'em_analise', 'Atendimento reaberto'],
    ['em_analise', 'aguardando_atendimento', 'Voltou para solicitado'],
    ['em_analise', 'em_analise', null],
  ])('%s -> %s = %s', (antes, depois, esperado) => {
    expect(movimentoDaTransicao(antes, depois, 'troca do produto')).toBe(esperado);
  });
});

describe('kanbanService: movimento na troca de etapa', () => {
  function montar(etapaAtual: string | null, criarAtualizacao = jest.fn().mockResolvedValue({})) {
    const repo = {
      findById: jest.fn().mockResolvedValue(etapaAtual ? { id: 'k1', etapa: etapaAtual, solucao: 'antiga' } : null),
      update: jest.fn().mockResolvedValue({}),
      updateEtapa: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({ id: 'k9', etapa: 'aguardando_atendimento' }),
      salvarMinions: jest.fn(),
      criarAtualizacao,
    } as unknown as kanbanRepository;
    const midias = { sincronizarEntradas: jest.fn() } as unknown as MidiasService;
    const avisos = { cardCriado: jest.fn(), cardFinalizado: jest.fn() } as unknown as KanbanAvisosService;
    return { service: new kanbanService(repo, midias, avisos), criarAtualizacao, repo, midias };
  }

  it('updateEtapa grava o movimento com o autor', async () => {
    const { service, criarAtualizacao } = montar('aguardando_atendimento');
    await service.updateEtapa('k1', 'em_analise', 'Ana');
    expect(criarAtualizacao).toHaveBeenCalledWith({ kanbanId: 'k1', tipo: 'movimento', texto: 'Atendimento iniciado', autor: 'Ana' });
  });

  it('PUT com etapa nova grava o movimento; a conclusão leva a solução enviada', async () => {
    const { service, criarAtualizacao } = montar('em_analise');
    await service.createKanban({ id: 'k1', etapa: 'finalizado', solucao: 'troca', autorMovimento: 'Forjado' }, 'Bia');
    expect(criarAtualizacao).toHaveBeenCalledWith({ kanbanId: 'k1', tipo: 'movimento', texto: 'Atendimento concluído: troca', autor: 'Bia' });
  });

  it('PUT sem etapa ou com a mesma etapa não grava movimento', async () => {
    const { service, criarAtualizacao } = montar('em_analise');
    await service.createKanban({ id: 'k1' });
    await service.createKanban({ id: 'k1', etapa: 'em_analise' });
    expect(criarAtualizacao).not.toHaveBeenCalled();
  });

  it('atendimento novo grava "Atendimento aberto" com o usuário da sessão', async () => {
    const { service, criarAtualizacao } = montar(null);
    await service.createKanban({ id: 'k9', etapa: 'aguardando_atendimento', quemCriou: 'Outro' }, 'Caio');
    expect(criarAtualizacao).toHaveBeenCalledWith({ kanbanId: 'k9', tipo: 'movimento', texto: 'Atendimento aberto', autor: 'Caio' });
  });

  it('upload que falha não impede o movimento nem o aviso de conclusão', async () => {
    const { service, criarAtualizacao, repo, midias } = montar('em_analise');
    (midias.sincronizarEntradas as jest.Mock).mockRejectedValue(new Error('minio fora'));
    await expect(service.createKanban({ id: 'k1', etapa: 'finalizado', solucao: 'troca' }, 'Bia')).rejects.toThrow('minio fora');
    expect(criarAtualizacao).toHaveBeenCalledWith({ kanbanId: 'k1', tipo: 'movimento', texto: 'Atendimento concluído: troca', autor: 'Bia' });
    expect(repo.findById).toHaveBeenCalledTimes(3);
  });

  it('falha ao gravar o movimento não derruba o PUT', async () => {
    const { service, repo } = montar('em_analise', jest.fn().mockRejectedValue(new Error('tabela não existe')));
    await expect(service.createKanban({ id: 'k1', etapa: 'aguardando_terceiro' })).resolves.toEqual({ ok: true, updated: true });
    await expect(service.updateEtapa('k1', 'finalizado')).resolves.toEqual({ ok: true });
    expect(repo.update).toHaveBeenCalled();
  });
});
