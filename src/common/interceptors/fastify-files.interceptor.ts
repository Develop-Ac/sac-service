// src/common/interceptors/fastify-files.interceptor.ts
import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
  Type,
  mixin,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Observable } from 'rxjs';
import type { UploadedFileData } from '../types/uploaded-file';

/**
 * Equivalente ao `FilesInterceptor` do `@nestjs/platform-express`, porém
 * apoiado no `@fastify/multipart` (registrado globalmente no `main.ts`).
 *
 * Consome as partes multipart, materializa cada arquivo em memória e publica
 * o resultado em `req.files`, que é de onde o decorator `@UploadedFiles()`
 * do Nest lê os valores. Os campos de texto vão para `req.body` (`@Body()`).
 */
export function FastifyFilesInterceptor(
  fieldName: string,
  maxCount?: number,
): Type<NestInterceptor> {
  @Injectable()
  class FastifyFilesMixinInterceptor implements NestInterceptor {
    async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
      const req = context.switchToHttp().getRequest<FastifyRequest>();

      if (!req.isMultipart()) {
        throw new BadRequestException(
          'A requisição precisa ser do tipo multipart/form-data.',
        );
      }

      const arquivos: UploadedFileData[] = [];
      const campos: Record<string, unknown> = {};

      try {
        for await (const parte of req.parts()) {
          // Campo de texto do formulário: vai para `req.body` (lido por `@Body()`).
          if (parte.type === 'field') {
            campos[parte.fieldname] = parte.value;
            continue;
          }


          // Ignora campos de arquivo com outro nome, preservando o
          // comportamento do FilesInterceptor (que filtra por fieldname).
          if (parte.fieldname !== fieldName) {
            await parte.toBuffer();
            continue;
          }

          if (maxCount !== undefined && arquivos.length >= maxCount) {
            throw new BadRequestException(
              `Número máximo de arquivos por requisição excedido (${maxCount}).`,
            );
          }

          const buffer = await parte.toBuffer();

          arquivos.push({
            fieldname: parte.fieldname,
            originalname: parte.filename,
            mimetype: parte.mimetype,
            buffer,
            size: buffer.length,
            encoding: parte.encoding,
          });
        }
      } catch (erro) {
        throw traduzirErroMultipart(erro);
      }

      // `@UploadedFiles()` lê `req.files`. No Fastify essa propriedade é um
      // método do protótipo do Request; atribuir aqui apenas a sombreia nesta
      // requisição, cujo stream multipart já foi totalmente consumido.
      (req as unknown as { files: UploadedFileData[] }).files = arquivos;
      req.body = campos;

      return next.handle();
    }
  }

  return mixin(FastifyFilesMixinInterceptor);
}

/** Converte os erros do `@fastify/multipart` em exceções HTTP do Nest. */
function traduzirErroMultipart(erro: unknown): unknown {
  const codigo = (erro as { code?: string })?.code;

  switch (codigo) {
    case 'FST_REQ_FILE_TOO_LARGE':
      return new PayloadTooLargeException(
        'Arquivo excede o limite de upload configurado.',
      );
    case 'FST_FILES_LIMIT':
      return new BadRequestException('Número máximo de arquivos por requisição excedido.');
    case 'FST_PARTS_LIMIT':
      return new BadRequestException('Número máximo de campos multipart excedido.');
    case 'FST_INVALID_MULTIPART_CONTENT_TYPE':
      return new BadRequestException('Conteúdo multipart inválido.');
    default:
      return erro;
  }
}
