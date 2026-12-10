// src/sac/midias/midias.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { UploadedFileData } from '../../common/types/uploaded-file';
import { S3Service } from '../../storage/s3.service';
import { MidiasRepository, NovaMidiaRow } from './midias.repository';
import {
  Midia,
  StorageMidia,
  TipoMidia,
  classificarTipo,
  extensaoPorMime,
  isDataUrl,
  isHttpUrl,
  nomeSeguro,
  parseDataUrl,
  tipoPermitido,
} from './midias.types';

type LinhaMidia = Awaited<ReturnType<MidiasRepository['listarPorKanban']>>[number];

@Injectable()
export class MidiasService {
  private readonly logger = new Logger(MidiasService.name);
  private readonly bucket: string;
  private readonly urlTtl: number;
  private readonly maxBytes: number;

  constructor(
    private readonly repo: MidiasRepository,
    private readonly s3: S3Service,
  ) {
    this.bucket = this.s3.getSacBucket();
    this.urlTtl = Number(process.env.S3_GET_URL_TTL || 86400);
    this.maxBytes = Number(process.env.S3_MAX_UPLOAD_MB || 100) * 1024 * 1024;
  }

  getBucket() {
    return this.bucket;
  }

  getMaxBytes() {
    return this.maxBytes;
  }

  // ---------------------------------------------------------------- upload

  /** Upload multipart (imagem, áudio, vídeo ou PDF); com `atualizacaoId` o arquivo fica na postagem. */
  async enviarArquivos(
    kanbanId: string,
    arquivos: UploadedFileData[],
    atualizacaoId?: number,
  ): Promise<Midia[]> {
    if (!arquivos?.length) {
      throw new BadRequestException('Nenhum arquivo enviado no campo "arquivos".');
    }
    if (!(await this.repo.kanbanExiste(kanbanId))) {
      throw new NotFoundException(`Card de SAC "${kanbanId}" não encontrado.`);
    }

    // Confere a lista inteira antes do primeiro envio: um arquivo recusado no meio
    // deixaria os anteriores no bucket sem linha no banco.
    for (const arquivo of arquivos) this.conferir(arquivo.buffer, arquivo.mimetype, arquivo.originalname);

    const rows: NovaMidiaRow[] = [];
    for (const arquivo of arquivos) {
      const row = await this.enviarBuffer(kanbanId, arquivo.buffer, arquivo.mimetype, arquivo.originalname);
      rows.push({ ...row, atualizacaoId: atualizacaoId ?? null });
    }

    const criadas = await this.repo.criarMuitas(rows);
    return Promise.all(criadas.map((row) => this.resolver(row as LinhaMidia)));
  }

  /** Tipo do arquivo, ou erro se não for imagem, áudio, vídeo ou PDF ou passar do limite. */
  private conferir(buffer: Buffer, mimeType: string, nomeOriginal?: string | null): TipoMidia {
    const tipo = classificarTipo(mimeType, nomeOriginal);
    if (!tipoPermitido(tipo)) {
      throw new BadRequestException(
        `Tipo de arquivo não suportado (${nomeOriginal || mimeType || 'desconhecido'}). Aceitos: imagem, áudio, vídeo e PDF.`,
      );
    }
    if (buffer.length > this.maxBytes) {
      throw new PayloadTooLargeException(
        `Arquivo excede o limite de ${Math.round(this.maxBytes / 1024 / 1024)}MB.`,
      );
    }
    return tipo;
  }

  /**
   * Sobe um buffer para o bucket do SAC e devolve a linha pronta para persistir.
   * Não grava no banco — quem chama decide isso.
   */
  private async enviarBuffer(
    kanbanId: string,
    buffer: Buffer,
    mimeType: string,
    nomeOriginal?: string | null,
  ): Promise<NovaMidiaRow> {
    const tipo = this.conferir(buffer, mimeType, nomeOriginal);

    const nome = nomeOriginal
      ? nomeSeguro(nomeOriginal)
      : `${tipo}.${extensaoPorMime(mimeType)}`;
    const key = `kanban/${kanbanId}/${randomUUID()}-${nome}`;

    await this.s3.ensureBucket(this.bucket);
    // O objeto só vai com o mime do cliente quando o próprio mime confirma o tipo aceito
    // (e nunca SVG, que roda script). Aceito só pela extensão (ex.: text/html chamado
    // x.pdf) vai como octet-stream, para a URL do bucket não abrir HTML.
    const mimeConfirma = !!mimeType && classificarTipo(mimeType) === tipo && !/svg/i.test(mimeType);
    await this.s3.putObject(key, buffer, mimeConfirma ? mimeType : 'application/octet-stream', this.bucket);

    return {
      kanbanId,
      valor: key,
      storage: 's3',
      tipo,
      mimeType: mimeType || null,
      nome: nomeOriginal ?? nome,
      tamanho: buffer.length,
      bucket: this.bucket,
    };
  }

