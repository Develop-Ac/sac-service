// src/sac/documentos/documentos.service.ts
import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';

/** Documento como o scan-service devolve (só os campos que usamos). */
interface DocumentoScan {
  bucket?: string;
  docTypeLabel?: string;
  descricao?: string;
}

/** O que o front recebe. */
export interface DocumentoSac {
  docTypeLabel: string;
  descricao: string;
}

@Injectable()
export class DocumentosService {
  private readonly logger = new Logger(DocumentosService.name);
  private readonly url: string;
  private readonly bucketSac: string;

  constructor(private readonly http: HttpService) {
    this.url = (process.env.SCAN_SERVICE_URL || '').trim();
    this.bucketSac = (process.env.SCAN_BUCKET_SAC || 'pdf-sac').trim();
  }

  /**
   * Busca a lista no scan-service e devolve só os documentos do bucket do SAC.
   *
   * O scan-service, sem query param, responde com os documentos dos dois buckets
   * misturados (`movimento-fiscal` e `pdf-sac`) — por isso o filtro é feito aqui.
   */
  async listar(): Promise<{ total: number; documentos: DocumentoSac[] }> {
    if (!this.url) {
      throw new ServiceUnavailableException(
        'SCAN_SERVICE_URL não configurada — não é possível consultar os documentos.',
      );
    }

    let payload: { count?: number; documents?: DocumentoScan[] };
    try {
      const resposta = await firstValueFrom(this.http.get(this.url));
      payload = resposta.data;
    } catch (err: any) {
      const detalhe = err?.response?.status
        ? `HTTP ${err.response.status}`
        : (err?.code ?? err?.message ?? 'erro desconhecido');
      this.logger.error(`Falha ao consultar ${this.url}: ${detalhe}`);
      throw new ServiceUnavailableException(
        `Não foi possível consultar o scan-service em "${this.url}" (${detalhe}).`,
      );
    }

    const documentos = Array.isArray(payload?.documents) ? payload.documents : [];
    const doSac = documentos.filter((doc) => doc?.bucket === this.bucketSac);

    return {
      total: doSac.length,
      documentos: doSac.map((doc) => ({
        docTypeLabel: doc.docTypeLabel ?? '',
        descricao: doc.descricao ?? '',
      })),
    };
  }
}
