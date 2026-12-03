import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApprovalLevel,
  ApprovalTier,
  AuthenticatedUser,
  CancelamentoSolicitacaoDto,
  DecisaoAjusteDto,
  DecisaoAprovacaoDto,
  DecisaoRejeicaoDto,
  EloAuditoriaDto,
  NoFluxo,
  OrigemFluxo,
  SolicitacaoResponseDto,
  aplicarFluxo,
  mapearPapelRegraParaSistema,
  nivelPorPapelSistema,
  resolverFluxoPorCategoria,
} from '@alcadas-core/models';
import { AuditoriaService, VerificacaoTrilhaResultado } from '../auditoria/auditoria.service';
import { FirestoreService } from '../database/firestore.service';
import { garantirCentroDeCustoAtivo } from './centro-de-custo';
import {
  MaquinaEstadosService,
  REQUESTS_COLLECTION,
  SOLICITACOES_COLLECTION_ALIAS,
  normalizarSolicitacao,
} from './maquina-estados.service';

const APPROVAL_TIERS_COLLECTION = 'approval_tiers';
const WORKFLOWS_COLLECTION = 'workflows';
const JANELA_ANTI_FRACIONAMENTO_MS = 30 * 24 * 60 * 60 * 1000;
const JANELA_DUPLICIDADE_MS = 7 * 24 * 60 * 60 * 1000;

export const APPROVER_ROLES = new Set([
  'APROVADOR_N1',
  'APROVADOR_N2',
  'DIRETOR_CFO',
  'USER_NORMAL',
  'SUPER_USER',
]);

/** Papéis que leem a trilha de qualquer solicitação do tenant (ADR-007). */
const LEITORES_TRILHA = new Set([...APPROVER_ROLES, 'AUDITOR', 'ADMIN']);

const DEFAULT_CEILING_BY_LEVEL: Record<ApprovalLevel, number | null> = {
  N1: 1000.0,
  N2: 5000.0,
  N3: null, // Diretoria Executiva / CFO sem limite superior
};

/**
 * Casos de uso da Jornada 3 (decisão do aprovador) e da Jornada 5 (trilha).
 * A submissão e a listagem (Jornada 2) ficam no SolicitacoesService.
 * Toda mudança de status passa pela MaquinaEstadosService (ADR-005); este serviço
 * só acrescenta as guardas de negócio — SoD (RN03) e teto de alçada (RN01).
 */
@Injectable()
export class DecisoesService {
  constructor(
    private readonly firestore: FirestoreService,
    private readonly auditoria: AuditoriaService,
    private readonly maquinaEstados: MaquinaEstadosService,
  ) {}

  /** T02 — POST /api/solicitacoes/{id}/aprovar */
  async aprovarSolicitacao(
    user: AuthenticatedUser,
    solicitacaoId: string,
    dto: DecisaoAprovacaoDto,
  ): Promise<SolicitacaoResponseDto> {
    let alcada: { level: ApprovalLevel; maxAmount: number | null } | undefined;
    const observacao = typeof dto?.observacao === 'string' ? dto.observacao.trim() : undefined;

    return this.maquinaEstados.executar({
      user,
      solicitacaoId,
      acao: 'APROVAR',
      versaoInformada: dto?.versao,
      validar: async (solicitacao) => {
        await this.assertSegregationOfDuties(user, solicitacao);
        alcada = await this.assertApproverWithinCeiling(user, solicitacao);
        this.assertCurrentStageApprover(user, solicitacao);
        await this.assertApproverDepartment(user, solicitacao);
        const exigeQuorumMultiplo =
          solicitacao.quorumFluxo === 'DUPLO' || solicitacao.quorumFluxo === 'UNANIME';
        if (
          exigeQuorumMultiplo &&
          Array.isArray(solicitacao.aprovacoesEtapaAtual) &&
          solicitacao.aprovacoesEtapaAtual.includes(user.userId)
        ) {
          throw new ConflictException(
            'Quórum Múltiplo: você já assinou esta etapa. Aguardando assinatura de um segundo aprovador distinto.',
          );
        }
      },
      alteracoes: (solicitacao) => {
        const etapaAtual = solicitacao.etapaAtual ?? 1;
        const totalEtapas = solicitacao.totalEtapas ?? 1;
        const exigeQuorumMultiplo =
          solicitacao.quorumFluxo === 'DUPLO' || solicitacao.quorumFluxo === 'UNANIME';
        const assinaturasPrevias = Array.isArray(solicitacao.aprovacoesEtapaAtual)
          ? solicitacao.aprovacoesEtapaAtual
          : [];
        const assinaturasAtualizadas = [...assinaturasPrevias, user.userId];
        const aguardandoSegundoAprovador =
          exigeQuorumMultiplo && assinaturasAtualizadas.length < 2;

        if (aguardandoSegundoAprovador) {
          return {
            aprovadorId: user.userId,
            decididoPorId: user.userId,
            aprovacoesEtapaAtual: assinaturasAtualizadas,
            status: 'PENDENTE',
            ...(observacao ? { observacaoDecisao: observacao } : {}),
          };
        }

        const ehAprovadorNivelFinal =
          user.role === 'DIRETOR_CFO' || user.role === 'SUPER_USER' || alcada?.level === 'N3';
        const isAvanco = etapaAtual < totalEtapas && !ehAprovadorNivelFinal;

        if (isAvanco) {
          const proximaEtapa = etapaAtual + 1;
          const papelDaEsteira =
            Array.isArray(solicitacao.etapasFluxo) && solicitacao.etapasFluxo[proximaEtapa - 1]
              ? solicitacao.etapasFluxo[proximaEtapa - 1]
              : null;
          const proximoPapel = papelDaEsteira ?? (proximaEtapa === 2 ? 'APROVADOR_N2' : 'DIRETOR_CFO');
          const proximoNivel: ApprovalLevel = papelDaEsteira
            ? nivelPorPapelSistema(papelDaEsteira)
            : proximaEtapa === 2
              ? 'N2'
              : 'N3';

          return {
            aprovadorId: user.userId,
            decididoPorId: user.userId,
            etapaAtual: proximaEtapa,
            aprovadorEsperadoPapel: proximoPapel,
            aprovadorEsperadoNivel: proximoNivel,
            ...(exigeQuorumMultiplo ? { aprovacoesEtapaAtual: [] } : {}),
            status: 'PENDENTE',
            ...(observacao ? { observacaoDecisao: observacao } : {}),
          };
        }

        return {
          aprovadorId: user.userId,
          decididoPorId: user.userId,
          ...(solicitacao.totalEtapas ? { etapaAtual: totalEtapas } : {}),
          ...(exigeQuorumMultiplo ? { aprovacoesEtapaAtual: [] } : {}),
          status: 'APROVADA',
          ...(observacao ? { observacaoDecisao: observacao } : {}),
        };
      },
      payload: (solicitacao) => {
        const etapaAtual = solicitacao.etapaAtual ?? 1;
        const totalEtapas = solicitacao.totalEtapas ?? 1;
        const exigeQuorumMultiplo =
          solicitacao.quorumFluxo === 'DUPLO' || solicitacao.quorumFluxo === 'UNANIME';
        const assinaturasPrevias = Array.isArray(solicitacao.aprovacoesEtapaAtual)
          ? solicitacao.aprovacoesEtapaAtual
          : [];
        const assinaturasAtualizadas = [...assinaturasPrevias, user.userId];
        const aguardandoSegundoAprovador =
          exigeQuorumMultiplo && assinaturasAtualizadas.length < 2;

        if (aguardandoSegundoAprovador) {
          return {
            solicitacaoId: solicitacao.id,
            aprovadorId: user.userId,
            cargo: user.role,
            nivelAlcada: alcada?.level ?? null,
            etapaAprovada: etapaAtual,
            quorumParcial: '1/2',
            aguardandoSegundoAprovador: true,
            valor: solicitacao.valor,
            observacao: observacao ?? null,
          };
        }

        const ehAprovadorNivelFinal =
          user.role === 'DIRETOR_CFO' || user.role === 'SUPER_USER' || alcada?.level === 'N3';
        const isAvanco = etapaAtual < totalEtapas && !ehAprovadorNivelFinal;

        if (isAvanco) {
          const proximaEtapa = etapaAtual + 1;
          const papelDaEsteira =
            Array.isArray(solicitacao.etapasFluxo) && solicitacao.etapasFluxo[proximaEtapa - 1]
              ? solicitacao.etapasFluxo[proximaEtapa - 1]
              : null;
          const proximoPapel = papelDaEsteira ?? (proximaEtapa === 2 ? 'APROVADOR_N2' : 'DIRETOR_CFO');
          return {
            solicitacaoId: solicitacao.id,
            aprovadorId: user.userId,
            cargo: user.role,
            nivelAlcada: alcada?.level ?? null,
            etapaAprovada: etapaAtual,
            proximaEtapa,
            aprovadorEsperadoPapel: proximoPapel,
            avancoFluxo: true,
            valor: solicitacao.valor,
            observacao: observacao ?? null,
          };
        }

        return {
          solicitacaoId: solicitacao.id,
          aprovadorId: user.userId,
          cargo: user.role,
          nivelAlcada: alcada?.level ?? null,
          limiteAlcada: alcada?.maxAmount ?? null,
          etapaAprovada: ehAprovadorNivelFinal && solicitacao.totalEtapas ? totalEtapas : etapaAtual,
          aprovacaoFinal: true,
          valor: solicitacao.valor,
          observacao: observacao ?? null,
        };
      },
    });
  }