  // ---------------------------------------------------------------- leitura

  async listar(kanbanId: string): Promise<Midia[]> {
    const rows = await this.repo.listarPorKanban(kanbanId);
    return Promise.all(rows.map((row) => this.resolver(row)));
  }

  /** Mídias de vários cards de uma vez — evita N+1 na listagem do kanban. */
  async listarPorKanbanIds(kanbanIds: string[]): Promise<Map<string, Midia[]>> {
    const rows = await this.repo.listarPorKanbanIds(kanbanIds);
    const resolvidas = await Promise.all(rows.map((row) => this.resolver(row)));

    const mapa = new Map<string, Midia[]>();
    for (const midia of resolvidas) {
      const lista = mapa.get(midia.kanbanId);
      if (lista) lista.push(midia);
      else mapa.set(midia.kanbanId, [midia]);
    }
    return mapa;
  }

  /** Arquivos de várias postagens de uma vez, agrupados por postagem. */
  async listarPorAtualizacoes(atualizacaoIds: number[]): Promise<Map<number, Midia[]>> {
    const rows = await this.repo.listarPorAtualizacoes(atualizacaoIds);
    const resolvidas = await Promise.all(rows.map((row) => this.resolver(row)));

    const mapa = new Map<number, Midia[]>();
    for (const midia of resolvidas) {
      const id = midia.atualizacaoId as number;
      const lista = mapa.get(id);
      if (lista) lista.push(midia);
      else mapa.set(id, [midia]);
    }
    return mapa;
  }

  /** URL pré-assinada avulsa, validando que o objeto existe. */
  async gerarUrlPorKey(key: string): Promise<{ key: string; url: string; expiraEm: number }> {
    if (!key?.trim()) throw new BadRequestException('Parâmetro "key" é obrigatório.');
    try {
      const url = await this.s3.getPresignedGetUrl(key, this.urlTtl, this.bucket);
      return { key, url, expiraEm: this.urlTtl };
    } catch {
      throw new NotFoundException(`Objeto "${key}" não encontrado no bucket "${this.bucket}".`);
    }
  }

  /** Transforma a linha do banco no formato consumido pelo frontend. */
  private async resolver(row: LinhaMidia): Promise<Midia> {
    const storage = (row.storage || 'base64') as StorageMidia;
    const bucket = row.bucket || this.bucket;

    let url = row.imagem;
    let key: string | null = null;

    if (storage === 's3') {
      key = row.imagem;
      url = await this.s3.presignGet(key, this.urlTtl, bucket);
    }

    return {
      id: row.id,
      kanbanId: row.kanban_id,
      atualizacaoId: row.atualizacao_id ?? null,
      tipo: (row.tipo || classificarTipo(row.mime_type, row.nome)) as TipoMidia,
      storage,
      mimeType: row.mime_type ?? null,
      nome: row.nome ?? null,
      tamanho: row.tamanho ?? null,
      key,
      url,
      createdAt: row.created_at ?? null,
    };
  }

  // ---------------------------------------------------------------- remoção

  async remover(id: number): Promise<{ ok: true }> {
    const row = await this.repo.buscarPorId(id);
    if (!row) throw new NotFoundException(`Mídia ${id} não encontrada.`);

    await this.apagarObjeto(row);
    await this.repo.removerPorId(id);
    return { ok: true };
  }

