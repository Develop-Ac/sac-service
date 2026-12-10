import { BadRequestException, ConflictException } from '@nestjs/common';
import { AtualizacoesService } from './atualizacoes.service';
import type { kanbanRepository } from './kanban.repository';
import type { MidiasService } from '../midias/midias.service';
import type { KanbanAvisosService } from './kanban-avisos.service';
import type { UploadedFileData } from '../../common/types/uploaded-file';

const linha = (extra: object = {}) => ({
  id: 7,
  kanban_id: 'k1',
  tipo: 'postagem',
  texto: 'oi',
  autor: 'Ana',
  created_at: new Date('2026-12-10T12:00:00.000Z'),
  ...extra,
});

const arquivo = (originalname: string, mimetype: string): UploadedFileData => ({
  fieldname: 'arquivos',
  originalname,
  mimetype,
  buffer: Buffer.from('x'),
  size: 1,
  encoding: '7bit',
});

function montar(etapa: string | null = 'em_analise', atualizacao: object = linha()) {
  const repo = {
    findById: jest.fn().mockResolvedValue(etapa ? { id: 'k1', etapa } : null),
    criarAtualizacao: jest.fn().mockResolvedValue(linha()),
    buscarAtualizacao: jest.fn().mockResolvedValue(atualizacao),
    apagarAtualizacao: jest.fn().mockResolvedValue({}),
  } as unknown as kanbanRepository;
  const midias = {
    enviarArquivos: jest.fn().mockResolvedValue([{ id: 1, tipo: 'pdf' }]),
    removerDaAtualizacao: jest.fn().mockResolvedValue(undefined),
  } as unknown as MidiasService;
  const avisos = { postagem: jest.fn().mockResolvedValue(undefined) } as unknown as KanbanAvisosService;
  return { service: new AtualizacoesService(repo, midias, avisos), repo, midias, avisos };
}

describe('AtualizacoesService.postar', () => {
  it('postagem sem texto e sem arquivo é 400', async () => {
    const { service, repo } = montar();
    await expect(service.postar('k1', { texto: '  ' }, [])).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.criarAtualizacao).not.toHaveBeenCalled();
  });

  it('atendimento concluído é 409', async () => {
    const { service, repo } = montar('finalizado');
    await expect(service.postar('k1', { texto: 'oi' })).rejects.toBeInstanceOf(ConflictException);
    expect(repo.criarAtualizacao).not.toHaveBeenCalled();
  });

  it('postagem gravada chama o aviso com o card e a postagem', async () => {
    const { service, avisos } = montar();
    await service.postar('k1', { texto: ' oi ' }, [], 'Ana');
    expect(avisos.postagem).toHaveBeenCalledWith({ id: 'k1', etapa: 'em_analise' }, { id: 7, autor: 'Ana', texto: 'oi' });
  });

  it('falha no upload não avisa', async () => {
    const { service, midias, avisos } = montar();
    (midias.enviarArquivos as jest.Mock).mockRejectedValue(new Error('minio fora'));
    await expect(service.postar('k1', {}, [arquivo('a.pdf', 'application/pdf')])).rejects.toThrow();
    expect(avisos.postagem).not.toHaveBeenCalled();
  });

  it('só texto grava sem tocar o bucket e devolve createdAt ISO', async () => {
    const { service, repo, midias } = montar();
    const r = await service.postar('k1', { texto: ' oi ', autor: 'Carlos' } as object, [], ' Ana ');
    expect(repo.criarAtualizacao).toHaveBeenCalledWith({ kanbanId: 'k1', tipo: 'postagem', texto: 'oi', autor: 'Ana' });
    expect(midias.enviarArquivos).not.toHaveBeenCalled();
    expect(r).toEqual({
      id: 7, kanbanId: 'k1', tipo: 'postagem', texto: 'oi', autor: 'Ana',
      createdAt: '2026-12-10T12:00:00.000Z', midias: [],
    });
  });

  it('PDF é aceito e sobe ligado à postagem', async () => {
    const { service, midias } = montar();
    const pdf = arquivo('nota.pdf', 'application/pdf');
    const r = await service.postar('k1', {}, [pdf], 'Ana');
    expect(midias.enviarArquivos).toHaveBeenCalledWith('k1', [pdf], 7);
    expect(r.midias).toHaveLength(1);
  });

  it('falha no upload desfaz a postagem e relança', async () => {
    const { service, repo, midias } = montar();
    (midias.enviarArquivos as jest.Mock).mockRejectedValue(new Error('minio fora'));
    await expect(service.postar('k1', {}, [arquivo('a.pdf', 'application/pdf')])).rejects.toThrow('minio fora');
    expect(midias.removerDaAtualizacao).toHaveBeenCalledWith(7);
    expect(repo.apagarAtualizacao).toHaveBeenCalledWith(7);
  });
});

describe('AtualizacoesService.apagar', () => {
  it('apaga os arquivos da postagem e a linha', async () => {
    const { service, repo, midias } = montar();
    await expect(service.apagar(7)).resolves.toEqual({ ok: true });
    expect(midias.removerDaAtualizacao).toHaveBeenCalledWith(7);
    expect(repo.apagarAtualizacao).toHaveBeenCalledWith(7);
  });

  it('atendimento concluído é 409 e nada sai do bucket', async () => {
    const { service, repo, midias } = montar('finalizado');
    await expect(service.apagar(7)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.findById).toHaveBeenCalledWith('k1');
    expect(midias.removerDaAtualizacao).not.toHaveBeenCalled();
    expect(repo.apagarAtualizacao).not.toHaveBeenCalled();
  });

  it('movimento não se apaga (400)', async () => {
    const { service, repo } = montar('em_analise', linha({ tipo: 'movimento' }));
    await expect(service.apagar(7)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.apagarAtualizacao).not.toHaveBeenCalled();
  });
});
