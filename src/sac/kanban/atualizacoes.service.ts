import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { UploadedFileData } from '../../common/types/uploaded-file';
import { MidiasService } from '../midias/midias.service';
import type { Midia } from '../midias/midias.types';
import { kanbanRepository } from './kanban.repository';
import { KanbanAvisosService } from './kanban-avisos.service';

/** Item da linha do tempo do atendimento. */
export interface Atualizacao {
  id: number;
  kanbanId: string;
  tipo: 'postagem' | 'movimento';
  texto: string;
  autor: string | null;
  createdAt: string;
  midias: Midia[];
}

type LinhaAtualizacao = Awaited<ReturnType<kanbanRepository['buscarAtualizacao']>> & {};

function montar(row: LinhaAtualizacao, midias: Midia[]): Atualizacao {
  return {
    id: row.id,
    kanbanId: row.kanban_id,
    tipo: row.tipo as Atualizacao['tipo'],
    texto: row.texto,
    autor: row.autor,
    createdAt: row.created_at.toISOString(),
    midias,
  };
}

/** Postagens (texto e arquivos de quem atende) e movimentos da linha do tempo do atendimento. */
@Injectable()
export class AtualizacoesService {
  constructor(
    private readonly repo: kanbanRepository,
    private readonly midias: MidiasService,
    private readonly avisos: KanbanAvisosService,
  ) {}

  async listar(kanbanId: string): Promise<Atualizacao[]> {
    const rows = await this.repo.listarAtualizacoes(kanbanId);
    const midias = await this.midias.listarPorAtualizacoes(rows.map((r) => r.id));
    return rows.map((row) => montar(row, midias.get(row.id) ?? []));
  }

  /**
   * Grava a postagem e sobe os arquivos dela (o MidiasService confere tipo e tamanho
   * de todos antes do primeiro envio). Se o upload falhar, a postagem é desfeita.
   * `autor` = nome do usuário da sessão, nunca do corpo.
   */
  async postar(
    kanbanId: string,
    dados: { texto?: unknown },
    arquivos: UploadedFileData[] = [],
    autor: string | null = null,
  ): Promise<Atualizacao> {
    const texto = typeof dados?.texto === 'string' ? dados.texto.trim() : '';
    autor = autor?.trim() || null;
    arquivos = arquivos ?? [];

    if (!texto && arquivos.length === 0) {
      throw new BadRequestException('Escreva um texto ou anexe um arquivo.');
    }

    const kanban = await this.repo.findById(kanbanId);
    if (!kanban) throw new NotFoundException(`Atendimento "${kanbanId}" não encontrado.`);
    if (kanban.etapa === 'finalizado') {
      throw new ConflictException('Atendimento concluído não recebe postagem.');
    }

    const row = await this.repo.criarAtualizacao({ kanbanId, tipo: 'postagem', texto, autor });
    // Aviso só com a postagem completa; sem await: emitir nunca lança.
    const avisar = () => void this.avisos.postagem(kanban, { id: row.id, autor, texto });
    if (arquivos.length === 0) {
      avisar();
      return montar(row, []);
    }

    try {
      const midias = await this.midias.enviarArquivos(kanbanId, arquivos, row.id);
      avisar();
      return montar(row, midias);
    } catch (erro) {
      await this.midias.removerDaAtualizacao(row.id);
      await this.repo.apagarAtualizacao(row.id);
      throw erro;
    }
  }

  /**
   * Só postagem pode ser apagada, e só com o atendimento aberto (concluído é só leitura);
   * os arquivos saem do bucket antes da linha.
   */
  async apagar(id: number): Promise<{ ok: true }> {
    const row = await this.repo.buscarAtualizacao(id);
    if (!row) throw new NotFoundException(`Atualização ${id} não encontrada.`);
    if (row.tipo !== 'postagem') {
      throw new BadRequestException('Movimento de etapa não pode ser apagado.');
    }
    const kanban = await this.repo.findById(row.kanban_id);
    if (kanban?.etapa === 'finalizado') {
      throw new ConflictException('Atendimento concluído: a postagem não pode ser apagada.');
    }
    await this.midias.removerDaAtualizacao(id);
    await this.repo.apagarAtualizacao(id);
    return { ok: true };
  }
}
