import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { S3Module } from './storage/s3.module';
import { kanbanModule } from './sac/kanban/kanban.module';
import { MidiasModule } from './sac/midias/midias.module';
import { DocumentosModule } from './sac/documentos/documentos.module';
import { MetricsModule } from './metrics/metrics.module';
import { AvisosModule } from './common/avisos/avisos.module';
import { CATALOGO_SAC } from './avisos.catalogo';


@Module({
imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Avisos da intranet (catálogo em src/avisos.catalogo.ts; regras nascem inativas)
    AvisosModule.forRoot({ servico: 'sac', catalogo: CATALOGO_SAC }),
    PrismaModule,
    S3Module,
    kanbanModule,
    MidiasModule,
    DocumentosModule,
    MetricsModule,
    PrometheusModule.register({
      defaultMetrics: { enabled: true }, // CPU, memória, event loop, GC
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
