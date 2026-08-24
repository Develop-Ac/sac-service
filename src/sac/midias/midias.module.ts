// src/sac/midias/midias.module.ts
import { Module } from '@nestjs/common';
import { S3Module } from '../../storage/s3.module';
import { MidiasController } from './midias.controller';
import { MidiasRepository } from './midias.repository';
import { MidiasService } from './midias.service';

@Module({
  // O @fastify/multipart é registrado globalmente no main.ts, com
  // limits.fileSize baseado em S3_MAX_UPLOAD_MB.
  imports: [S3Module],
  controllers: [MidiasController],
  providers: [MidiasService, MidiasRepository],
  exports: [MidiasService],
})
export class MidiasModule {}