  /** T03 — POST /api/solicitacoes/{id}/rejeitar */
  async rejeitarSolicitacao(
    user: AuthenticatedUser,
    solicitacaoId: string,
    dto: DecisaoRejeicaoDto,
  ): Promise<SolicitacaoResponseDto> {
    const motivo = this.validateDecisionReason(dto?.motivo, 'rejeição');
    return this.decidirComMotivo(user, solicitacaoId, 'REJEITAR', dto?.versao, motivo);
  }

  /** T04 — POST /api/solicitacoes/{id}/ajuste */
  async solicitarAjuste(
    user: AuthenticatedUser,
    solicitacaoId: string,
    dto: DecisaoAjusteDto,
  ): Promise<SolicitacaoResponseDto> {
    const motivo = this.validateDecisionReason(dto?.motivo, 'solicitação de ajuste');
    return this.decidirComMotivo(user, solicitacaoId, 'SOLICITAR_AJUSTE', dto?.versao, motivo);
  }

  /**
   * T06 — POST /api/solicitacoes/{id}/cancelar
   * Desistência do autor enquanto a solicitação está EM_AJUSTE. Nada é apagado:
   * ela passa a REJEITADA e o cancelamento entra na trilha SHA-256 (#120).
   */
  async cancelarSolicitacao(
    user: AuthenticatedUser,
    solicitacaoId: string,
    dto: CancelamentoSolicitacaoDto,
  ): Promise<SolicitacaoResponseDto> {
    const motivo = typeof dto?.motivo === 'string' && dto.motivo.trim() ? dto.motivo.trim() : null;

    return this.maquinaEstados.executar({
      user,
      solicitacaoId,
      acao: 'CANCELAR',
      versaoInformada: dto?.versao,
      validar: (solicitacao) => {
        if (solicitacao.solicitanteId !== user.userId) {
          throw new ForbiddenException('Só o autor da solicitação pode cancelá-la (T06).');
        }
      },
      alteracoes: () => ({
        decididoPorId: user.userId,
        motivoDecisao: motivo ?? 'Cancelada pelo solicitante.',
      }),
      payload: (solicitacao) => ({
        solicitacaoId: solicitacao.id,
        autorId: user.userId,
        desistencia: true,
        motivo,
      }),
    });
  }

