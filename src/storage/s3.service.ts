// src/storage/s3.service.ts
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand, // apenas para consistência, não é obrigatório pro presign
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import * as https from 'https';
import type { UploadedFileData } from '../common/types/uploaded-file';

type S3Opts = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketDefault: string;
  forcePathStyle?: boolean;
  tlsInsecure?: boolean;
};

@Injectable()
export class S3Service {
  private readonly logger = new Logger(S3Service.name);
  private client: S3Client;
  private bucketDefault: string;
  private bucketSac: string;
  private endpoint: string;
  /** buckets já verificados/criados nesta instância */
  private readonly bucketsProntos = new Set<string>();

  constructor() {
    const opts: S3Opts = {
      endpoint: process.env.S3_ENDPOINT || process.env.MINIO_ENDPOINT || 'http://localhost:9000',
      region: process.env.S3_REGION || 'us-east-1',
      accessKeyId: process.env.S3_ACCESS_KEY || process.env.MINIO_ROOT_USER || 'admin',
      secretAccessKey: process.env.S3_SECRET_KEY || process.env.MINIO_ROOT_PASSWORD || 'password',
      bucketDefault: process.env.S3_BUCKET_DEFAULT || process.env.S3_BUCKET_AVARIAS || 'avarias',
      forcePathStyle: true,
      tlsInsecure: ['1', 'true', 'yes'].includes(String(process.env.S3_TLS_INSECURE || '').toLowerCase()),
    };

    const isHttps = opts.endpoint.startsWith('https://');
    const handler = isHttps && opts.tlsInsecure
      ? new NodeHttpHandler({
          httpsAgent: new https.Agent({ rejectUnauthorized: false }),
        })
      : undefined;

    this.client = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: opts.forcePathStyle,
      credentials: {
        accessKeyId: opts.accessKeyId,
        secretAccessKey: opts.secretAccessKey,
      },
      ...(handler ? { requestHandler: handler } : {}),
    });

    this.bucketDefault = opts.bucketDefault;
    this.bucketSac = process.env.S3_BUCKET_SAC || 'sac';
    this.endpoint = opts.endpoint.replace(/\/+$/, '');
  }

  getDefaultBucket() {
    return this.bucketDefault;
  }

  /** Bucket onde ficam os anexos do SAC (imagens, áudios e vídeos). */
  getSacBucket() {
    return this.bucketSac;
  }

  getEndpoint() {
    return this.endpoint;
  }

  /**
   * Traduz erros crus do SDK em algo acionável.
   *
   * Quando o endpoint não é uma API S3 de verdade (console do MinIO, proxy sem
   * rota, página de erro do servidor), o SDK falha ao desserializar o corpo
   * HTML/JSON e o stack só mostra "char '{' is not expected" — inútil para
   * diagnosticar. Aqui isso vira uma mensagem que aponta o S3_ENDPOINT.
   */
  private erroS3(acao: string, bucket: string, err: any): Error {
    const status = err?.$metadata?.httpStatusCode;
    const bruto = String(err?.message ?? err);
    const corpoNaoXml = /is not expected|Deserialization error/i.test(bruto);

    if (corpoNaoXml) {
      return new ServiceUnavailableException(
        `O endpoint "${this.endpoint}" não respondeu como uma API S3/MinIO ao ${acao} ` +
          `(HTTP ${status ?? '?'}, corpo não-XML). Verifique S3_ENDPOINT: ele precisa apontar ` +
          `para a porta da API do MinIO (padrão 9000), e não para o console web nem para um ` +
          `proxy reverso sem rota configurada.`,
      );
    }
    return new ServiceUnavailableException(
      `Falha ao ${acao} no bucket "${bucket}" (${this.endpoint}): ${bruto}`,
    );
  }

  /**
   * Garante que o bucket existe (cria no MinIO se necessário).
   * O resultado fica em cache para não repetir HeadBucket a cada upload.
   */
  async ensureBucket(bucket = this.bucketDefault): Promise<void> {
    if (this.bucketsProntos.has(bucket)) return;

    try {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      this.bucketsProntos.add(bucket);
      return;
    } catch {
      // não existe (ou sem permissão de head) — tenta criar abaixo
    }

    try {
      await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
      this.logger.log(`Bucket "${bucket}" criado.`);
    } catch (err: any) {
      const code = err?.name || err?.Code;
      // corrida entre réplicas ou bucket pré-existente de outro dono: segue o jogo
      if (code !== 'BucketAlreadyOwnedByYou' && code !== 'BucketAlreadyExists') {
        throw this.erroS3(`preparar o bucket`, bucket, err);
      }
    }
    this.bucketsProntos.add(bucket);
  }

  /**
   * URL pré-assinada para GET sem validar existência do objeto.
   * Use quando for gerar URL em lote (evita um HeadObject por item).
   */
  async presignGet(
    key: string,
    expiresSeconds = 3600,
    bucket = this.bucketDefault,
  ): Promise<string> {
    const cmd = new GetObjectCommand({ Bucket: bucket, Key: key });
    return getSignedUrl(this.client, cmd, { expiresIn: expiresSeconds });
  }

  async deleteObject(key: string, bucket = this.bucketDefault): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  /**
   * Extrai a key de uma URL que aponta para o nosso próprio endpoint S3.
   * Aceita URL pré-assinada (com query string) no formato path-style:
   *   https://endpoint/<bucket>/<key>?X-Amz-...
   * Retorna null quando a URL não é deste endpoint/bucket.
   */
  extractKeyFromUrl(url: string, bucket = this.bucketDefault): string | null {
    if (!url?.startsWith(this.endpoint)) return null;

    const semQuery = url.split('?')[0];
    const caminho = semQuery.slice(this.endpoint.length).replace(/^\/+/, '');
    const prefixo = `${bucket}/`;
    if (!caminho.startsWith(prefixo)) return null;

    const key = decodeURIComponent(caminho.slice(prefixo.length));
    return key || null;
  }

  async putObject(
    key: string,
    body: Buffer | Uint8Array | Blob | string,
    contentType = 'application/octet-stream',
    bucket = this.bucketDefault,
  ): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body as any,
          ContentType: contentType,
        }),
      );
    } catch (err) {
      throw this.erroS3(`enviar "${key}"`, bucket, err);
    }
  }

  /**
   * Verifica existência (lança erro se não existir).
   */
  async headObject(key: string, bucket = this.bucketDefault): Promise<void> {
    await this.client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  }

  /**
   * URL pré-assinada para GET
   */
  async getPresignedGetUrl(
    key: string,
    expiresSeconds = 3600,
    bucket = this.bucketDefault,
  ): Promise<string> {
    // valida se o objeto existe — se não existir, HeadObject lança
    await this.headObject(key, bucket);

    const cmd = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const url = await getSignedUrl(this.client, cmd, { expiresIn: expiresSeconds });
    return url;
  }

  // Métodos adicionais para compatibilidade com os testes
  async uploadFile(file: UploadedFileData, prefix: string = ''): Promise<any> {
    const key = `${prefix}${file.originalname}`;
    await this.putObject(key, file.buffer, file.mimetype);
    return {
      Key: key,
      Location: `${this.bucketDefault}/${key}`,
      Bucket: this.bucketDefault,
    };
  }

  async deleteFile(key: string, bucket = this.bucketDefault): Promise<any> {
    return this.client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  }

  async getSignedUrl(key: string, expiresIn?: number): Promise<string> {
    return this.getPresignedGetUrl(key, expiresIn);
  }

  async listFiles(prefix: string = '', bucket = this.bucketDefault): Promise<any[]> {
    const { ListObjectsV2Command } = await import('@aws-sdk/client-s3');
    const result = await this.client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
      }),
    );
    return result.Contents || [];
  }
}
