import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export type AcaoSac = 'visualizar' | 'deletar';

/** Usuário da intranet identificado pelo proxy do front. */
export interface UsuarioSac {
  id: string;
  nome: string;
}

/**
 * Quem chama as rotas protegidas do SAC. Só o proxy do front (/api/proxy/sac) chega
 * aqui: ele manda o APP_TOKEN deste serviço no `x-app-token` e o `x-user-id` tirado
 * do JWT da sessão. A permissão é a da tela /sac/atendimentos (ou da antiga
 * /sac/kanban) no sis_permissoes; o nome sai de sis_usuarios, nunca do corpo.
 */
@Injectable()
export class AcessoSacService {
  constructor(private readonly prisma: PrismaService) {}

  async exigir(usuarioHeader: string | undefined, appToken: string | undefined, acao: AcaoSac): Promise<UsuarioSac> {
    if (!this.tokenValido(appToken)) {
      throw new UnauthorizedException('Acesso só pela intranet (x-app-token ausente ou inválido).');
    }
    const id = String(usuarioHeader ?? '').trim();
    if (!id) throw new UnauthorizedException('Usuário não identificado (x-user-id). Entre de novo na intranet.');
    const [linha] = await this.prisma.$queryRaw<{ nome: string | null; visualizar: boolean | null; deletar: boolean | null }[]>`
      SELECT u.nome, bool_or(p.visualizar) AS visualizar, bool_or(p.deletar) AS deletar
      FROM sis_usuarios u
      LEFT JOIN sis_permissoes p ON p.usuario_id = u.id AND p.tela IN ('/sac/atendimentos', '/sac/kanban')
      WHERE u.id = ${id}
      GROUP BY u.nome`;
    if (!linha?.[acao]) throw new ForbiddenException(`Sem permissão (${acao}) em /sac/atendimentos.`);
    return { id, nome: String(linha.nome ?? '').trim() };
  }

  /**
   * Nome de quem chamou, para o autor do movimento na linha do tempo. Sem token válido
   * ou sem usuário conhecido devolve null (o movimento fica sem autor).
   */
  async nome(usuarioHeader: string | undefined, appToken: string | undefined): Promise<string | null> {
    const id = String(usuarioHeader ?? '').trim();
    if (!id || !this.tokenValido(appToken)) return null;
    const usuario = await this.prisma.sis_usuarios.findUnique({ where: { id }, select: { nome: true } });
    return usuario?.nome?.trim() || null;
  }

  private tokenValido(appToken: string | undefined): boolean {
    const esperado = String(process.env.APP_TOKEN ?? '').trim();
    return !!esperado && String(appToken ?? '').trim() === esperado;
  }
}
