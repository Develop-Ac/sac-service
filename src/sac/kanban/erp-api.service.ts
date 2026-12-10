import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/* =============================================================================
   CLIENTE DA erp-firebird-api
   -----------------------------------------------------------------------------
   Única porta do sac-service para ler o Celta. A API do lado de lá monta o
   SELECT pelo catálogo dela (colunas validadas, valores como parâmetro) e exige
   o filtro de EMPRESA: quem chama informa sempre a empresa (venda = 3, nota e
   cupom = 1).

   Sem plano B: se a API não estiver configurada ou não responder, a busca falha
   com 503 e o atendimento segue preenchido à mão.
   ============================================================================= */

@Injectable()
export class ErpApiService {
  private readonly logger = new Logger(ErpApiService.name);

  private readonly base: string;
  private readonly token: string;
  private readonly timeoutMs: number;

  constructor(private readonly config: ConfigService) {
    this.base = String(this.config.get('ERP_API_URL') ?? '').trim().replace(/\/+$/, '');
    this.token = String(this.config.get('ERP_API_TOKEN') ?? '').trim();
    this.timeoutMs = Number(this.config.get('ERP_API_TIMEOUT_MS') ?? 15_000);
  }

  /** GET na API do ERP; devolve `dados` da resposta `{ dados, meta }`. */
  async pedir(caminho: string, params: Record<string, any> = {}): Promise<any[]> {
    if (!this.base) {
      throw new ServiceUnavailableException('Leitura do Celta não configurada (ERP_API_URL).');
    }

    const url = new URL(this.base + caminho);
    for (const [chave, valor] of Object.entries(params)) {
      if (valor === undefined || valor === null || valor === '') continue;
      // `f` é repetível: cada filtro no seu parâmetro, porque o operador `em`
      // também usa vírgula.
      for (const item of Array.isArray(valor) ? valor : [valor]) {
        url.searchParams.append(chave, String(item));
      }
    }

    let status: number | string = 'rede';
    let corpo = '';
    try {
      const resposta = await fetch(url, {
        headers: { 'x-app-token': this.token, 'x-servico': 'sac-service' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      status = resposta.status;
      if (resposta.ok) {
        const json = (await resposta.json()) as { dados?: any[] };
        return json?.dados ?? [];
      }
      corpo = await resposta.text().catch(() => '');
    } catch (erro: any) {
      if (erro?.name === 'TimeoutError' || erro?.name === 'AbortError') status = `timeout de ${this.timeoutMs}ms`;
      corpo = erro?.cause?.code ?? erro?.message ?? String(erro);
    }

    this.logger.warn(`[ERP-API] ${caminho} falhou (${status}): ${String(corpo).slice(0, 300)}`);
    throw new ServiceUnavailableException(
      'Não foi possível consultar o Celta agora. Preencha o atendimento à mão ou tente de novo.',
    );
  }
}
