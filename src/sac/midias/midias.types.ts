// src/sac/midias/midias.types.ts

/** Categoria derivada do mime-type do anexo. */
export type TipoMidia = 'imagem' | 'audio' | 'video' | 'pdf' | 'arquivo';

/** Como o conteúdo está guardado na coluna `imagem`. */
export type StorageMidia = 's3' | 'base64' | 'url';

/** Anexo já resolvido para consumo do frontend. */
export interface Midia {
  id: number;
  kanbanId: string;
  /** Postagem da linha do tempo dona do arquivo; null = anexo da abertura. */
  atualizacaoId: number | null;
  tipo: TipoMidia;
  storage: StorageMidia;
  mimeType: string | null;
  nome: string | null;
  tamanho: number | null;
  /** key no bucket — só existe quando storage = 's3' */
  key: string | null;
  /** URL pré-assinada (s3), data URL (base64) ou URL externa */
  url: string;
  createdAt: Date | null;
}

/** Extensões aceitas por categoria, usadas quando o mime vem genérico. */
const EXTENSOES_POR_TIPO: Record<Exclude<TipoMidia, 'arquivo'>, string[]> = {
  imagem: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif', 'avif'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'webm', 'opus', 'amr'],
  video: ['mp4', 'webm', 'mov', 'avi', 'mkv', 'm4v', '3gp', 'mpeg', 'mpg'],
  pdf: ['pdf'],
};

export function classificarTipo(mimeType?: string | null, nome?: string | null): TipoMidia {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'imagem';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime === 'application/pdf') return 'pdf';

  const ext = (nome || '').split('.').pop()?.toLowerCase() ?? '';
  if (ext) {
    for (const [tipo, exts] of Object.entries(EXTENSOES_POR_TIPO)) {
      if (exts.includes(ext)) return tipo as TipoMidia;
    }
  }
  return 'arquivo';
}

/** Só imagem, áudio, vídeo e PDF entram no bucket do SAC. */
export function tipoPermitido(tipo: TipoMidia): boolean {
  return tipo !== 'arquivo';
}

/**
 * Deixa o nome do arquivo seguro para virar parte de uma key S3:
 * sem acentos, sem espaços, sem separador de path.
 */
export function nomeSeguro(nome?: string | null): string {
  const base = (nome || 'arquivo')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return base.slice(0, 120) || 'arquivo';
}

/** Resultado do parse de uma data URL `data:<mime>;base64,<conteudo>`. */
export interface DataUrlParseada {
  mimeType: string;
  buffer: Buffer;
}

const DATA_URL_RE = /^data:([^;,]+)?(;[^,]*)?,(.*)$/s;

export function parseDataUrl(valor: string): DataUrlParseada | null {
  const match = DATA_URL_RE.exec(valor);
  if (!match) return null;

  const mimeType = (match[1] || 'application/octet-stream').toLowerCase();
  const flags = match[2] || '';
  const conteudo = match[3] ?? '';

  if (!flags.includes('base64')) {
    // data URL em texto puro (percent-encoded) — raro, mas suportado
    return { mimeType, buffer: Buffer.from(decodeURIComponent(conteudo), 'utf8') };
  }

  const buffer = Buffer.from(conteudo, 'base64');
  if (buffer.length === 0) return null;
  return { mimeType, buffer };
}

export function isDataUrl(valor: string): boolean {
  return typeof valor === 'string' && valor.startsWith('data:');
}

export function isHttpUrl(valor: string): boolean {
  return typeof valor === 'string' && /^https?:\/\//i.test(valor);
}

/** Extensão default por mime, para quando o arquivo chega sem nome (ex.: base64). */
export function extensaoPorMime(mimeType: string): string {
  const mapa: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/bmp': 'bmp',
    'image/heic': 'heic',
    'image/avif': 'avif',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/webm': 'weba',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/x-msvideo': 'avi',
    'video/x-matroska': 'mkv',
    'video/3gpp': '3gp',
    'application/pdf': 'pdf',
  };
  return mapa[mimeType.toLowerCase()] || mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'bin';
}