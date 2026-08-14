import { Injectable } from '@nestjs/common';
import { kanbanRepository } from './kanban.repository';
import { MidiasService } from '../midias/midias.service';

@Injectable()
export class kanbanService {
  constructor(
    private readonly repo: kanbanRepository,
    private readonly midias: MidiasService,
  ) {}

  async deleteKanban(id: string) {
    // Limpa os objetos no bucket antes de remover o card
    // (o cascade do banco não alcança o MinIO).
    await this.midias.removerTodasDoKanban(id);
    await this.repo.delete(id);
    return { ok: true };
  }

  async getKanban() {
    const kanbans = await this.repo.findMany();
    const midiasPorKanban = await this.midias.listarPorKanbanIds(kanbans.map((k) => k.id));

    const result: {
      aguardando_atendimento: any[],
      em_analise: any[],
      finalizado: any[]
    } = {
      aguardando_atendimento: [],
      em_analise: [],
      finalizado: []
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
      };
      const etapa = (kCopy as any).etapa ?? (kCopy.data && (kCopy.data as any).etapa);
      if (etapa === 'aguardando_atendimento') result.aguardando_atendimento.push(kCopy);
      else if (etapa === 'em_analise') result.em_analise.push(kCopy);
      else if (etapa === 'finalizado') result.finalizado.push(kCopy);
    }
    return result;
  }

  async updateEtapa(id: string, etapa: 'aguardando_atendimento' | 'em_analise' | 'finalizado') {
    await this.repo.updateEtapa(id, etapa);
    return { ok: true };
  }

  async createKanban(data: any) {
    // Converte timestamp para ISO-8601 se necessário
    if (data.data && typeof data.data === 'string' && /^\d+$/.test(data.data)) {
      data.data = new Date(Number(data.data)).toISOString();
    }

    if (data.id) {
      const existing = await this.repo.findById(data.id);
      if (existing) {
        await this.repo.update(data.id, data);
        // Só mexe nas mídias quando elas vierem no payload: sem essa checagem,
        // um update parcial (ex.: apenas a etapa) apagaria os anexos existentes.
        await this.midias.sincronizarEntradas(data.id, data.imagens);
        return { ok: true, updated: true };
      }
    }

    const created = await this.repo.create(data);
    await this.midias.sincronizarEntradas(created.id, data.imagens);
    return { ok: true, created: true };
  }
}
