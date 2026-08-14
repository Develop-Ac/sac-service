// src/sac/midias/midias.repository.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageMidia, TipoMidia } from './midias.types';

export interface NovaMidiaRow {
  kanbanId: string;
  /** key no bucket (s3), data URL (base64) ou URL externa */
  valor: string;
  storage: StorageMidia;
  tipo: TipoMidia;
  mimeType?: string | null;
  nome?: string | null;
  tamanho?: number | null;
  bucket?: string | null;
}

@Injectable()
export class MidiasRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listarPorKanban(kanbanId: string) {
    return this.prisma.sac_kanban_imagens.findMany({
      where: { kanban_id: kanbanId },
      orderBy: { id: 'asc' },
    });
  }

  async listarPorKanbanIds(kanbanIds: string[]) {
    if (kanbanIds.length === 0) return [];
    return this.prisma.sac_kanban_imagens.findMany({
      where: { kanban_id: { in: kanbanIds } },
      orderBy: { id: 'asc' },
    });
  }

  async buscarPorId(id: number) {
    return this.prisma.sac_kanban_imagens.findUnique({ where: { id } });
  }

  async criarMuitas(rows: NovaMidiaRow[]) {
    const criadas: Awaited<ReturnType<MidiasRepository['buscarPorId']>>[] = [];
    for (const row of rows) {
      const criada = await this.prisma.sac_kanban_imagens.create({
        data: {
          kanban_id: row.kanbanId,
          imagem: row.valor,
          storage: row.storage,
          tipo: row.tipo,
          mime_type: row.mimeType ?? null,
          nome: row.nome ?? null,
          tamanho: row.tamanho ?? null,
          bucket: row.bucket ?? null,
        },
      });
      criadas.push(criada);
    }
    return criadas;
  }

  async removerPorId(id: number) {
    return this.prisma.sac_kanban_imagens.delete({ where: { id } });
  }

  async removerPorKanban(kanbanId: string) {
    return this.prisma.sac_kanban_imagens.deleteMany({ where: { kanban_id: kanbanId } });
  }

  /** Remove só as linhas cujo id não está na lista informada. */
  async removerForaDaLista(kanbanId: string, idsMantidos: number[]) {
    return this.prisma.sac_kanban_imagens.deleteMany({
      where: {
        kanban_id: kanbanId,
        ...(idsMantidos.length > 0 ? { id: { notIn: idsMantidos } } : {}),
      },
    });
  }

  async kanbanExiste(kanbanId: string) {
    const encontrado = await this.prisma.sac_kanban.findUnique({
      where: { id: kanbanId },
      select: { id: true },
    });
    return Boolean(encontrado);
  }
}
