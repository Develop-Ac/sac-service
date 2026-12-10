import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AvisosService } from '../../common/avisos/avisos.module';

/** Campos do card que entram nos templates (ver src/avisos.catalogo.ts). */
export interface CardParaAviso {
  id: string;
  title?: string | null;
  cliente?: string | null;
  solucao?: string | null;
  quemCriou?: string | null;
}

const SETOR_SAC = 'Sac';

const texto = (v: unknown, vazio = '—') => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s || vazio;
};

/**
 * Emissores do SAC. Tudo fire-and-forget: o card já está gravado quando isto
 * roda e nenhuma falha aqui pode voltar como erro para o quadro.
 */
@Injectable()
export class KanbanAvisosService {
  private readonly logger = new Logger(KanbanAvisosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
  ) {}

  /** Card novo → setor Sac. */
  cardCriado(card: CardParaAviso): void {
    this.logger.log(`emitindo sac.kanban.criado card=${card.id} → setor ${SETOR_SAC}`);
    this.avisos.emitir('kanban.criado', {
      ref: card.id,
      setor: SETOR_SAC,
      vars: this.vars(card),
    });
  }

  /**
   * Card foi para `finalizado` → quem abriu (`quemCriou`, nome do usuário
   * logado na intranet). Sem usuário correspondente em sis_usuarios, não emite:
   * não existe "quem criou sem login" para avisar.
   */
  async cardFinalizado(card: CardParaAviso): Promise<void> {
    const usuarios = await this.usuariosPorNome(card.quemCriou);
    if (!usuarios.length) {
      this.logger.warn(`card ${card.id} finalizado sem usuário para "${card.quemCriou ?? ''}" — aviso não emitido`);
      return;
    }
    this.logger.log(`emitindo sac.kanban.finalizado card=${card.id} quemCriou="${card.quemCriou}" → usuarios ${usuarios.join(',')}`);
    this.avisos.emitir('kanban.finalizado', {
      ref: card.id,
      usuarios,
      vars: this.vars(card),
    });
  }

  /**
   * Postagem na linha do tempo. Quem abriu postou → setor Sac; outra pessoa
   * postou → quem abriu (sem usuário em sis_usuarios, não emite). `ref` leva o
   * id da postagem para cada uma gerar o seu aviso.
   */
  async postagem(card: CardParaAviso, postagem: { id: number; autor: string | null; texto: string }): Promise<void> {
    const ref = `${card.id}:${postagem.id}`;
    const vars = {
      ...this.vars(card),
      autor: texto(postagem.autor),
      texto: texto(postagem.texto, '(arquivo)').slice(0, 140),
    };
    const mesmoNome = (a?: string | null, b?: string | null) =>
      !!a?.trim() && a.trim().toLowerCase() === (b ?? '').trim().toLowerCase();

    if (mesmoNome(postagem.autor, card.quemCriou)) {
      this.logger.log(`emitindo sac.kanban.postagem.sac card=${card.id} → setor ${SETOR_SAC}`);
      this.avisos.emitir('kanban.postagem.sac', { ref, setor: SETOR_SAC, vars });
      return;
    }
    const usuarios = await this.usuariosPorNome(card.quemCriou);
    if (!usuarios.length) {
      this.logger.warn(`postagem ${ref} sem usuário para "${card.quemCriou ?? ''}" — aviso não emitido`);
      return;
    }
    this.logger.log(`emitindo sac.kanban.postagem.quem_abriu card=${card.id} → usuarios ${usuarios.join(',')}`);
    this.avisos.emitir('kanban.postagem.quem_abriu', { ref, usuarios, vars });
  }

  private vars(card: CardParaAviso) {
    return {
      id: card.id,
      titulo: texto(card.title, 'Atendimento'),
      cliente: texto(card.cliente),
      solucao: texto(card.solucao),
      quemCriou: texto(card.quemCriou),
    };
  }

  /**
   * `quemCriou` guarda o NOME (não o id) do usuário logado. Nomes podem
   * repetir (há mais de um "SAC"), então todos os ids que batem recebem.
   * Primeiro o nome exato; se nada bater, ignora caixa e espaços nas pontas.
   */
  private async usuariosPorNome(nome: string | null | undefined): Promise<string[]> {
    const bruto = typeof nome === 'string' ? nome : '';
    const limpo = bruto.trim();
    if (!limpo) return [];
    try {
      const exato = await this.prisma.sis_usuarios.findMany({
        where: { nome: bruto, trash: 0 },
        select: { id: true },
      });
      if (exato.length) return exato.map((u) => u.id);
      const aproximado = await this.prisma.sis_usuarios.findMany({
        where: { nome: { equals: limpo, mode: 'insensitive' }, trash: 0 },
        select: { id: true },
      });
      return aproximado.map((u) => u.id);
    } catch (e) {
      this.logger.warn(`usuários por nome "${limpo}": ${(e as Error).message}`);
      return [];
    }
  }
}
