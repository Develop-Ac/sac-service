// src/sac/documentos/documentos.module.ts
import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import * as https from 'https';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';

const tlsInsecure = ['1', 'true', 'yes'].includes(
  String(process.env.SCAN_TLS_INSECURE || '').toLowerCase(),
);

@Module({
  imports: [
    HttpModule.register({
      timeout: Number(process.env.SCAN_TIMEOUT_MS || 15000),
      // O scan-service usa certificado self-signed na rede interna.
      ...(tlsInsecure
        ? { httpsAgent: new https.Agent({ rejectUnauthorized: false }) }
        : {}),
    }),
  ],
  controllers: [DocumentosController],
  providers: [DocumentosService],
  exports: [DocumentosService],
})
export class DocumentosModule {}