  /** T05 — PUT /api/solicitacoes/{id} (Edição e reenvio pelo solicitante) */
  async atualizarOuReenviarSolicitacao(
    user: AuthenticatedUser,
    solicitacaoId: string,
    dto: {
      centroCustoId?: string;
      categoria?: string;
      valor?: number;
      justificativa?: string;
      fornecedor?: string | null;
      rascunho?: boolean;
    },
  ): Promise<SolicitacaoResponseDto> {
    const { solicitacao, collectionUsed } = await this.maquinaEstados.buscarNoTenant(
      user.tenantId,
      solicitacaoId,
    );

    // Só o autor edita ou reenvia (T05). Sem esta checagem, um aprovador ou auditor do mesmo
    // tenant reescrevia o pedido que vai decidir (alcadas-core#154, segregação de funções).
    if (solicitacao.solicitanteId !== user.userId) {
      throw new ForbiddenException('Só o autor da solicitação pode editá-la ou reenviá-la.');
    }

    if (solicitacao.status === 'APROVADA' || solicitacao.status === 'REJEITADA') {
      throw new BadRequestException(
        'Solicitações já finalizadas (aprovadas ou rejeitadas) não podem ser editadas.',
      );
    }

    if (dto.valor !== undefined) {
      if (typeof dto.valor !== 'number' || !Number.isFinite(dto.valor) || dto.valor <= 0) {
        throw new BadRequestException('CA-02.3: O valor da solicitação deve ser maior que zero.');
      }
      const partesValor = dto.valor.toString().split('.');
      if (partesValor.length > 1 && partesValor[1].length > 2) {
        throw new BadRequestException(
          'CA-02.3: O valor da solicitação deve possuir no máximo duas casas decimais.',
        );
      }
    }

    // Trocar o centro no reenvio passa pela mesma conferência da criação (CA-02.1, #169).
    if (dto.centroCustoId !== undefined && dto.centroCustoId !== solicitacao.centroCustoId) {
      await garantirCentroDeCustoAtivo(this.firestore, user.tenantId, dto.centroCustoId);
    }

    const novoCentroCustoId = dto.centroCustoId ?? solicitacao.centroCustoId;
    const novaCategoria = dto.categoria ?? solicitacao.categoria;
    const novoValor = dto.valor !== undefined ? dto.valor : solicitacao.valor;
    const novaJustificativa =
      typeof dto.justificativa === 'string' && dto.justificativa.trim()
        ? dto.justificativa.trim()
        : solicitacao.justificativa;
    const novoFornecedor =
      dto.fornecedor !== undefined ? (dto.fornecedor ?? undefined) : solicitacao.fornecedor;

    const limiteAplicavel = await this.resolverLimiteAplicavel(
      user.tenantId,
      solicitacao as SolicitacaoResponseDto & {
        limiteAlcada?: number | null;
        tetoMaximo?: number | null;
      },
      novoCentroCustoId,
      novaCategoria,
    );

    const categoriaMudou = novaCategoria !== solicitacao.categoria;
    const valorMudou = novoValor !== solicitacao.valor;
    const centroCustoMudou = novoCentroCustoId !== solicitacao.centroCustoId;
    const precisaReavaliarFluxo = categoriaMudou || valorMudou || centroCustoMudou;

    let camposFluxoAtualizado: Awaited<
      ReturnType<DecisoesService['resolverFluxoParaNovaCategoria']>
    > | null = null;
    if (precisaReavaliarFluxo) {
      const recalculado = await this.resolverFluxoParaNovaCategoria(
        user.tenantId,
        novoCentroCustoId,
        novaCategoria,
        novoValor,
      );
      if (
        categoriaMudou ||
        recalculado.origemFluxo === 'CATEGORIA' ||
        solicitacao.origemFluxo !== 'CATEGORIA'
      ) {
        camposFluxoAtualizado = recalculado;
      }
    }

    const agora = new Date().toISOString();

    // Edição como rascunho mantém a solicitação em EM_AJUSTE sem transicionar para PENDENTE (#109).
    if (dto.rascunho === true) {
      const rascunhoSalvo: SolicitacaoResponseDto & {
        limiteAlcada?: number | null;
        tetoMaximo?: number | null;
      } = {
        ...solicitacao,
        ...(camposFluxoAtualizado ?? {}),
        centroCustoId: novoCentroCustoId,
        categoria: novaCategoria,
        valor: novoValor,
        justificativa: novaJustificativa,
        fornecedor: novoFornecedor,
        status: 'EM_AJUSTE',
        limiteAlcada: limiteAplicavel,
        updatedAt: agora,
      };

      await this.firestore.setTenantDocument(
        user.tenantId,
        collectionUsed,
        solicitacao.id,
        rascunhoSalvo,
      );
      if (collectionUsed !== REQUESTS_COLLECTION) {
        await this.firestore.setTenantDocument(
          user.tenantId,
          REQUESTS_COLLECTION,
          solicitacao.id,
          rascunhoSalvo,
        );
      }
      return rascunhoSalvo;
    }

    // 1. Validação de teto/limite aplicável no reenvio (EM_AJUSTE -> PENDENTE) (RF01, RF03, US-11, #109)
    if (novoValor > limiteAplicavel) {
      const mensagemBloqueio = `Reenvio bloqueado: valor acima do limite permitido para a alçada (solicitado: R$ ${novoValor.toFixed(2)}, limite: R$ ${limiteAplicavel.toFixed(2)}). A solicitação permanece EM_AJUSTE.`;
      await this.auditoria.recordEvent({
        tenantId: user.tenantId,
        requestId: solicitacao.id,
        tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
        authorId: user.userId,
        authorRole: user.role,
        timestampUtc: agora,
        payload: {
          transicao: 'T05',
          solicitacaoId: solicitacao.id,
          de: solicitacao.status,
          para: 'EM_AJUSTE',
          bloqueado: true,
          motivoBloqueio: 'VALOR_ACIMA_DO_LIMITE',
          motivo: mensagemBloqueio,
          valorOriginal: solicitacao.valor,
          valorTentado: novoValor,
          limiteAplicavel,
        },
      });

      throw new UnprocessableEntityException({
        error: 'VALOR_ACIMA_DO_LIMITE',
        message: mensagemBloqueio,
      });
    }

    // 2. Reavaliação de Anti-Fracionamento (RF05 / RN05 — janela móvel de 30 dias) e Duplicidade (RF06 — 7 dias)
    const outrasSolicitacoes = await this.listarOutrasSolicitacoesAtivasDoTenant(
      user.tenantId,
      solicitacao.id,
    );
    const agoraMs = Date.parse(agora);

    const outrasMesmoCentroECategoria30d =
      dto.valor !== undefined
        ? outrasSolicitacoes.filter((outra) => {
            if (
              outra.solicitanteId !== solicitacao.solicitanteId ||
              outra.centroCustoId !== novoCentroCustoId ||
              outra.categoria !== novaCategoria
            ) {
              return false;
            }
            const criadaMs = Date.parse(outra.createdAt || agora);
            const diffMs = Number.isNaN(criadaMs) ? 0 : Math.abs(agoraMs - criadaMs);
            return diffMs <= JANELA_ANTI_FRACIONAMENTO_MS;
          })
        : [];

    if (outrasMesmoCentroECategoria30d.length > 0) {
      const somaAnterior30d = outrasMesmoCentroECategoria30d.reduce(
        (acc, item) => acc + Number(item.valor || 0),
        0,
      );
      const somaAcumulada30d = Number((somaAnterior30d + novoValor).toFixed(2));

      if (somaAcumulada30d > limiteAplicavel) {
        const mensagemFracionamento = `Reenvio bloqueado por anti-fracionamento (RF05/RN05): valor acima do limite acumulado na janela móvel de 30 dias (acumulado: R$ ${somaAcumulada30d.toFixed(2)}, limite: R$ ${limiteAplicavel.toFixed(2)}). A solicitação permanece EM_AJUSTE.`;
        await this.auditoria.recordEvent({
          tenantId: user.tenantId,
          requestId: solicitacao.id,
          tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
          authorId: user.userId,
          authorRole: user.role,
          timestampUtc: agora,
          payload: {
            transicao: 'T05',
            solicitacaoId: solicitacao.id,
            de: solicitacao.status,
            para: 'EM_AJUSTE',
            bloqueado: true,
            motivoBloqueio: 'ANTI_FRACIONAMENTO_30_DIAS',
            motivo: mensagemFracionamento,
            centroCustoId: novoCentroCustoId,
            categoria: novaCategoria,
            valorTentado: novoValor,
            somaAnterior30Dias: somaAnterior30d,
            somaAcumulada30Dias: somaAcumulada30d,
            limiteAplicavel,
          },
        });

        throw new UnprocessableEntityException({
          error: 'BLOQUEIO_FRACIONAMENTO',
          message: mensagemFracionamento,
        });
      }
    }

    const duplicada7d = outrasSolicitacoes.find((outra) => {
      if (outra.centroCustoId !== novoCentroCustoId || Number(outra.valor) !== novoValor) {
        return false;
      }
      const criadaMs = Date.parse(outra.createdAt || agora);
      const diffMs = Number.isNaN(criadaMs) ? 0 : Math.abs(agoraMs - criadaMs);
      if (diffMs >= JANELA_DUPLICIDADE_MS) {
        return false;
      }
      if (novoFornecedor && novoFornecedor.trim()) {
        return (
          (outra.fornecedor ?? '').trim().toLowerCase() === novoFornecedor.trim().toLowerCase()
        );
      }
      return outra.categoria === novaCategoria && !outra.fornecedor;
    });

    const alertaRisco = duplicada7d
      ? 'Suspeita de duplicidade detectada em intervalo inferior a 7 dias.'
      : null;

    const atualizada: SolicitacaoResponseDto & {
      limiteAlcada?: number | null;
      tetoMaximo?: number | null;
    } = {
      ...solicitacao,
      ...(camposFluxoAtualizado ?? {}),
      centroCustoId: novoCentroCustoId,
      categoria: novaCategoria,
      valor: novoValor,
      justificativa: novaJustificativa,
      fornecedor: novoFornecedor,
      alertaRisco,
      status: 'PENDENTE',
      etapaAtual: 1,
      aprovacoesEtapaAtual: [],
      ...(() => {
        const slaH = camposFluxoAtualizado?.slaHoras ?? solicitacao.slaHoras;
        return typeof slaH === 'number' && slaH > 0
          ? { slaExpiraEm: new Date(Date.parse(agora) + slaH * 3600_000).toISOString() }
          : { slaExpiraEm: null };
      })(),
      aprovadorEsperadoPapel:
        camposFluxoAtualizado?.aprovadorEsperadoPapel ??
        (Array.isArray(solicitacao.etapasFluxo) && solicitacao.etapasFluxo[0]
          ? solicitacao.etapasFluxo[0]
          : 'APROVADOR_N1'),
      aprovadorEsperadoNivel:
        camposFluxoAtualizado?.aprovadorEsperadoNivel ??
        (Array.isArray(solicitacao.etapasFluxo) && solicitacao.etapasFluxo[0]
          ? nivelPorPapelSistema(solicitacao.etapasFluxo[0])
          : 'N1'),
      versao: solicitacao.versao + 1,
      updatedAt: agora,
    };

    await this.firestore.setTenantDocument(
      user.tenantId,
      collectionUsed,
      solicitacao.id,
      atualizada,
    );
    if (collectionUsed !== REQUESTS_COLLECTION) {
      await this.firestore.setTenantDocument(
        user.tenantId,
        REQUESTS_COLLECTION,
        solicitacao.id,
        atualizada,
      );
    }

    await this.auditoria.recordEvent({
      tenantId: user.tenantId,
      requestId: solicitacao.id,
      tipoEvento: 'REENVIO_SOLICITACAO',
      authorId: user.userId,
      authorRole: user.role,
      timestampUtc: agora,
      payload: {
        transicao: 'T05',
        de: solicitacao.status,
        para: 'PENDENTE',
        versao: atualizada.versao,
        valor: atualizada.valor,
        limiteAplicavel,
        categoria: atualizada.categoria,
        centroCustoId: atualizada.centroCustoId,
        justificativa: atualizada.justificativa,
        alertaRisco,
        etapaAtual: 1,
        fluxoReiniciado: true,
      },
    });

    if (duplicada7d) {
      await this.auditoria.recordEvent({
        tenantId: user.tenantId,
        requestId: solicitacao.id,
        tipoEvento: 'ALERTA_DUPLICIDADE',
        authorId: user.userId,
        authorRole: user.role,
        timestampUtc: agora,
        payload: {
          solicitacaoId: solicitacao.id,
          solicitacaoDuplicadaId: duplicada7d.id,
          centroCustoId: novoCentroCustoId,
          categoria: novaCategoria,
          valor: novoValor,
          fornecedor: novoFornecedor ?? null,
          motivo: alertaRisco,
        },
      });
    }

    return atualizada;
  }

