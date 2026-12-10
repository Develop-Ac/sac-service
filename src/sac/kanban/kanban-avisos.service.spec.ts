import { KanbanAvisosService } from './kanban-avisos.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AvisosService } from '../../common/avisos/avisos.module';

function montar(ids: string[] = ['u1', 'u2']) {
  const prisma = {
    sis_usuarios: { findMany: jest.fn().mockResolvedValue(ids.map((id) => ({ id }))) },
  } as unknown as PrismaService;
  const avisos = { emitir: jest.fn() } as unknown as AvisosService;
  return { service: new KanbanAvisosService(prisma, avisos), prisma, avisos };
}

const card = { id: 'k1', title: 'Para-brisa trincado', quemCriou: 'Ana Souza' };

describe('KanbanAvisosService.postagem', () => {
  it('quem abriu postou (caixa e espaços diferentes) → setor Sac', async () => {
    const { service, avisos, prisma } = montar();
    await service.postagem(card, { id: 9, autor: ' ana souza ', texto: 'cliente mandou foto' });
    expect(avisos.emitir).toHaveBeenCalledWith('kanban.postagem.sac', expect.objectContaining({
      ref: 'k1:9',
      setor: 'Sac',
      vars: expect.objectContaining({ titulo: 'Para-brisa trincado', autor: 'ana souza', texto: 'cliente mandou foto' }),
    }));
    expect(prisma.sis_usuarios.findMany).not.toHaveBeenCalled();
  });

  it('outra pessoa postou → ids de quem abriu, texto cortado em 140', async () => {
    const { service, avisos } = montar();
    await service.postagem(card, { id: 10, autor: 'SAC', texto: 'x'.repeat(300) });
    expect(avisos.emitir).toHaveBeenCalledWith('kanban.postagem.quem_abriu', expect.objectContaining({
      ref: 'k1:10',
      usuarios: ['u1', 'u2'],
      vars: expect.objectContaining({ autor: 'SAC', texto: 'x'.repeat(140) }),
    }));
  });

  it('quem abriu sem usuário em sis_usuarios → não emite', async () => {
    const { service, avisos } = montar([]);
    await service.postagem(card, { id: 11, autor: 'SAC', texto: 'oi' });
    expect(avisos.emitir).not.toHaveBeenCalled();
  });
});
