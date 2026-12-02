import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AuthenticatedUser,
  CancelamentoSolicitacaoDto,
  DecisaoAjusteDto,
  DecisaoAprovacaoDto,
  DecisaoRejeicaoDto,
  EloAuditoriaDto,
  SolicitacaoResponseDto,
  UserRole,
} from '@alcadas-core/models';
import { VerificacaoTrilhaResultado } from '../auditoria/auditoria.service';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { DecisoesService } from './decisoes.service';

/** Papéis com competência de decisão (ADR-007). A alçada e o SoD são conferidos no caso de uso. */
export const PAPEIS_APROVADORES: UserRole[] = [
  'USER_NORMAL',
  'SUPER_USER',
  'APROVADOR_N1',
  'APROVADOR_N2',
  'DIRETOR_CFO',
];

/** Papéis que podem consultar/verificar a trilha (o solicitante só a do próprio pedido). */
export const PAPEIS_LEITURA_TRILHA: UserRole[] = [
  ...PAPEIS_APROVADORES,
  'SOLICITANTE',
  'AUDITOR',
  'ADMIN',
];

@Controller('solicitacoes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DecisoesController {
  constructor(private readonly decisoesService: DecisoesService) {}

  /**
   * T02: POST /api/solicitacoes/:id/aprovar
   */
  @Post(':id/aprovar')
  @Roles(...PAPEIS_APROVADORES)
  @HttpCode(HttpStatus.OK)
  async aprovar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DecisaoAprovacaoDto,
  ): Promise<SolicitacaoResponseDto> {
    return this.decisoesService.aprovarSolicitacao(user, id, dto);
  }

  /**
   * T03: POST /api/solicitacoes/:id/rejeitar
   */
  @Post(':id/rejeitar')
  @Roles(...PAPEIS_APROVADORES)
  @HttpCode(HttpStatus.OK)
  async rejeitar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DecisaoRejeicaoDto,
  ): Promise<SolicitacaoResponseDto> {
    return this.decisoesService.rejeitarSolicitacao(user, id, dto);
  }

  /**
   * T04: POST /api/solicitacoes/:id/ajuste
   */
  @Post(':id/ajuste')
  @Roles(...PAPEIS_APROVADORES)
  @HttpCode(HttpStatus.OK)
  async solicitarAjuste(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DecisaoAjusteDto,
  ): Promise<SolicitacaoResponseDto> {
    return this.decisoesService.solicitarAjuste(user, id, dto);
  }

  /**
   * T06: POST /api/solicitacoes/:id/cancelar — desistência do autor (só EM_AJUSTE; o autor é conferido no caso de uso)
   */
  @Post(':id/cancelar')
  @Roles(...PAPEIS_LEITURA_TRILHA)
  @HttpCode(HttpStatus.OK)
  async cancelar(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelamentoSolicitacaoDto,
  ): Promise<SolicitacaoResponseDto> {
    return this.decisoesService.cancelarSolicitacao(user, id, dto);
  }

  /**
   * T05: PUT /api/solicitacoes/:id — Edição / Ajuste da solicitação pelo solicitante
   */
  @Put(':id')
  @Roles(...PAPEIS_LEITURA_TRILHA)
  @HttpCode(HttpStatus.OK)
  async atualizarSolicitacao(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    dto: {
      centroCustoId?: string;
      categoria?: string;
      valor?: number;
      justificativa?: string;
      fornecedor?: string | null;
      rascunho?: boolean;
    },
  ): Promise<SolicitacaoResponseDto> {
    return this.decisoesService.atualizarOuReenviarSolicitacao(user, id, dto);
  }

  /**
   * GET /api/solicitacoes/:id/trilha — linha do tempo com os elos SHA-256 (US-07).
   */
  @Get(':id/trilha')
  @Roles(...PAPEIS_LEITURA_TRILHA)
  async obterTrilha(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<EloAuditoriaDto[]> {
    return this.decisoesService.obterTrilha(user, id);
  }

  /**
   * POST /api/solicitacoes/:id/trilha/verificar — recalcula a cadeia e aponta o elo adulterado (US-08).
   */
  @Post(':id/trilha/verificar')
  @Roles(...PAPEIS_LEITURA_TRILHA)
  @HttpCode(HttpStatus.OK)
  async verificarTrilha(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<VerificacaoTrilhaResultado> {
    return this.decisoesService.verificarTrilha(user, id);
  }

  /**
   * GET /api/solicitacoes/:id/trilha/exportar?formato=json|csv — exportação de conformidade (RF09 / US-13).
   */
  @Get(':id/trilha/exportar')
  @Roles('AUDITOR', 'ADMIN', 'DIRETOR_CFO', 'SUPER_USER')
  async exportarTrilha(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('formato') formato = 'json',
    @Res() res: Response,
  ): Promise<void> {
    const resultado = await this.decisoesService.exportarTrilha(user, id, formato);
    if (resultado.formato === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="trilha-${id}.csv"`);
      res.status(HttpStatus.OK).send(resultado.conteudo);
      return;
    }
    res.status(HttpStatus.OK).json(resultado.conteudo);
  }
}
