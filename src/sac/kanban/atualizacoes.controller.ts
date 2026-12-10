import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FastifyFilesInterceptor } from '../../common/interceptors/fastify-files.interceptor';
import type { UploadedFileData } from '../../common/types/uploaded-file';
import { AtualizacoesService } from './atualizacoes.service';
import { AcessoSacService } from './acesso-sac.service';

const MAX_ARQUIVOS_POR_POSTAGEM = 20;

/**
 * Todas as rotas só respondem ao proxy do front (/api/proxy/sac): x-app-token + x-user-id,
 * com Visualizar em /sac/atendimentos para ler e postar e Deletar (gestão) para apagar.
 */
@ApiTags('SAC - Linha do tempo')
@Controller('kanban')
export class AtualizacoesController {
  constructor(
    private readonly service: AtualizacoesService,
    private readonly acesso: AcessoSacService,
  ) {}

  @Get(':id/atualizacoes')
  @ApiOperation({ summary: 'Linha do tempo do atendimento, da mais nova para a mais velha' })
  async listar(
    @Param('id') id: string,
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    await this.acesso.exigir(usuarioId, appToken, 'visualizar');
    return this.service.listar(id);
  }

  @Post(':id/atualizacoes')
  @UseInterceptors(FastifyFilesInterceptor('arquivos', MAX_ARQUIVOS_POR_POSTAGEM))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Posta texto e/ou arquivos na linha do tempo',
    description:
      'Multipart: `texto` e até 20 arquivos no campo `arquivos` (imagem, áudio, vídeo ou PDF). ' +
      'O autor é o usuário do x-user-id. 400 sem texto e sem arquivo ou tipo não aceito; 404 atendimento inexistente; 409 atendimento concluído.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        texto: { type: 'string' },
        arquivos: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  async postar(
    @Param('id') id: string,
    @Body() corpo: { texto?: string },
    @UploadedFiles() arquivos: UploadedFileData[] = [],
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    const usuario = await this.acesso.exigir(usuarioId, appToken, 'visualizar');
    return this.service.postar(id, corpo ?? {}, arquivos ?? [], usuario.nome);
  }

  @Delete('atualizacoes/:atualizacaoId')
  @ApiOperation({ summary: 'Apaga uma postagem e os arquivos dela (movimento não se apaga; 409 se concluído)' })
  async apagar(
    @Param('atualizacaoId', ParseIntPipe) atualizacaoId: number,
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    await this.acesso.exigir(usuarioId, appToken, 'deletar');
    return this.service.apagar(atualizacaoId);
  }
}
