import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AcessoSacService } from './acesso-sac.service';
import type { PrismaService } from '../../prisma/prisma.service';

function montar(linha: object | null) {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue(linha ? [linha] : []),
    sis_usuarios: { findUnique: jest.fn().mockResolvedValue(linha) },
  };
  return { acesso: new AcessoSacService(prisma as unknown as PrismaService), prisma };
}

describe('AcessoSacService', () => {
  beforeEach(() => { process.env.APP_TOKEN = 'tk'; });
  afterAll(() => { delete process.env.APP_TOKEN; });

  it('apagar exige deletar; visualizar sozinho é 403', async () => {
    const { acesso } = montar({ nome: 'Ana', visualizar: true, deletar: false });
    await expect(acesso.exigir('u1', 'tk', 'visualizar')).resolves.toEqual({ id: 'u1', nome: 'Ana' });
    await expect(acesso.exigir('u1', 'tk', 'deletar')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sem token certo é 401 antes de consultar o banco', async () => {
    const { acesso, prisma } = montar({ nome: 'Ana', visualizar: true, deletar: true });
    await expect(acesso.exigir('u1', 'outro', 'deletar')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('nome do autor só com token certo', async () => {
    const { acesso } = montar({ nome: ' Ana ' });
    await expect(acesso.nome('u1', 'tk')).resolves.toBe('Ana');
    await expect(acesso.nome('u1', undefined)).resolves.toBeNull();
    await expect(acesso.nome(undefined, 'tk')).resolves.toBeNull();
  });
});
