import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { kanbanController } from './kanban.controller';
import type { kanbanService } from './kanban.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { VendaCeltaService } from './venda-celta.service';
import { AcessoSacService } from './acesso-sac.service';

function montar(ok: boolean | null) {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue(ok === null ? [] : [{ nome: 'Ana', visualizar: ok, deletar: false }]),
  };
  const vendaCelta = { buscar: jest.fn().mockResolvedValue({ vendas: [] }) };
  const controller = new kanbanController(
    {} as unknown as kanbanService,
    new AcessoSacService(prisma as unknown as PrismaService),
    vendaCelta as unknown as VendaCeltaService,
  );
  return { controller, prisma, vendaCelta };
}

describe('GET /kanban/venda-celta', () => {
  const TOKEN = 'tk';
  beforeEach(() => { process.env.APP_TOKEN = TOKEN; });
  afterAll(() => { delete process.env.APP_TOKEN; });

  it('sem x-app-token certo (ou APP_TOKEN vazio no serviço) responde 401', async () => {
    const { controller, vendaCelta, prisma } = montar(true);
    await expect(controller.buscarVendaCelta('587373', '12', undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.buscarVendaCelta('587373', '12', 'errado')).rejects.toBeInstanceOf(UnauthorizedException);
    process.env.APP_TOKEN = '';
    await expect(controller.buscarVendaCelta('587373', '12', '')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(vendaCelta.buscar).not.toHaveBeenCalled();
  });

  it('sem x-user-id responde 401', async () => {
    const { controller, vendaCelta } = montar(true);
    await expect(controller.buscarVendaCelta('587373', undefined, TOKEN)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.buscarVendaCelta('587373', '  ', TOKEN)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(vendaCelta.buscar).not.toHaveBeenCalled();
  });

  it('sem permissão na tela responde 403', async () => {
    for (const ok of [false, null]) {
      const { controller, vendaCelta } = montar(ok);
      await expect(controller.buscarVendaCelta('587373', '12', TOKEN)).rejects.toBeInstanceOf(ForbiddenException);
      expect(vendaCelta.buscar).not.toHaveBeenCalled();
    }
  });

  it('nenhum número ou mais de 5 responde 400', async () => {
    const { controller, vendaCelta } = montar(true);
    for (const vendas of [undefined, '', ' , abc', '1,2,3,4,5,6']) {
      await expect(controller.buscarVendaCelta(vendas, '12', TOKEN)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(vendaCelta.buscar).not.toHaveBeenCalled();
  });

  it('separa por vírgula, ignora o que não é número e repetidos, e chama a busca', async () => {
    const { controller, vendaCelta } = montar(true);
    await controller.buscarVendaCelta(' 587373, 587388,587373,x1', '12', TOKEN);
    expect(vendaCelta.buscar).toHaveBeenCalledWith(['587373', '587388']);
  });
});
