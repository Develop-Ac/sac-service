import { Injectable, Logger } from '@nestjs/common';
import { kanbanRepository, MinionEntrada } from './kanban.repository';
import { MidiasService } from '../midias/midias.service';
import { KanbanAvisosService } from './kanban-avisos.service';

type Etapa = 'aguardando_atendimento' | 'em_analise' | 'finalizado';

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
        minion: minionsPorKanban.get(k.id) ?? [],
      };
      const etapa = (kCopy as any).etapa ?? (kCopy.data && (kCopy.data as any).etapa);
      if (etapa === 'aguardando_atendimento') result.aguardando_atendimento.push(kCopy);
      else if (etapa === 'em_analise') result.em_analise.push(kCopy);
      else if (etapa === 'finalizado') result.finalizado.push(kCopy);
    }

    console.log(result); 
    return result;
  }

  async updateEtapa(id: string, etapa: Etapa) {
    const anterior = await this.repo.findById(id);
    await this.repo.updateEtapa(id, etapa);
    this.avisarSeFinalizou(anterior?.etapa, etapa, id);
    return { ok: true };
  }

  async createKanban(data: any) {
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

    // null = campo ausente no payload, então os minions atuais ficam como estão.
    const minions = normalizarMinions(data.minion);

    if (data.id) {
      const existing = await this.repo.findById(data.id);
      if (existing) {
        await this.repo.update(data.id, data);
        // Só mexe nas mídias quando elas vierem no payload: sem essa checagem,
        // um update parcial (ex.: apenas a etapa) apagaria os anexos existentes.
        await this.midias.sincronizarEntradas(data.id, data.imagens);
        if (minions) await this.repo.salvarMinions(data.id, minions);
        // O front conclui pelo PUT completo (solução + etapa), não pela rota de etapa.
        this.avisarSeFinalizou(existing.etapa, data.etapa, data.id);
        return { ok: true, updated: true };
      }
    }

    const created = await this.repo.create(data);
    await this.midias.sincronizarEntradas(created.id, data.imagens);
    if (minions) await this.repo.salvarMinions(created.id, minions);
    // Fato gravado → avisa o setor Sac (sem await: fire-and-forget).
    this.avisos.cardCriado(created);
    // Card que já nasce concluído (raro) também avisa quem abriu.
    this.avisarSeFinalizou(null, created.etapa, created.id);
    return { ok: true, created: true };
  }
}
