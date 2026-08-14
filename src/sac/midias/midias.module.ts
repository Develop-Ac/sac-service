// src/sac/midias/midias.module.ts
import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { S3Module } from '../../storage/s3.module';
import { MidiasController } from './midias.controller';
import { MidiasRepository } from './midias.repository';
import { MidiasService } from './midias.service';

const MAX_UPLOAD_MB = Number(process.env.S3_MAX_UPLOAD_MB || 100);

@Module({
  imports: [
    S3Module,
    // memoryStorage: o buffer vai direto pro MinIO, sem passar por disco.
    MulterModule.register({
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
    }),
  ],
  controllers: [MidiasController],
  providers: [MidiasService, MidiasRepository],
  exports: [MidiasService],
})
export class MidiasModule {}
