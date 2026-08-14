// src/sac/documentos/documentos.controller.ts
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DocumentosService } from './documentos.service';

@ApiTags('SAC - Documentos')
@Controller('documentos')
export class DocumentosController {
  constructor(private readonly service: DocumentosService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista os documentos digitalizados do SAC',
    description:
      'Consulta o scan-service (SCAN_SERVICE_URL) e devolve apenas os documentos do bucket do SAC.',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de documentos',
    schema: {
      example: {
        total: 2,
        documentos: [
          { docTypeLabel: 'N.I de Garantia', descricao: '1244' },
          { docTypeLabel: 'N.I de Garantia', descricao: '12345' },
        ],
      },
    },
  })
  @ApiResponse({ status: 503, description: 'scan-service indisponível ou não configurado' })
  async listar() {
    return this.service.listar();
  }
}