  /** GET /api/solicitacoes/{id}/trilha — elos ordenados por sequência (US-07). */
  async obterTrilha(user: AuthenticatedUser, solicitacaoId: string): Promise<EloAuditoriaDto[]> {
    await this.assertPodeLerTrilha(user, solicitacaoId);
    return this.auditoria.getAuditTrail(user.tenantId, solicitacaoId);
  }

  /** POST /api/solicitacoes/{id}/trilha/verificar — recálculo da cadeia (US-08). */
  async verificarTrilha(
    user: AuthenticatedUser,
    solicitacaoId: string,
  ): Promise<VerificacaoTrilhaResultado> {
    await this.assertPodeLerTrilha(user, solicitacaoId);
    return this.auditoria.verificarCadeia(user.tenantId, solicitacaoId);
  }

  /** GET /api/solicitacoes/{id}/trilha/exportar?formato=json|csv (RF09 / US-13). */
  async exportarTrilha(
    user: AuthenticatedUser,
    solicitacaoId: string,
    formatoRaw = 'json',
  ): Promise<
    | {
        formato: 'json';
        conteudo: {
          solicitacaoId: string;
          tenantId: string;
          extractedAtUtc: string;
          totalElos: number;
          elos: EloAuditoriaDto[];
        };
      }
    | {
        formato: 'csv';
        conteudo: string;
      }
  > {
    const formato = (formatoRaw || 'json').trim().toLowerCase();
    if (formato !== 'json' && formato !== 'csv') {
      throw new BadRequestException('Formato de exportação inválido. Utilize "json" ou "csv".');
    }

    await this.maquinaEstados.buscarNoTenant(user.tenantId, solicitacaoId);
    const elos = await this.auditoria.getAuditTrail(user.tenantId, solicitacaoId);
    const extractedAtUtc = new Date().toISOString();

    if (formato === 'json') {
      return {
        formato: 'json',
        conteudo: {
          solicitacaoId,
          tenantId: user.tenantId,
          extractedAtUtc,
          totalElos: elos.length,
          elos,
        },
      };
    }

    const escaparCsv = (valor: unknown): string => {
      const texto = typeof valor === 'string' ? valor : JSON.stringify(valor ?? '');
      return `"${texto.replace(/"/g, '""')}"`;
    };

    const cabecalho = 'sequencia,hashAtual,hashAnterior,tipoEvento,authorId,timestampUtc,payload,extractedAtUtc';
    const linhas = elos.map((elo) =>
      [
        elo.sequencia,
        escaparCsv(elo.hashAtual),
        escaparCsv(elo.hashAnterior),
        escaparCsv(elo.tipoEvento),
        escaparCsv(elo.authorId),
        escaparCsv(elo.timestampUtc),
        escaparCsv(elo.payload ?? {}),
        escaparCsv(extractedAtUtc),
      ].join(','),
    );

    return {
      formato: 'csv',
      conteudo: [cabecalho, ...linhas].join('\n'),
    };
  }

