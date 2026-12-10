// src/sac/midias/midias.controller.ts
import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FastifyFilesInterceptor } from '../../common/interceptors/fastify-files.interceptor';
import { ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { UploadedFileData } from '../../common/types/uploaded-file';
import { MidiasService } from './midias.service';

const MAX_ARQUIVOS_POR_REQUISICAO = 20;

@ApiTags('SAC - Mídias')
@Controller('midias')
export class MidiasController {
  constructor(private readonly service: MidiasService) {}

  @Post('kanban/:kanbanId')
  @UseInterceptors(FastifyFilesInterceptor('arquivos', MAX_ARQUIVOS_POR_REQUISICAO))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Envia anexos de um card para o bucket',
    description:
      'Aceita imagem, áudio, vídeo e PDF. Campo multipart: `arquivos` (pode repetir para enviar vários).',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        arquivos: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Mídias enviadas, com URL pré-assinada de cada uma' })
  async enviar(
    @Param('kanbanId') kanbanId: string,
    @UploadedFiles() arquivos: UploadedFileData[] = [],
  ) {
    const midias = await this.service.enviarArquivos(kanbanId, arquivos ?? []);
    return { ok: true, total: midias.length, midias };
  }

  @Get('kanban/:kanbanId')
  @ApiOperation({ summary: 'Lista as mídias de um card com URL pré-assinada' })
  async listar(@Param('kanbanId') kanbanId: string) {
    const midias = await this.service.listar(kanbanId);
    return { total: midias.length, midias };
  }

  @Get('url')
  @ApiOperation({ summary: 'Gera URL pré-assinada para uma key do bucket do SAC' })
  async gerarUrl(@Query('key') key: string) {
    return this.service.gerarUrlPorKey(key);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove uma mídia do banco e do bucket' })
  async remover(@Param('id', ParseIntPipe) id: number) {
    return this.service.remover(id);
  }
}
