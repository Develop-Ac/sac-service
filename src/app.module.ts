import { Module } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { S3Module } from './storage/s3.module';
import { kanbanModule } from './sac/kanban/kanban.module';
import { MidiasModule } from './sac/midias/midias.module';
import { DocumentosModule } from './sac/documentos/documentos.module';
import { MetricsModule } from './metrics/metrics.module';


@Module({
imports: [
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
