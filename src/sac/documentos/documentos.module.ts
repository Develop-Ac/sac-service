// src/sac/documentos/documentos.module.ts
import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import * as https from 'https';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';

/**
 * Os hosts `.local` da intranet usam certificado self-signed, então a validação
 * de cadeia fica DESLIGADA por padrão — sem isso o scan-service responde
 * SELF_SIGNED_CERT_IN_CHAIN em produção, onde não existe arquivo .env.
 * Para exigir certificado válido, defina SCAN_TLS_INSECURE=false no ambiente.
 */
const validarCertificado = (): boolean =>
  ['0', 'false', 'no'].includes(String(process.env.SCAN_TLS_INSECURE ?? '').toLowerCase());

@Module({
  imports: [
    // registerAsync: o env é lido na criação do provider, não no import do
    // módulo — assim não depende da ordem em que o .env é carregado.
    HttpModule.registerAsync({
      useFactory: () => ({
        timeout: Number(process.env.SCAN_TIMEOUT_MS || 15000),
        httpsAgent: new https.Agent({ rejectUnauthorized: validarCertificado() }),
      }),
    }),
  ],
  controllers: [DocumentosController],
  providers: [DocumentosService],
  exports: [DocumentosService],
})
export class DocumentosModule {}
