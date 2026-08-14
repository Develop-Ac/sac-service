import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class kanbanRepository {
  constructor(private readonly prisma: PrismaService) {}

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
        responsavel: data.responsavel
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
        responsavel: data.responsavel
      }
    });

    // As mídias são sincronizadas pelo kanbanService (banco + bucket).
    return created;
  }
  async delete(id: string) {
    return this.prisma.sac_kanban.delete({ where: { id } });
  }
}