  private async decidirComMotivo(
    user: AuthenticatedUser,
    solicitacaoId: string,
    acao: 'REJEITAR' | 'SOLICITAR_AJUSTE',
    versao: unknown,
    motivo: string,
  ): Promise<SolicitacaoResponseDto> {
    return this.maquinaEstados.executar({
      user,
      solicitacaoId,
      acao,
      versaoInformada: versao,
      validar: async (solicitacao) => {
        await this.assertSegregationOfDuties(user, solicitacao);
        await this.assertApproverWithinCeiling(user, solicitacao);
        await this.assertApproverDepartment(user, solicitacao);
      },
      alteracoes: () => ({
        aprovadorId: user.userId,
        decididoPorId: user.userId,
        motivoDecisao: motivo,
      }),
      payload: (solicitacao) => ({
        solicitacaoId: solicitacao.id,
        aprovadorId: user.userId,
        motivo,
      }),
    });
  }

  /**
   * Leitura da trilha: aprovadores, auditor e admin leem qualquer solicitação do tenant;
   * o solicitante lê apenas as próprias (ADR-007, matriz de permissões).
   */
  private async assertPodeLerTrilha(user: AuthenticatedUser, solicitacaoId: string): Promise<void> {
    const { solicitacao } = await this.maquinaEstados.buscarNoTenant(user.tenantId, solicitacaoId);
    if (LEITORES_TRILHA.has(user.role)) return;
    if (user.role === 'SOLICITANTE' && solicitacao.solicitanteId === user.userId) return;
    throw new ForbiddenException('RBAC: sem permissão para consultar a trilha desta solicitação.');
  }

  /**
   * Valida motivo de rejeição ou solicitação de ajuste (CA-03.2 / N07):
   * - Exige no mínimo 10 caracteres úteis (ex.: "Sem verba" tem 9 chars -> 400 Bad Request;
   *   "Fora do orçamento" tem 17 chars -> aceito).
   */
  private validateDecisionReason(rawMotivo: unknown, actionLabel: string): string {
    if (typeof rawMotivo !== 'string') {
      throw new BadRequestException(
        `CA-03.2: O motivo de ${actionLabel} é obrigatório e deve ter no mínimo 10 caracteres.`,
      );
    }

    const trimmed = rawMotivo.trim();
    if (trimmed.length < 10) {
      throw new BadRequestException(
        `CA-03.2: O motivo de ${actionLabel} deve possuir no mínimo 10 caracteres (informado: ${trimmed.length}).`,
      );
    }

    return trimmed;
  }

