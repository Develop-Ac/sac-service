
import {
  Controller, Get, Put, Body, Param, Delete, Query, Headers, BadRequestException,
} from '@nestjs/common';
import { kanbanService } from './kanban.service';
import { AcessoSacService } from './acesso-sac.service';
import { VendaCeltaService } from './venda-celta.service';
import { ApiTags, ApiBody, ApiResponse } from '@nestjs/swagger';
import type { ItemReclamado, NotaDevolucao } from './kanban.service';

export type { ItemReclamado, NotaDevolucao };

class KanbanItemDto {
  id: string;
  data: string;
  tipo: string;
  custo: string;
  title: string;
  venda: string;
  cliente: string;
  solucao: string;
  vendedor: string;
  createdAt: number;
  reclamacao: string;
  dataSolucao: string;
  itemReclamado: string;
  dptoResponsavel: string;
  etapa: 'aguardando_atendimento' | 'em_analise' | 'aguardando_terceiro' | 'finalizado';
  devolucao: string;
  notaOuCupomFiscal: string;
  notaDevolucao: string;
  credito: string;
  numeroDacte: string;
  devolutivaSac: string;
  telefone: string;
  responsavel: string;
  freteIda?: string;
  freteVolta?: string;
  /** Data da venda no Celta (AAAA-MM-DD). "" ou null apaga. */
  dataVenda?: string;
  /** Itens da venda que o cliente reclamou (gravados em jsonb). */
  itensReclamados?: ItemReclamado[];
  /** NF-e de devolução vinculadas (jsonb). Ausente não mexe; [] ou null apaga. */
  notasDevolucao?: NotaDevolucao[] | null;
  /** Nome do usuário logado que abriu a solicitação (alvo do aviso de conclusão). */
  quemCriou?: string;
  imagens: string[];
  /** Documentos do scan-service. Aceita lista ou objeto único no PUT; o GET devolve sempre lista. */
  minion: { docTypeLabel: string; descricao: string }[];
}

class UpdateEtapaDto {
  etapa: 'aguardando_atendimento' | 'em_analise' | 'aguardando_terceiro' | 'finalizado';
}

@ApiTags('Compras - Kanban')
@Controller('kanban')
export class kanbanController {
  constructor(
    private readonly service: kanbanService,
    private readonly acesso: AcessoSacService,
    private readonly vendaCelta: VendaCeltaService,
  ) {}


  @Get()
  @ApiResponse({ status: 200, description: 'Lista agrupada por etapa', type: KanbanItemDto, isArray: true })
  async getKanban() {
    return await this.service.getKanban();
  }


  @Put('etapa/:id')
  @ApiBody({
    type: UpdateEtapaDto,
    examples: {
      exemplo: {
        summary: 'Atualizar etapa',
        value: { etapa: 'em_analise' }
      }
    }
  })
  @ApiResponse({ status: 200, description: 'Atualiza apenas a etapa do item Kanban' })
  async updateEtapa(
    @Body() body: UpdateEtapaDto,
    @Param('id') id: string,
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    return await this.service.updateEtapa(id, body.etapa, await this.acesso.nome(usuarioId, appToken));
  }


  @Put()
  @ApiBody({
    type: KanbanItemDto,
    examples: {
      exemplo: {
        summary: 'Criar item Kanban',
        value: {
          id: 'w50j7-mi64wnlb',
          data: '2025-11-06',
          tipo: '',
          custo: '',
          title: 'garantia #001',
          venda: '',
          cliente: '',
          solucao: '',
          vendedor: '',
          createdAt: 1763564731247,
          reclamacao: '',
          dataSolucao: '',
          itemReclamado: '',
          dptoResponsavel: '',
          etapa: 'aguardando_atendimento',
          devolucao: '',
          notaOuCupomFiscal: '',
          notaDevolucao: '',
          credito: '',
          numeroDacte: '',
          devolutivaSac: '',
          telefone: '(11) 99999-0000',
          responsavel: 'joao.silva',
          quemCriou: 'João Silva',
          dataVenda: '2026-12-04',
          itensReclamados: [
            { venda: '587373', item: 1, codigo: '27044', descricao: 'PALHETA DIANTEIRA', quantidade: 1, quantidadeVendida: 1, nota: '158080' }
          ],
          minion: [
            { docTypeLabel: 'N.I de Garantia', descricao: '1244' }
          ]
        }
      }
    }
  })
  @ApiResponse({ status: 200, description: 'Cria um novo item Kanban', type: KanbanItemDto })
  async createKanban(
    @Body() data: KanbanItemDto,
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    // O autor do movimento da linha do tempo é quem está na sessão (proxy do front), nunca o corpo.
    return await this.service.createKanban(data, await this.acesso.nome(usuarioId, appToken));
  }

  /** Dados da venda do Celta (empresa 3) para preencher o atendimento: ?vendas=587373,587388 (até 5). */
  @Get('venda-celta')
  async buscarVendaCelta(
    @Query('vendas') vendas?: string,
    @Headers('x-user-id') usuarioId?: string,
    @Headers('x-app-token') appToken?: string,
  ) {
    await this.acesso.exigir(usuarioId, appToken, 'visualizar');
    const numeros = [...new Set(String(vendas ?? '').split(',').map((v) => v.trim()).filter((v) => /^\d+$/.test(v)))];
    if (numeros.length === 0 || numeros.length > 5) throw new BadRequestException('Informe de 1 a 5 números de venda.');
    return await this.vendaCelta.buscar(numeros);
  }

    @Delete(':id')
  async deleteKanban(@Param('id') id: string) {
    return await this.service.deleteKanban(id);
  }
}
 