  /** Remove banco + bucket dos arquivos de uma postagem. */
  async removerDaAtualizacao(atualizacaoId: number): Promise<void> {
    const rows = await this.repo.listarPorAtualizacoes([atualizacaoId]);
    for (const row of rows) await this.apagarObjeto(row);
    await this.repo.removerPorAtualizacao(atualizacaoId);
  }

  /** Apaga o objeto no bucket; falha aqui não deve travar a remoção no banco. */
  private async apagarObjeto(row: LinhaMidia): Promise<void> {
    if ((row.storage || 'base64') !== 's3') return;
    try {
      await this.s3.deleteObject(row.imagem, row.bucket || this.bucket);
    } catch (err: any) {
      this.logger.warn(`Falha ao remover "${row.imagem}" do bucket: ${err?.message ?? err}`);
    }
  }

  // ------------------------------------------------- sincronismo com kanban

  /**
   * Reconcilia a lista `imagens` que o frontend manda no PUT /kanban com o bucket.
   *
   * Cada entrada pode ser:
   *  - data URL base64  → sobe pro bucket (migra anexos legados automaticamente);
   *  - URL pré-assinada do nosso MinIO → volta pra key e mantém a mídia existente;
   *  - key crua do bucket → mantém/registra a mídia;
   *  - URL externa → guardada como referência.
   *
   * O que não aparecer na lista é removido do banco e do bucket.
   */
  async sincronizarEntradas(kanbanId: string, entradas: unknown): Promise<void> {
    if (!Array.isArray(entradas)) return;

    const existentes = await this.repo.listarPorKanban(kanbanId);
    const porValor = new Map<string, LinhaMidia>();
    for (const row of existentes) porValor.set(row.imagem, row);

    const idsMantidos: number[] = [];
    const novas: NovaMidiaRow[] = [];

    for (const entrada of entradas) {
      if (typeof entrada !== 'string') continue;
      const valor = entrada.trim();
      if (!valor) continue;

      // 1) anexo novo (ou legado ainda em base64) → vai pro bucket
      if (isDataUrl(valor)) {
        const parsed = parseDataUrl(valor);
        if (!parsed) continue;

        const tipo = classificarTipo(parsed.mimeType);
        if (!tipoPermitido(tipo)) {
          this.logger.warn(`Ignorando anexo de tipo não suportado: ${parsed.mimeType}`);
          continue;
        }
        novas.push(await this.enviarBuffer(kanbanId, parsed.buffer, parsed.mimeType));
        continue;
      }

      // 2) URL pré-assinada nossa → recupera a key original
      const keyDaUrl = isHttpUrl(valor) ? this.s3.extractKeyFromUrl(valor, this.bucket) : null;
      // 3) key crua (qualquer string que não seja URL)
      const chave = keyDaUrl ?? (isHttpUrl(valor) ? null : valor);

      if (chave) {
        const existente = porValor.get(chave);
        if (existente) {
          idsMantidos.push(existente.id);
        } else {
          novas.push({
            kanbanId,
            valor: chave,
            storage: 's3',
            tipo: classificarTipo(null, chave),
            bucket: this.bucket,
            nome: chave.split('/').pop() ?? null,
          });
        }
        continue;
      }

      // 4) URL externa (outro host) → só referência
      const existenteUrl = porValor.get(valor);
      if (existenteUrl) {
        idsMantidos.push(existenteUrl.id);
      } else {
        novas.push({
          kanbanId,
          valor,
          storage: 'url',
          tipo: classificarTipo(null, valor),
        });
      }
    }

    // Remove o que saiu da lista — banco e bucket — antes de inserir as novas,
    // senão as recém-criadas cairiam no filtro de "fora da lista".
    const removidas = existentes.filter((row) => !idsMantidos.includes(row.id));
    for (const row of removidas) await this.apagarObjeto(row);
    await this.repo.removerForaDaLista(kanbanId, idsMantidos);

    if (novas.length > 0) await this.repo.criarMuitas(novas);
  }

  /** Remove banco + bucket de todas as mídias do card, inclusive das postagens (usado ao excluir o card). */
  async removerTodasDoKanban(kanbanId: string): Promise<void> {
    const rows = await this.repo.listarTodasPorKanban(kanbanId);
    for (const row of rows) await this.apagarObjeto(row);
    await this.repo.removerPorKanban(kanbanId);
  }
}
