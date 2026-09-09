import { Module } from '@nestjs/common';
import { kanbanService } from './kanban.service';
import { kanbanController } from './kanban.controller';
import { kanbanRepository } from './kanban.repository';
import { KanbanAvisosService } from './kanban-avisos.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { MidiasModule } from '../midias/midias.module';

@Module({
  imports: [PrismaModule, MidiasModule],
  controllers: [kanbanController],
  providers: [kanbanService, kanbanRepository, KanbanAvisosService],
  exports: [kanbanService, kanbanRepository],
})
export class kanbanModule {}