  /**
   * Valida Segregação de Funções - SoD (RN03 / US-04 / N01):
   * O solicitante jamais pode decidir sobre o próprio pedido.
   */
  private async assertSegregationOfDuties(
    user: AuthenticatedUser,
    solicitacao: SolicitacaoResponseDto,
  ): Promise<void> {
    if (solicitacao.solicitanteId && solicitacao.solicitanteId === user.userId) {
      await this.auditoria.recordEvent({
        tenantId: user.tenantId,
        requestId: solicitacao.id,
        tipoEvento: 'BLOQUEIO_SOD',
        authorId: user.userId,
        authorRole: user.role,
        payload: {
          solicitacaoId: solicitacao.id,
          tentativaAprovadorId: user.userId,
          motivoBloqueio: 'SOD_AUTOAPROVACAO',
        },
      });

      throw new ForbiddenException(
        'SoD: O solicitante está estritamente proibido de aprovar ou decidir a própria solicitação.',
      );
    }
  }

  /**
   * Confere se o aprovador possui papel habilitado e se o valor da solicitação está dentro
   * do teto configurado para o seu cargo/nível no tenant (CA-03.1 / CA-01.2 / N02).
   */
  private async assertApproverWithinCeiling(
    user: AuthenticatedUser,
    solicitacao: SolicitacaoResponseDto,
  ): Promise<{ level: ApprovalLevel; maxAmount: number | null }> {
    if (!APPROVER_ROLES.has(user.role)) {
      throw new ForbiddenException(
        `RBAC (CA-09.1): O papel ${user.role} não possui competência para decidir solicitações financeiras.`,
      );
    }

    const level: ApprovalLevel =
      user.level ??
      (user.role === 'APROVADOR_N1'
        ? 'N1'
        : user.role === 'DIRETOR_CFO' || user.role === 'SUPER_USER'
          ? 'N3'
          : 'N2');

    // 1. Verifica se há teto explícito no token do aprovador ou nas faixas salvas no Firestore do tenant
    let maxAmount: number | null | undefined = user.maxApprovalLimit;
    let unlimited = level === 'N3' && maxAmount === undefined;

    if (maxAmount === undefined) {
      const configuredTiers = await this.firestore.listTenantCollection<ApprovalTier>(
        user.tenantId,
        APPROVAL_TIERS_COLLECTION,
      );

      const matchingTier =
        configuredTiers.find(
          (t) => t.level === level && t.costCenterId === solicitacao.centroCustoId,
        ) ?? configuredTiers.find((t) => t.level === level && !t.costCenterId);

      if (matchingTier) {
        maxAmount = matchingTier.maxAmount;
        unlimited = matchingTier.unlimited || matchingTier.maxAmount === null;
      } else {
        maxAmount = DEFAULT_CEILING_BY_LEVEL[level];
        unlimited = maxAmount === null;
      }
    }

    // Anti-Fracionamento (RF05 / CA-06.1 a CA-06.4): pedido sinalizado com splitSuspected
    // bloqueia aprovação por níveis inferiores (N1/N2) e exige deliberação do nível superior (N3).
    const ehNivelSuperior =
      user.role === 'DIRETOR_CFO' || user.role === 'SUPER_USER' || level === 'N3';
    if (solicitacao.splitSuspected && !ehNivelSuperior) {
      throw new ForbiddenException(
        `RF05 / CA-06.2: Suspeita de fracionamento na janela de 30 dias (acumulado R$ ${(solicitacao.somaJanela30Dias ?? solicitacao.valor).toFixed(2)}). Aprovação bloqueada para ${level}; escalonada ao nível superior (DIRETOR_CFO).`,
      );
    }

    const isTriagemInicialN1 =
      (solicitacao.etapaAtual ?? 1) === 1 &&
      (solicitacao.totalEtapas ?? 1) > 1 &&
      user.role === 'APROVADOR_N1' &&
      solicitacao.aprovadorEsperadoPapel === 'APROVADOR_N1';

    const isEtapaIntermediariaAutorizada =
      (solicitacao.etapaAtual ?? 1) < (solicitacao.totalEtapas ?? 1) &&
      solicitacao.aprovadorEsperadoPapel === user.role;

    const isAprovadorDoFluxoCustomizado =
      solicitacao.origemFluxo === 'CATEGORIA' &&
      solicitacao.aprovadorEsperadoPapel === user.role;

    if (isAprovadorDoFluxoCustomizado) {
      const tetoFluxo = (solicitacao as SolicitacaoResponseDto & { tetoMaximo?: number | null })
        .tetoMaximo;
      if (
        !isEtapaIntermediariaAutorizada &&
        typeof tetoFluxo === 'number' &&
        tetoFluxo > 0 &&
        solicitacao.valor > tetoFluxo
      ) {
        throw new ForbiddenException(
          `CA-01.2 / CA-03.1: O valor da solicitação (R$ ${solicitacao.valor.toFixed(2)}) ultrapassa o teto configurado no fluxo (R$ ${tetoFluxo.toFixed(2)}).`,
        );
      }
      return { level, maxAmount: tetoFluxo ?? maxAmount ?? null };
    }

    if (
      !isTriagemInicialN1 &&
      !unlimited &&
      maxAmount !== null &&
      solicitacao.valor > maxAmount
    ) {
      throw new ForbiddenException(
        `CA-01.2 / CA-03.1: O valor da solicitação (R$ ${solicitacao.valor.toFixed(2)}) ultrapassa o teto de alçada do aprovador (${level}: R$ ${maxAmount.toFixed(2)}). O pedido permanece PENDENTE para o nível superior.`,
      );
    }

    return { level, maxAmount: maxAmount ?? null };
  }

  /**
   * Confere se o usuário autenticado corresponde ao aprovador esperado para a etapa corrente da esteira.
   */
  private assertCurrentStageApprover(
    user: AuthenticatedUser,
    solicitacao: SolicitacaoResponseDto,
  ): void {
    if (user.role === 'ADMIN' || user.role === 'SUPER_USER' || user.role === 'DIRETOR_CFO') {
      return;
    }
    if (solicitacao.aprovadorEsperadoPapel && user.role !== solicitacao.aprovadorEsperadoPapel) {
      throw new ForbiddenException(
        `Apenas o aprovador da etapa corrente (${solicitacao.aprovadorEsperadoPapel}) possui competência para deliberar nesta fase da esteira.`,
      );
    }
  }

