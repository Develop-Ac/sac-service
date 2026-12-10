import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Documento do scan-service vinculado ao card. */
export interface MinionEntrada {
  docTypeLabel?: string | null;
  descricao?: string | null;
}

@Injectable()
export class kanbanRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ------------------------------------------------------------- minion

  async findMinionByKanbanIds(kanbanIds: string[]) {
    if (kanbanIds.length === 0) return [];
    return this.prisma.sac_kanban_minion.findMany({
      where: { sac_kanban_id: { in: kanbanIds } },
    });
  }

  /**
   * Substitui os minions do card: apaga os atuais e grava os novos.
   * A lista recebida é a verdade — o que não vier nela some.
   */
  async salvarMinions(kanbanId: string, minions: MinionEntrada[]) {
    await this.removerMinion(kanbanId);
    if (minions.length === 0) return [];

    return this.prisma.sac_kanban_minion.createMany({
      data: minions.map((m) => ({
        id: randomUUID(),
        docTypeLabel: m.docTypeLabel ?? '',
        descricao: m.descricao ?? '',
        sac_kanban_id: kanbanId,
      })),
    });
  }

  async removerMinion(kanbanId: string) {
    return this.prisma.sac_kanban_minion.deleteMany({
      where: { sac_kanban_id: kanbanId },
    });
  }

  // As mídias são carregadas pelo kanbanService via MidiasService,
  // que resolve cada anexo em URL pré-assinada do bucket.
  async findMany() {
    return this.prisma.sac_kanban.findMany();
  }

  async findById(id: string) {
    return this.prisma.sac_kanban.findUnique({ where: { id } });
  }

  async update(id: string, data: any) {
    // Atualiza o kanban normalmente (sem o campo imagem)
    const updated = await this.prisma.sac_kanban.update({
      where: { id },
      data: {
        data: data.data,
        tipo: data.tipo,
        custo: data.custo,
        title: data.title,
        venda: data.venda,
        cliente: data.cliente,
        solucao: data.solucao,
        vendedor: data.vendedor,
        createdAt: data.createdAt,
        reclamacao: data.reclamacao,
        dataSolucao: data.dataSolucao,
        itemReclamado: data.itemReclamado,
        dptoResponsavel: data.dptoResponsavel,
        etapa: data.etapa,
        devolucao: data.devolucao,
        notaOuCupomFiscal: data.notaOuCupomFiscal,
        notaDevolucao: data.notaDevolucao,
        credito: data.credito,
        numeroDacte: data.numeroDacte,
        devolutivaSac: data.devolutivaSac,
        telefone: data.telefone,
        responsavel: data.responsavel,
        freteIda: data.freteIda,
        freteVolta: data.freteVolta,
        dataVenda: data.dataVenda,
        // Json? não aceita null cru: DbNull grava NULL na coluna.
        itensReclamados: data.itensReclamados === null ? Prisma.DbNull : data.itensReclamados,
        notasDevolucao: data.notasDevolucao === null ? Prisma.DbNull : data.notasDevolucao,
        // Quem abriu não muda depois; só grava se vier no payload (e não
        // vazio) para um update parcial não apagar o valor original.
        quemCriou: typeof data.quemCriou === 'string' && data.quemCriou.trim() ? data.quemCriou : undefined
      }
    });

    // As mídias são sincronizadas pelo kanbanService (banco + bucket).
    return updated;
  }

  async updateEtapa(id: string, etapa: string) {
    return this.prisma.sac_kanban.update({
      where: { id },
      data: { etapa }
    });
  }

  async create(data: any) {
    // Cria o kanban sem imagens
    const created = await this.prisma.sac_kanban.create({
      data: {
        id: data.id, // Ensure data.id is provided when calling create
        data: data.data,
        tipo: data.tipo,
        custo: data.custo,
        title: data.title,
        venda: data.venda,
        cliente: data.cliente,
        solucao: data.solucao,
        vendedor: data.vendedor,
        createdAt: data.createdAt,
        reclamacao: data.reclamacao,
        dataSolucao: data.dataSolucao,
        itemReclamado: data.itemReclamado,
        dptoResponsavel: data.dptoResponsavel,
        etapa: data.etapa,
        devolucao: data.devolucao,
        notaOuCupomFiscal: data.notaOuCupomFiscal,
        notaDevolucao: data.notaDevolucao,
        credito: data.credito,
        numeroDacte: data.numeroDacte,
        devolutivaSac: data.devolutivaSac,
        telefone: data.telefone,
        responsavel: data.responsavel,
        freteIda: data.freteIda,
        freteVolta: data.freteVolta,
        dataVenda: data.dataVenda,
        // Json? não aceita null cru: DbNull grava NULL na coluna.
        itensReclamados: data.itensReclamados === null ? Prisma.DbNull : data.itensReclamados,
        notasDevolucao: data.notasDevolucao === null ? Prisma.DbNull : data.notasDevolucao,
        // Nome do usuário logado na intranet que abriu o card (alvo do aviso
        // de conclusão).
        quemCriou: data.quemCriou ?? null
      }
    });

    // As mídias são sincronizadas pelo kanbanService (banco + bucket).
    return created;
  }
  async delete(id: string) {
    return this.prisma.sac_kanban.delete({ where: { id } });
  }

  // ------------------------------------------------------- linha do tempo

  async criarAtualizacao(dados: { kanbanId: string; tipo: 'postagem' | 'movimento'; texto: string; autor: string | null }) {
    return this.prisma.sac_kanban_atualizacoes.create({
      data: { kanban_id: dados.kanbanId, tipo: dados.tipo, texto: dados.texto, autor: dados.autor },
    });
  }

  /** Da mais nova para a mais velha (id crescente acompanha created_at). */
  async listarAtualizacoes(kanbanId: string) {
    return this.prisma.sac_kanban_atualizacoes.findMany({
      where: { kanban_id: kanbanId },
      orderBy: { id: 'desc' },
    });
  }

  async buscarAtualizacao(id: number) {
    return this.prisma.sac_kanban_atualizacoes.findUnique({ where: { id } });
  }

  async apagarAtualizacao(id: number) {
    return this.prisma.sac_kanban_atualizacoes.delete({ where: { id } });
  }
}
