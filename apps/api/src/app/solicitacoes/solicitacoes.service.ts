import { Injectable, Inject, Optional, ForbiddenException, NotFoundException } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CriarSolicitacaoDto } from './dto/criar-solicitacao.dto';
import { SolicitacaoValidator } from './solicitacao.validator';
import { RiscosService } from './riscos.service';
import { TrilhaAuditoria } from './trilha';
import { FiltroListagem, ISolicitacoesRepository, SOLICITACOES_REPOSITORY } from './solicitacoes.repository';
import { FirestoreService } from '../database/firestore.service';
import { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { OrigemFluxo, resolverFluxoPorCategoria } from '@alcadas-core/models';
import { garantirCentroDeCustoAtivo } from './centro-de-custo';

@Injectable()
export class SolicitacoesService {
  constructor(
    private readonly validador: SolicitacaoValidator,
    @Inject(SOLICITACOES_REPOSITORY) private readonly repository: ISolicitacoesRepository,
    @Optional() private readonly firestore?: FirestoreService,
    @Optional() private readonly riscos?: RiscosService,
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {}

  async avaliarFluxoCompativel(tenantId: string, dto: CriarSolicitacaoDto): Promise<{
    fluxoId: string;
    fluxoNome: string;
    totalEtapas: number;
    etapaAtual: number;
    aprovadorEsperadoPapel: string;
    aprovadorEsperadoNivel: 'N1' | 'N2' | 'N3';
    origemFluxo: OrigemFluxo;
    violouTeto?: boolean;
    tetoMaximo?: number;
  }> {
    // 1. A categoria escolhida decide o fluxo (#119). O fluxoId/fluxoNome enviados pelo
    //    cliente são ignorados: quem escolhe o fluxo (e o teto) é a regra do tenant.
    if (this.firestore) {
      try {
        const workflows = await this.firestore.listTenantCollection<Record<string, unknown>>(
          tenantId,
          'workflows',
        );
        const centro = (dto.centroCustoId || '').toLowerCase().trim();
        const { fluxo: ativo } = resolverFluxoPorCategoria(workflows, dto.categoria, (w) => {
          if (!centro) return false;
          return ['locationOrCenter', 'department', 'costCenter']
            .map((campo) => String(w[campo] ?? '').toLowerCase())
            .some((valor) => valor.includes(centro));
        });

        if (ativo) {
          const ceiling = typeof ativo['ceilingAmount'] === 'number' && ativo['ceilingAmount'] > 0
            ? ativo['ceilingAmount']
            : Infinity;
          const violouTeto = dto.valor > ceiling;
          const totalEtapas = Array.isArray(ativo['steps']) && ativo['steps'].length > 1
            ? ativo['steps'].length
            : dto.valor > 5000 ? 3 : dto.valor > 1000 ? 2 : 1;
          return {
            fluxoId: String(ativo['id'] ?? 'wf-custom'),
            fluxoNome: String(ativo['title'] ?? 'Fluxo Customizado de Alçada'),
            origemFluxo: 'CATEGORIA',
            totalEtapas,
            etapaAtual: 1,
            aprovadorEsperadoPapel: 'APROVADOR_N1',
            aprovadorEsperadoNivel: 'N1',
            violouTeto,
            tetoMaximo: Number.isFinite(ceiling) ? ceiling : undefined,
          };
        }
      } catch {
        // Fallback para a esteira padrão de alçadas
      }
    }

    // 2. Categoria sem fluxo ativo: a solicitação segue a esteira padrão (não é bloqueada).
    //    Faixas de alçada: N1 <= 1.000, N2 <= 5.000, N3 > 5.000.
    if (dto.valor <= 1000) {
      return {
        fluxoId: 'tier-n1',
        fluxoNome: 'Alçada N1 — Coordenação',
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        origemFluxo: 'PADRAO',
      };
    }

    if (dto.valor <= 5000) {
      return {
        fluxoId: 'tier-n2',
        fluxoNome: 'Alçada N2 — Gerência',
        totalEtapas: 2,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        origemFluxo: 'PADRAO',
      };
    }

    return {
      fluxoId: 'tier-n3',
      fluxoNome: 'Alçada N3 — Diretoria Executiva / CFO',
      totalEtapas: 3,
      etapaAtual: 1,
      aprovadorEsperadoPapel: 'APROVADOR_N1',
      aprovadorEsperadoNivel: 'N1',
      origemFluxo: 'PADRAO',
    };
  }

  async criarSolicitacao(
    dto: CriarSolicitacaoDto,
    tenantId: string,
    solicitanteId: string,
    usuario?: UsuarioAutenticado,
  ) {
    this.validador.validarCriacao(dto);

    if (usuario && (usuario.costCenterId || usuario.departmentId)) {
      const globalRoles = ['DIRETOR_CFO', 'ADMIN', 'SUPER_USER'];
      const ehGlobal = (usuario.papeis || []).some((p) => globalRoles.includes(p));
      if (!ehGlobal) {
        const centroEsperado = (usuario.costCenterId || '').toLowerCase().trim();
        const deptoEsperado = (usuario.departmentId || '').toLowerCase().trim();
        const centroInformado = (dto.centroCustoId || '').toLowerCase().trim();

        const ccValido =
          (centroEsperado && centroInformado === centroEsperado) ||
          (deptoEsperado && centroInformado === deptoEsperado);

        if (!ccValido) {
          throw new ForbiddenException(
            'O solicitante só pode submeter solicitações para o centro de custo do seu próprio departamento.',
          );
        }
      }
    }

    if (this.firestore) {
      await garantirCentroDeCustoAtivo(this.firestore, tenantId, dto.centroCustoId);
    }

    const fluxo = await this.avaliarFluxoCompativel(tenantId, dto);
    const solicitacaoId = `sol-${uuidv4().substring(0, 8)}`;
    const agora = new Date().toISOString();
    const avaliacaoRisco = this.riscos
      ? await this.riscos.avaliar({
          tenantId,
          centroCustoId: dto.centroCustoId,
          categoria: dto.categoria,
          valor: dto.valor,
          fornecedor: dto.fornecedor ?? null,
        })
      : null;

    const status = fluxo.violouTeto ? 'EM_AJUSTE' : 'PENDENTE';
    const alertasCombinados: string[] = [];
    if (fluxo.violouTeto) {
      alertasCombinados.push(
        `Teto de alçada excedido para o fluxo ${fluxo.fluxoNome}. Valor solicitado: ${dto.valor}, limite máximo: ${fluxo.tetoMaximo}.`,
      );
    }
    if (avaliacaoRisco?.alertaRisco) {
      alertasCombinados.push(avaliacaoRisco.alertaRisco);
    }
    const alertaRisco = alertasCombinados.length > 0 ? alertasCombinados.join(' | ') : null;

    const solicitacao = {
      id: solicitacaoId,
      tenantId,
      centroCustoId: dto.centroCustoId,
      solicitanteId,
      solicitanteNome: dto.solicitanteNome || null,
      solicitanteCargo: dto.solicitanteCargo || null,
      valor: dto.valor,
      categoria: dto.categoria,
      justificativa: dto.justificativa || '',
      fornecedor: dto.fornecedor || null,
      status,
      alertaRisco,
      splitSuspected: avaliacaoRisco?.splitSuspected ?? false,
      suspiciousDuplicate: avaliacaoRisco?.suspiciousDuplicate ?? false,
      somaJanela30Dias: avaliacaoRisco?.somaJanela30Dias ?? dto.valor,
      versao: 1,
      fluxoId: fluxo.fluxoId,
      fluxoNome: fluxo.fluxoNome,
      origemFluxo: fluxo.origemFluxo,
      totalEtapas: fluxo.totalEtapas,
      etapaAtual: fluxo.etapaAtual,
      aprovadorEsperadoPapel: fluxo.aprovadorEsperadoPapel,
      aprovadorEsperadoNivel: fluxo.aprovadorEsperadoNivel,
      createdAt: agora,
      updatedAt: agora,
    };

    const eloTrilha = TrilhaAuditoria.gerarEloGenese({
      centroCustoId: dto.centroCustoId,
      valor: dto.valor,
      categoria: dto.categoria,
      fluxoId: fluxo.fluxoId,
      totalEtapas: fluxo.totalEtapas,
    }, solicitanteId, agora);

    await this.repository.salvarComTrilha(solicitacao, eloTrilha);

    // Registra elos preventivos na trilha criptográfica SHA-256 (RF05 / RF06)
    if (this.auditoria && avaliacaoRisco?.splitSuspected) {
      await this.auditoria.recordEvent({
        tenantId,
        requestId: solicitacaoId,
        tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
        authorId: solicitanteId,
        authorRole: 'SOLICITANTE',
        payload: {
          solicitacaoId,
          centroCustoId: dto.centroCustoId,
          categoria: dto.categoria,
          valorSolicitacao: dto.valor,
          somaJanela30Dias: avaliacaoRisco.somaJanela30Dias,
          tetoReferencia: avaliacaoRisco.tetoReferencia,
          solicitacoesNaJanela30d: avaliacaoRisco.solicitacoesNaJanela30d,
        },
      });
    }

    if (this.auditoria && avaliacaoRisco?.suspiciousDuplicate) {
      await this.auditoria.recordEvent({
        tenantId,
        requestId: solicitacaoId,
        tipoEvento: 'ALERTA_DUPLICIDADE',
        authorId: solicitanteId,
        authorRole: 'SOLICITANTE',
        payload: {
          solicitacaoId,
          centroCustoId: dto.centroCustoId,
          valor: dto.valor,
          fornecedor: dto.fornecedor ?? null,
          duplicataDeId: avaliacaoRisco.duplicataDeId,
        },
      });
    }

    return solicitacao;
  }

  async listarPorTenant(tenantId: string, filtro: FiltroListagem) {
    return this.repository.listarPorTenant(tenantId, filtro);
  }

  async obterPorId(tenantId: string, id: string) {
    const solicitacao = await this.repository.buscarPorId(tenantId, id);
    if (!solicitacao) {
      throw new NotFoundException('Solicitação não encontrada.');
    }
    return solicitacao;
  }
}