  /**
   * Valida o Isolamento de Departamento / Centro de Custo (Cenário 2):
   * Aprovadores setoriais (N1 e N2) só podem deliberar sobre solicitações do seu próprio departamento/centro de custo.
   * Papéis corporativos com alçada global (DIRETOR_CFO, ADMIN, SUPER_USER) têm competência transversal.
   */
  private async assertApproverDepartment(
    user: AuthenticatedUser,
    solicitacao: SolicitacaoResponseDto,
  ): Promise<void> {
    // 1. Papéis com escopo global deliberam sobre todos os departamentos
    if (user.role === 'DIRETOR_CFO' || user.role === 'ADMIN' || user.role === 'SUPER_USER') {
      return;
    }

    // 2. Se o aprovador setorial possui centro de custo ou departamento associado
    if (user.costCenterId || user.departmentId) {
      const ccAprovador = (user.costCenterId || '').trim().toLowerCase();
      const depAprovador = (user.departmentId || '').trim().toLowerCase();
      const ccSolicitacao = (solicitacao.centroCustoId || '').trim().toLowerCase();

      const coincide =
        (ccAprovador && ccAprovador === ccSolicitacao) ||
        (depAprovador && depAprovador === ccSolicitacao);

      if (!coincide) {
        throw new ForbiddenException(
          `Isolamento de Departamento (Cenário 2): O aprovador pertence ao centro de custo "${user.costCenterId || user.departmentId}" e está estritamente impedido de deliberar sobre solicitações do centro de custo "${solicitacao.centroCustoId}".`,
        );
      }
    }
  }

  /**
   * Recalcula fluxo, origem, etapas e teto quando o reenvio altera a categoria da solicitação (#119).
   */
  private async resolverFluxoParaNovaCategoria(
    tenantId: string,
    centroCustoId: string,
    categoria: string,
    valor: number,
  ): Promise<{
    fluxoId: string;
    fluxoNome: string;
    origemFluxo: OrigemFluxo;
    totalEtapas: number;
    etapasFluxo: string[] | null;
    aprovadorEsperadoPapel: string;
    aprovadorEsperadoNivel: ApprovalLevel;
    quorumFluxo: 'UNICO' | 'DUPLO' | 'UNANIME' | null;
    slaHoras: number | null;
    tetoMaximo: number | null;
    limiteAlcada: number | null;
  }> {
    const workflows = await this.firestore.listTenantCollection<Record<string, unknown>>(
      tenantId,
      WORKFLOWS_COLLECTION,
    );
    let departamento: string | undefined;
    if (centroCustoId && typeof this.firestore.getTenantDocument === 'function') {
      const ccDoc = await this.firestore.getTenantDocument<Record<string, unknown>>(
        tenantId,
        'cost_centers',
        centroCustoId,
      );
      const depFromCc = ccDoc?.['department'] ?? ccDoc?.['departamento'];
      if (typeof depFromCc === 'string' && depFromCc.trim()) {
        departamento = depFromCc.trim();
      }
    }

    const centro = centroCustoId.toLowerCase().trim();
    const { fluxo: ativo } = resolverFluxoPorCategoria(
      workflows,
      categoria,
      (w) =>
        ['locationOrCenter', 'department', 'costCenter']
          .map((campo) => String(w[campo] ?? '').toLowerCase())
          .some((v) => Boolean(centro) && v.includes(centro)),
      departamento,
    );

    if (ativo) {
      const nodes = Array.isArray(ativo['nodes']) ? (ativo['nodes'] as NoFluxo[]) : [];
      if (nodes.length > 0) {
        const aplicado = aplicarFluxo(nodes, valor);
        const tetoWf = aplicado.teto ?? this.extrairTetoDeWorkflow(ativo);
        const etapasMapeadas = aplicado.aprovadores.map((p) => mapearPapelRegraParaSistema(p));
        const etapasFluxo = etapasMapeadas.length > 0 ? etapasMapeadas.map((e) => e.papel) : null;
        const primeiro = etapasMapeadas[0];
        const totalEtapas =
          etapasMapeadas.length > 0
            ? etapasMapeadas.length
            : Array.isArray(ativo['steps']) && ativo['steps'].length > 1
              ? ativo['steps'].length
              : valor > 5000
                ? 3
                : valor > 1000
                  ? 2
                  : 1;
        return {
          fluxoId: String(ativo['id'] ?? 'wf-custom'),
          fluxoNome: String(ativo['title'] ?? 'Fluxo Customizado de Alçada'),
          origemFluxo: 'CATEGORIA',
          totalEtapas,
          etapasFluxo,
          aprovadorEsperadoPapel: primeiro?.papel ?? 'APROVADOR_N1',
          aprovadorEsperadoNivel: primeiro?.nivel ?? 'N1',
          quorumFluxo: aplicado.quorum,
          slaHoras: aplicado.slaHoras,
          tetoMaximo: tetoWf,
          limiteAlcada: tetoWf,
        };
      }

      const tetoWf = this.extrairTetoDeWorkflow(ativo);
      const totalEtapas =
        Array.isArray(ativo['steps']) && ativo['steps'].length > 1
          ? ativo['steps'].length
          : valor > 5000
            ? 3
            : valor > 1000
              ? 2
              : 1;
      return {
        fluxoId: String(ativo['id'] ?? 'wf-custom'),
        fluxoNome: String(ativo['title'] ?? 'Fluxo Customizado de Alçada'),
        origemFluxo: 'CATEGORIA',
        totalEtapas,
        etapasFluxo: null,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        quorumFluxo: null,
        slaHoras: null,
        tetoMaximo: tetoWf,
        limiteAlcada: tetoWf,
      };
    }

    if (valor <= 1000) {
      return {
        fluxoId: 'tier-n1',
        fluxoNome: 'Alçada N1 — Coordenação',
        origemFluxo: 'PADRAO',
        totalEtapas: 1,
        etapasFluxo: null,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        quorumFluxo: null,
        slaHoras: null,
        tetoMaximo: null,
        limiteAlcada: null,
      };
    }

    if (valor <= 5000) {
      return {
        fluxoId: 'tier-n2',
        fluxoNome: 'Alçada N2 — Gerência',
        origemFluxo: 'PADRAO',
        totalEtapas: 2,
        etapasFluxo: null,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        quorumFluxo: null,
        slaHoras: null,
        tetoMaximo: null,
        limiteAlcada: null,
      };
    }

    return {
      fluxoId: 'tier-n3',
      fluxoNome: 'Alçada N3 — Diretoria Executiva / CFO',
      origemFluxo: 'PADRAO',
      totalEtapas: 3,
      etapasFluxo: null,
      aprovadorEsperadoPapel: 'APROVADOR_N1',
      aprovadorEsperadoNivel: 'N1',
      quorumFluxo: null,
      slaHoras: null,
      tetoMaximo: null,
      limiteAlcada: null,
    };
  }

