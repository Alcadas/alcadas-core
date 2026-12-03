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
import {
  ConfigRiscoFluxo,
  NoFluxo,
  OrigemFluxo,
  aplicarFluxo,
  mapearPapelRegraParaSistema,
  resolverFluxoPorCategoria,
} from '@alcadas-core/models';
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

  async avaliarFluxoCompativel(
    tenantId: string,
    dto: CriarSolicitacaoDto,
    departamentoUsuario?: string,
  ): Promise<{
    fluxoId: string;
    fluxoNome: string;
    totalEtapas: number;
    etapaAtual: number;
    aprovadorEsperadoPapel: string;
    aprovadorEsperadoNivel: 'N1' | 'N2' | 'N3';
    origemFluxo: OrigemFluxo;
    etapasFluxo?: string[];
    quorumFluxo?: 'UNICO' | 'DUPLO' | 'UNANIME';
    slaHoras?: number | null;
    configRisco?: ConfigRiscoFluxo | null;
    violouTeto?: boolean;
    tetoMaximo?: number;
  }> {
    // 1. A categoria + departamento decidem o fluxo (#119 / fluxos inteligentes).
    //    O fluxoId/fluxoNome enviados pelo cliente são ignorados.
    if (this.firestore) {
      try {
        const workflows = await this.firestore.listTenantCollection<Record<string, unknown>>(
          tenantId,
          'workflows',
        );
        let departamento = departamentoUsuario?.trim() || undefined;
        if (!departamento && dto.centroCustoId && typeof this.firestore.getTenantDocument === 'function') {
          const ccDoc = await this.firestore.getTenantDocument<Record<string, unknown>>(
            tenantId,
            'cost_centers',
            dto.centroCustoId,
          );
          const depFromCc = ccDoc?.['department'] ?? ccDoc?.['departamento'];
          if (typeof depFromCc === 'string' && depFromCc.trim()) {
            departamento = depFromCc.trim();
          }
        }

        const centro = (dto.centroCustoId || '').toLowerCase().trim();
        const { fluxo: ativo } = resolverFluxoPorCategoria(
          workflows,
          dto.categoria,
          (w) => {
            if (!centro) return false;
            return ['locationOrCenter', 'department', 'costCenter']
              .map((campo) => String(w[campo] ?? '').toLowerCase())
              .some((valor) => valor.includes(centro));
          },
          departamento,
        );

        if (ativo) {
          const nodes = Array.isArray(ativo['nodes']) ? (ativo['nodes'] as NoFluxo[]) : [];
          if (nodes.length > 0) {
            const aplicado = aplicarFluxo(nodes, dto.valor);
            const fallbackCeiling =
              typeof ativo['ceilingAmount'] === 'number' && ativo['ceilingAmount'] > 0
                ? ativo['ceilingAmount']
                : null;
            const teto = aplicado.teto ?? fallbackCeiling;
            const violouTeto = aplicado.violouTeto || (teto !== null && dto.valor > teto);

            const etapasMapeadas = aplicado.aprovadores.map((p) =>
              mapearPapelRegraParaSistema(p),
            );
            const etapasFluxo =
              etapasMapeadas.length > 0 ? etapasMapeadas.map((e) => e.papel) : undefined;
            const primeiro = etapasMapeadas[0];
            const totalEtapas =
              etapasMapeadas.length > 0
                ? etapasMapeadas.length
                : Array.isArray(ativo['steps']) && ativo['steps'].length > 1
                  ? ativo['steps'].length
                  : dto.valor > 5000
                    ? 3
                    : dto.valor > 1000
                      ? 2
                      : 1;

            return {
              fluxoId: String(ativo['id'] ?? 'wf-custom'),
              fluxoNome: String(ativo['title'] ?? 'Fluxo Customizado de Alçada'),
              origemFluxo: 'CATEGORIA',
              totalEtapas,
              etapaAtual: 1,
              aprovadorEsperadoPapel: primeiro?.papel ?? 'APROVADOR_N1',
              aprovadorEsperadoNivel: primeiro?.nivel ?? 'N1',
              ...(etapasFluxo ? { etapasFluxo } : {}),
              quorumFluxo: aplicado.quorum,
              slaHoras: aplicado.slaHoras,
              ...(aplicado.configRisco ? { configRisco: aplicado.configRisco } : {}),
              violouTeto,
              tetoMaximo: teto ?? undefined,
            };
          }

          // Fallback para fluxos legados sem nós persistidos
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

    const fluxo = await this.avaliarFluxoCompativel(tenantId, dto, usuario?.departmentId);
    const solicitacaoId = `sol-${uuidv4().substring(0, 8)}`;
    const agora = new Date().toISOString();
    const slaExpiraEm =
      typeof fluxo.slaHoras === 'number' && fluxo.slaHoras > 0
        ? new Date(Date.parse(agora) + fluxo.slaHoras * 3600_000).toISOString()
        : null;
    const avaliacaoRisco = this.riscos
      ? await this.riscos.avaliar({
          tenantId,
          centroCustoId: dto.centroCustoId,
          categoria: dto.categoria,
          valor: dto.valor,
          fornecedor: dto.fornecedor ?? null,
          ...(fluxo.configRisco
            ? {
                janelaFracionamentoDias: fluxo.configRisco.janelaDias,
                verificarFracionamento: fluxo.configRisco.verificarFracionamento,
                verificarDuplicidade: fluxo.configRisco.verificarDuplicidade,
              }
            : {}),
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
      ...(fluxo.etapasFluxo ? { etapasFluxo: fluxo.etapasFluxo } : {}),
      ...(fluxo.quorumFluxo ? { quorumFluxo: fluxo.quorumFluxo } : {}),
      ...(fluxo.slaHoras !== undefined ? { slaHoras: fluxo.slaHoras } : {}),
      ...(slaExpiraEm ? { slaExpiraEm } : {}),
      ...(fluxo.quorumFluxo === 'DUPLO' || fluxo.quorumFluxo === 'UNANIME'
        ? { aprovacoesEtapaAtual: [] as string[] }
        : {}),
      ...(fluxo.tetoMaximo !== undefined ? { tetoMaximo: fluxo.tetoMaximo } : {}),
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
