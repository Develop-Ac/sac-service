// src/common/types/uploaded-file.ts

/**
 * Arquivo recebido via upload multipart.
 *
 * Mantém o mesmo formato que o `Express.Multer.File` expunha (`buffer`,
 * `mimetype`, `originalname`, ...), de modo que os serviços que consomem
 * uploads não precisam mudar ao trocar o adapter para o Fastify.
 */
export interface UploadedFileData {
  /** Nome do campo multipart que carregou o arquivo. */
  fieldname: string;
  /** Nome original do arquivo no cliente. */
  originalname: string;
  /** Content-Type informado pelo cliente. */
  mimetype: string;
  /** Conteúdo do arquivo em memória. */
  buffer: Buffer;
  /** Tamanho em bytes do buffer. */
  size: number;
  /** Encoding informado pelo cliente. */
  encoding: string;
}
