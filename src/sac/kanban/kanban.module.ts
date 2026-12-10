import { Module } from '@nestjs/common';
import { kanbanService } from './kanban.service';
import { kanbanController } from './kanban.controller';
import { kanbanRepository } from './kanban.repository';
import { KanbanAvisosService } from './kanban-avisos.service';
import { ErpApiService } from './erp-api.service';
import { VendaCeltaService } from './venda-celta.service';
import { AtualizacoesService } from './atualizacoes.service';
import { AtualizacoesController } from './atualizacoes.controller';
import { AcessoSacService } from './acesso-sac.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { MidiasModule } from '../midias/midias.module';

@Module({
  imports: [PrismaModule, MidiasModule],
  controllers: [kanbanController, AtualizacoesController],
  providers: [kanbanService, kanbanRepository, KanbanAvisosService, ErpApiService, VendaCeltaService, AtualizacoesService, AcessoSacService],
  exports: [kanbanService, kanbanRepository],
})
export class kanbanModule {}
