import { Prisma } from '@prisma/client';
import { kanbanRepository } from './kanban.repository';
import type { PrismaService } from '../../prisma/prisma.service';

describe('kanbanRepository: dataVenda e itensReclamados', () => {
  function montar() {
    const prisma = {
      sac_kanban: { create: jest.fn().mockResolvedValue({}), update: jest.fn().mockResolvedValue({}) },
    } as unknown as PrismaService;
    const repo = new kanbanRepository(prisma);
    const dataDe = (fn: unknown) => (fn as jest.Mock).mock.calls[0][0].data;
    return { prisma, repo, dataDe };
  }
  const dia = new Date('2026-12-04T00:00:00.000Z');
  const itens = [{ venda: '587373', item: 1, codigo: '27044', descricao: 'PALHETA', quantidade: 1, quantidadeVendida: 1 }];

  it('create e update levam os dois campos ao Prisma', async () => {
    const { prisma, repo, dataDe } = montar();
    await repo.create({ id: 'k1', dataVenda: dia, itensReclamados: itens });
    await repo.update('k1', { dataVenda: dia, itensReclamados: itens });
    for (const fn of [prisma.sac_kanban.create, prisma.sac_kanban.update]) {
      expect(dataDe(fn).dataVenda).toEqual(dia);
      expect(dataDe(fn).itensReclamados).toEqual(itens);
    }
  });

  it('null em itensReclamados vira Prisma.DbNull nos dois', async () => {
    const { prisma, repo, dataDe } = montar();
    await repo.create({ id: 'k1', dataVenda: null, itensReclamados: null });
    await repo.update('k1', { dataVenda: null, itensReclamados: null });
    for (const fn of [prisma.sac_kanban.create, prisma.sac_kanban.update]) {
      expect(dataDe(fn).dataVenda).toBeNull();
      expect(dataDe(fn).itensReclamados).toBe(Prisma.DbNull);
    }
  });

  it('notasDevolucao: null vira Prisma.DbNull e lista passa igual, nos dois', async () => {
    const notas = [{ chave: '5126', numero: '1', serie: '1', emitente: 'X', cnpj: '1', dataEmissao: '2026-12-08', valor: 1 }];
    for (const [entrada, esperado] of [[null, Prisma.DbNull], [notas, notas]] as const) {
      const { prisma, repo, dataDe } = montar();
      await repo.create({ id: 'k1', notasDevolucao: entrada });
      await repo.update('k1', { notasDevolucao: entrada });
      for (const fn of [prisma.sac_kanban.create, prisma.sac_kanban.update]) {
        expect(dataDe(fn).notasDevolucao).toEqual(esperado);
      }
    }
  });

  it('ausente no update fica undefined (não mexe na coluna)', async () => {
    const { prisma, repo, dataDe } = montar();
    await repo.update('k1', { etapa: 'em_analise' });
    expect(dataDe(prisma.sac_kanban.update).dataVenda).toBeUndefined();
    expect(dataDe(prisma.sac_kanban.update).itensReclamados).toBeUndefined();
    expect(dataDe(prisma.sac_kanban.update).notasDevolucao).toBeUndefined();
  });
});