  /**
   * Resolve o limite máximo aplicável à solicitação em ajuste (RF01, RF03, US-11, #109).
   */
  private async resolverLimiteAplicavel(
    tenantId: string,
    solicitacao: SolicitacaoResponseDto & {
      limiteAlcada?: number | null;
      tetoMaximo?: number | null;
    },
    centroCustoId: string,
    categoria: string,
  ): Promise<number> {
    // Limites gravados pertencem ao fluxo da categoria original (#119).
    const mesmaCategoria = categoria === solicitacao.categoria;
    if (mesmaCategoria && typeof solicitacao.limiteAlcada === 'number' && solicitacao.limiteAlcada > 0) {
      return solicitacao.limiteAlcada;
    }
    if (mesmaCategoria && typeof solicitacao.tetoMaximo === 'number' && solicitacao.tetoMaximo > 0) {
      return solicitacao.tetoMaximo;
    }

    // 1. Verifica fluxos customizados ativos do tenant (coleção 'workflows')
    const workflows = await this.firestore.listTenantCollection<Record<string, unknown>>(
      tenantId,
      WORKFLOWS_COLLECTION,
    );
    if (workflows.length > 0) {
      // Se o reenvio trocou a categoria, o fluxo antigo deixa de valer (#119).
      const wfPorId = solicitacao.fluxoId && mesmaCategoria
        ? workflows.find((w) => w['id'] === solicitacao.fluxoId)
        : undefined;
      let departamento: string | undefined;
      if (centroCustoId && typeof this.firestore.getTenantDocument === 'function') {
        const ccDoc = await this.firestore.getTenantDocument<Record<string, unknown>>(
          tenantId,
          'cost_centers',
          centroCustoId,
        );
        const depFromCc = ccDoc?.['department'] ?? ccDoc?.['departamento'];
        if (typeof depFromCc === 'string' && depFromCc.trim()) {
          departamento = depFromCc.trim();
        }
      }

      const centro = centroCustoId.toLowerCase().trim();
      const wfCompativel =
        wfPorId ??
        resolverFluxoPorCategoria(
          workflows,
          categoria,
          (w) =>
            ['locationOrCenter', 'department', 'costCenter']
              .map((campo) => String(w[campo] ?? '').toLowerCase())
              .some((valor) => Boolean(centro) && valor.includes(centro)),
          departamento,
        ).fluxo;

      if (wfCompativel) {
        const tetoWf = this.extrairTetoDeWorkflow(wfCompativel);
        if (tetoWf !== null) {
          return tetoWf;
        }
      }
    }

    // 2. Verifica faixas de alçada específicas do centro de custo (coleção 'approval_tiers')
    const tiers = await this.firestore.listTenantCollection<ApprovalTier>(
      tenantId,
      APPROVAL_TIERS_COLLECTION,
    );
    const tiersDoCentro = tiers.filter((t) => t.costCenterId === centroCustoId);
    if (tiersDoCentro.length > 0) {
      const ordenadas = [...tiersDoCentro].sort((a, b) => {
        const ordem: Record<ApprovalLevel, number> = { N1: 1, N2: 2, N3: 3 };
        return (ordem[a.level] ?? 99) - (ordem[b.level] ?? 99);
      });
      const tierCompativel = ordenadas.find(
        (t) => !t.unlimited && typeof t.maxAmount === 'number' && solicitacao.valor <= t.maxAmount,
      );
      if (tierCompativel && typeof tierCompativel.maxAmount === 'number') {
        return tierCompativel.maxAmount;
      }
    }

    // 3. Faixas padrão de alçada (N1 <= 1.000, N2 <= 5.000) ou limite original da solicitação submetida
    if (solicitacao.valor <= 1000) {
      return 1000;
    }
    if (solicitacao.valor <= 5000) {
      return 5000;
    }
    return solicitacao.valor;
  }

  private extrairTetoDeWorkflow(wf: Record<string, unknown>): number | null {
    if (Array.isArray(wf['nodes']) && wf['nodes'].length > 0) {
      const nodes = wf['nodes'] as NoFluxo[];
      const temCondicao = nodes.some((n) => n?.type === 'CONDITION_VALUE');
      if (temCondicao) {
        return aplicarFluxo(nodes, 0).teto;
      }
    }
    if (
      typeof wf['ceilingAmount'] === 'number' &&
      Number.isFinite(wf['ceilingAmount']) &&
      wf['ceilingAmount'] > 0
    ) {
      return wf['ceilingAmount'];
    }
    return null;
  }

  private async listarOutrasSolicitacoesAtivasDoTenant(
    tenantId: string,
    solicitacaoAtualId: string,
  ): Promise<SolicitacaoResponseDto[]> {
    const [canonicas, alias] = await Promise.all([
      this.firestore.listTenantCollection<Record<string, unknown>>(tenantId, REQUESTS_COLLECTION),
      this.firestore.listTenantCollection<Record<string, unknown>>(
        tenantId,
        SOLICITACOES_COLLECTION_ALIAS,
      ),
    ]);

    const porId = new Map<string, SolicitacaoResponseDto>();
    for (const raw of [...alias, ...canonicas]) {
      const id = String(raw['id'] ?? '');
      if (!id || id === solicitacaoAtualId) continue;
      if (raw['tenantId'] && raw['tenantId'] !== tenantId) continue;
      const norm = normalizarSolicitacao(raw, id, tenantId);
      if (norm.status === 'PENDENTE' || norm.status === 'APROVADA') {
        porId.set(id, norm);
      }
    }
    return Array.from(porId.values());
  }
}
