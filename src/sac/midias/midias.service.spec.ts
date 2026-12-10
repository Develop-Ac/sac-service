import { BadRequestException } from '@nestjs/common';
import { MidiasService } from './midias.service';
import type { MidiasRepository } from './midias.repository';
import type { S3Service } from '../../storage/s3.service';
import type { UploadedFileData } from '../../common/types/uploaded-file';

const arquivo = (originalname: string, mimetype: string): UploadedFileData => ({
  fieldname: 'arquivos', originalname, mimetype, buffer: Buffer.from('x'), size: 1, encoding: '7bit',
});

function montar() {
  const s3 = {
    getSacBucket: () => 'sac',
    ensureBucket: jest.fn(),
    putObject: jest.fn(),
    presignedGetUrl: jest.fn().mockResolvedValue('url'),
  };
  const repo = {
    kanbanExiste: jest.fn().mockResolvedValue(true),
    criarMuitas: jest.fn().mockResolvedValue([]),
  };
  return { service: new MidiasService(repo as unknown as MidiasRepository, s3 as unknown as S3Service), s3 };
}

describe('MidiasService.enviarArquivos', () => {
  it('lista com um arquivo recusado não sobe nenhum', async () => {
    const { service, s3 } = montar();
    await expect(
      service.enviarArquivos('k1', [arquivo('foto.jpg', 'image/jpeg'), arquivo('planilha.xlsx', 'application/vnd.ms-excel')]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(s3.putObject).not.toHaveBeenCalled();
  });

  it('mime que não confirma o tipo (ou SVG) vai como octet-stream', async () => {
    const { service, s3 } = montar();
    await service.enviarArquivos('k1', [
      arquivo('nota.pdf', 'text/html'),
      arquivo('logo.svg', 'image/svg+xml'),
      arquivo('nota.pdf', 'application/pdf'),
    ]);
    expect(s3.putObject.mock.calls.map((c) => c[2])).toEqual([
      'application/octet-stream',
      'application/octet-stream',
      'application/pdf',
    ]);
  });
});
