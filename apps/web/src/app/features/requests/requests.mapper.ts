import {
  ApprovalTier,
  CATEGORIAS_SOLICITACAO,
  descreverOrigemFluxo,
  EloAuditoriaDto,
  SolicitacaoResponseDto,
  TipoEventoTrilha,
} from '@alcadas-core/models';
import { rotuloDoPapel } from '../../core/auth/roles';
import {
  ApprovalStep,
  ApprovalStepStatus,
  CategoryOption,
  CostCenterOption,
  RequestItem,
  RequestPriority,
  RequestStatus,
  WorkflowDestination,
} from './requests.models';

/** Ícone e cor de cada categoria do catálogo compartilhado (só apresentação). */
const VISUAL_DAS_CATEGORIAS: Record<string, { icon: string; color: string }> = {
  SERVICOS_TERCEIROS: { icon: 'handshake', color: '#0284c7' },
  EQUIPAMENTOS: { icon: 'devices', color: '#644ef3' },
  MATERIAL_ESCRITORIO: { icon: 'inventory_2', color: '#16a34a' },
};
const VISUAL_PADRAO = { icon: 'category', color: '#64748b' };

export const CATEGORY_OPTIONS: readonly CategoryOption[] = CATEGORIAS_SOLICITACAO.map((categoria) => ({
  ...categoria,
  ...(VISUAL_DAS_CATEGORIAS[categoria.id] ?? VISUAL_PADRAO),
}));

export const STATUS_VISUAL: Record<RequestStatus, { label: string; icon: string }> = {
  PENDENTE: { label: 'Em análise', icon: 'hourglass_top' },
  EM_AJUSTE: { label: 'Ajuste solicitado', icon: 'edit_note' },
  APROVADA: { label: 'Aprovada', icon: 'check_circle' },
  REJEITADA: { label: 'Rejeitada', icon: 'cancel' },
};

const ETAPA_DA_DECISAO: Record<RequestStatus, { status: ApprovalStepStatus; atual: string }> = {
  PENDENTE: { status: 'EM_ANALISE', atual: 'Aguardando aprovador' },
  EM_AJUSTE: { status: 'AJUSTE', atual: 'Aguardando ajuste do solicitante' },
  APROVADA: { status: 'CONCLUIDA', atual: 'Aprovada' },
  REJEITADA: { status: 'REJEITADA', atual: 'Rejeitada' },
};

const EVENTOS_DA_TRILHA: Record<TipoEventoTrilha, { nome: string; status: ApprovalStepStatus }> = {
  CRIACAO_SOLICITACAO: { nome: 'Solicitação criada', status: 'CONCLUIDA' },
  APROVACAO: { nome: 'Aprovação', status: 'CONCLUIDA' },
  REJEICAO: { nome: 'Rejeição', status: 'REJEITADA' },
  PEDIDO_AJUSTE: { nome: 'Pedido de ajuste', status: 'AJUSTE' },
  REENVIO_SOLICITACAO: { nome: 'Reenvio após ajuste', status: 'CONCLUIDA' },
  DELEGACAO_CRIADA: { nome: 'Delegação criada', status: 'CONCLUIDA' },
  DELEGACAO_EXPIRADA: { nome: 'Delegação expirada', status: 'CONCLUIDA' },
  BLOQUEIO_SOD: { nome: 'Bloqueio por segregação de funções', status: 'REJEITADA' },
  BLOQUEIO_FRACIONAMENTO: { nome: 'Bloqueio por fracionamento', status: 'REJEITADA' },
  ALERTA_DUPLICIDADE: { nome: 'Alerta de duplicidade', status: 'AJUSTE' },
};

const ORDEM_DOS_NIVEIS = ['N1', 'N2', 'N3'];
const TAMANHO_MAXIMO_DO_TITULO = 80;

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export interface ContextoDoMapeamento {
  centrosDeCusto: readonly CostCenterOption[];
  tetos: readonly ApprovalTier[];
  usuarioAtualId?: string;
  usuarioAtualNome?: string;
}

export function inferirPrioridade(valor: number): RequestPriority {
  if (valor >= 10000) return 'CRITICA';
  if (valor >= 3000) return 'ALTA';
  if (valor >= 1000) return 'MEDIA';
  return 'BAIXA';
}

export function paraRequestItem(dto: SolicitacaoResponseDto, contexto: ContextoDoMapeamento): RequestItem {
  const categoria = CATEGORY_OPTIONS.find((c) => c.id === dto.categoria);
  const centroDeCusto = contexto.centrosDeCusto.find((c) => c.id === dto.centroCustoId);
  const visualDoStatus = STATUS_VISUAL[dto.status] ?? STATUS_VISUAL.PENDENTE;

  return {
    id: dto.id,
    codigo: `#${dto.id.toUpperCase()}`,
    titulo: resumir(dto.justificativa) || categoria?.label || dto.categoria,
    descricao: dto.justificativa,
    categoria: dto.categoria,
    categoriaLabel: categoria?.label ?? dto.categoria,
    categoriaIcon: categoria?.icon ?? VISUAL_PADRAO.icon,
    categoriaColor: categoria?.color ?? VISUAL_PADRAO.color,
    centroCustoId: dto.centroCustoId,
    centroCustoNome: centroDeCusto?.nome ?? dto.centroCustoId,
    // O código do centro (CC-CENTRO) não é departamento: sem um nome diferente, fica vazio (#180).
    departamento:
      centroDeCusto?.departamento && centroDeCusto.departamento !== centroDeCusto.nome
        ? centroDeCusto.departamento
        : '',
    valor: dto.valor,
    fornecedor: dto.fornecedor,
    prioridade: inferirPrioridade(dto.valor),
    status: dto.status,
    statusLabel: visualDoStatus.label,
    statusIcon: visualDoStatus.icon,
    versao: dto.versao,
    dataCriacao: dto.createdAt,
    dataAtualizacao: dto.updatedAt,
    solicitante: {
      id: dto.solicitanteId,
      nome:
        (dto as unknown as { solicitanteNome?: string }).solicitanteNome ||
        (dto.solicitanteId === contexto.usuarioAtualId
          ? contexto.usuarioAtualNome || 'Você'
          : dto.solicitanteId),
      cargo: (dto as unknown as { solicitanteCargo?: string }).solicitanteCargo || 'Solicitante',
    },
    // A API ainda não armazena anexos: nada de arquivo inventado na tela (#120).
    anexos: [],
    fluxoId: dto.fluxoId,
    fluxoNome: dto.fluxoNome,
    etapaAtual: dto.etapaAtual,
    totalEtapas: dto.totalEtapas,
    etapasFluxo: dto.etapasFluxo ?? null,
    quorumFluxo: dto.quorumFluxo ?? null,
    aprovacoesEtapaAtual: dto.aprovacoesEtapaAtual ?? null,
    slaHoras: dto.slaHoras ?? null,
    slaExpiraEm: dto.slaExpiraEm ?? null,
    decididoPorId: dto.decididoPorId ?? dto.aprovadorId,
    aprovadorEsperadoPapel: dto.aprovadorEsperadoPapel,
    aprovadorEsperadoNivel: dto.aprovadorEsperadoNivel,
    aprovadoPorNome: resolverNomeAprovador(dto, contexto),
    fluxoDestinado: {
      ...fluxoDaAlcada(dto.valor, dto.status, contexto.tetos, {
        fluxoNome: dto.fluxoNome,
        etapaAtual: dto.etapaAtual,
        totalEtapas: dto.totalEtapas,
        etapasFluxo: dto.etapasFluxo,
        aprovadorEsperadoPapel: dto.aprovadorEsperadoPapel,
        aprovadorEsperadoNivel: dto.aprovadorEsperadoNivel,
      }),
      ...(dto.origemFluxo
        ? { origem: dto.origemFluxo, origemLabel: descreverOrigemFluxo(dto.origemFluxo, dto.categoria) }
        : {}),
    },
    alertaRisco: (dto as unknown as { alertaRisco?: string | null }).alertaRisco ?? null,
    splitSuspected: Boolean((dto as unknown as { splitSuspected?: boolean }).splitSuspected),
    suspiciousDuplicate: Boolean(
      (dto as unknown as { suspiciousDuplicate?: boolean }).suspiciousDuplicate,
    ),
    somaJanela30Dias: (dto as unknown as { somaJanela30Dias?: number }).somaJanela30Dias,
  };
}

/**
 * Nível de alçada que decide o valor (RN01): o primeiro nível cujo teto cobre o valor.
 * Sem tetos configurados no tenant, devolve undefined.
 */
export function nivelQueDecide(valor: number, tetos: readonly ApprovalTier[]): ApprovalTier | undefined {
  return [...tetos]
    .sort((a, b) => ORDEM_DOS_NIVEIS.indexOf(a.level) - ORDEM_DOS_NIVEIS.indexOf(b.level))
    .find((teto) => teto.unlimited || teto.maxAmount === null || valor <= teto.maxAmount);
}

export function fluxoDaAlcada(
  valor: number,
  status: RequestStatus,
  tetos: readonly ApprovalTier[],
  metadata?: {
    fluxoNome?: string | null;
    etapaAtual?: number;
    totalEtapas?: number;
    etapasFluxo?: string[] | null;
    aprovadorEsperadoPapel?: string | null;
    aprovadorEsperadoNivel?: string | null;
  },
): WorkflowDestination {
  const nivel = nivelQueDecide(valor, tetos);
  const decisao = ETAPA_DA_DECISAO[status] ?? ETAPA_DA_DECISAO.PENDENTE;
  const nomeDoNivel = metadata?.fluxoNome
    ? metadata.fluxoNome
    : nivel
      ? `Alçada ${nivel.level} — ${nivel.unlimited || nivel.maxAmount === null ? 'sem limite' : `até ${moeda.format(nivel.maxAmount)}`}`
      : 'Alçada a definir (tetos não configurados)';

  const etapaAtual = metadata?.etapaAtual ?? 1;

  // Se a API gravou `etapasFluxo` reais a partir dos nós do fluxo da categoria, monta o stepper exato
  if (Array.isArray(metadata?.etapasFluxo) && metadata.etapasFluxo.length > 0) {
    const etapas: ApprovalStep[] = [
      { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA' },
      ...metadata.etapasFluxo.map((papelSistema, idx) => {
        const etapaNum = idx + 1;
        const rotulo = rotuloDoPapel(papelSistema);
        const stepStatus: ApprovalStep['status'] =
          status === 'APROVADA' || etapaAtual > etapaNum
            ? 'CONCLUIDA'
            : etapaAtual === etapaNum
              ? decisao.status
              : 'PENDENTE';
        return {
          numero: etapaNum + 1,
          nome: `Aprovação: ${rotulo}`,
          papel: rotulo,
          status: stepStatus,
        };
      }),
    ];
    return {
      nome: nomeDoNivel,
      totalEtapas: etapas.length,
      etapaAtualNumero: status === 'APROVADA' ? etapas.length : Math.min(etapaAtual + 1, etapas.length),
      etapaAtualNome: status === 'APROVADA' ? 'Aprovada' : decisao.atual,
      etapas,
    };
  }

  if (metadata?.totalEtapas && metadata.totalEtapas > 1) {
    const niveis = [
      { nome: 'Triagem N1', papel: 'Coordenador' },
      { nome: 'Alçada N2', papel: 'Gerente' },
      { nome: 'Homologação N3', papel: 'Diretoria / CFO' },
    ];
    const etapas: ApprovalStep[] = [
      { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA' },
      ...Array.from({ length: metadata.totalEtapas }, (_, index): ApprovalStep => {
        const etapa = index + 1;
        return {
          numero: etapa + 1,
          ...(niveis[index] ?? { nome: 'Decisão ' + etapa, papel: 'Aprovador' }),
          status: status === 'APROVADA' || etapaAtual > etapa
            ? 'CONCLUIDA'
            : etapaAtual === etapa ? decisao.status : 'PENDENTE',
        };
      }),
    ];
    return {
      nome: nomeDoNivel,
      totalEtapas: etapas.length,
      etapaAtualNumero: status === 'APROVADA' ? etapas.length : etapaAtual + 1,
      etapaAtualNome: status === 'APROVADA' ? 'Aprovada' : decisao.atual,
      etapas,
    };
  }

  // Padrão de 2 etapas (Submissão + Decisão do Nível). Aprovada ou rejeitada, a solicitação
  // parou na etapa de decisão: "Etapa 1 de 2" num pedido rejeitado contradizia o status (#173).
  return {
    nome: nomeDoNivel,
    totalEtapas: 2,
    etapaAtualNumero: status === 'APROVADA' || status === 'REJEITADA' ? 2 : 1,
    etapaAtualNome: decisao.atual,
    etapas: [
      { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA' },
      {
        numero: 2,
        nome: nivel ? `Decisão ${nivel.level}` : 'Decisão',
        papel: nivel?.roleTitle || (nivel?.approverRole ? rotuloDoPapel(nivel.approverRole) : 'Aprovador'),
        status: decisao.status,
      },
    ],
  };
}

/** Converte os elos da trilha (US-07) em etapas da linha do tempo. */
export function etapasDaTrilha(elos: readonly EloAuditoriaDto[]): ApprovalStep[] {
  return [...elos]
    .sort((a, b) => a.sequencia - b.sequencia)
    .map((elo) => {
      const evento = EVENTOS_DA_TRILHA[elo.tipoEvento] ?? { nome: elo.tipoEvento, status: 'CONCLUIDA' as const };
      return {
        numero: elo.sequencia,
        nome: evento.nome,
        // Quem cria é sempre o solicitante, mesmo quando o elo não traz o papel.
        papel: rotuloDoPapel(
          elo.authorRole ?? (elo.tipoEvento === 'CRIACAO_SOLICITACAO' ? 'SOLICITANTE' : undefined),
        ),
        responsavelNome: elo.authorId,
        status: evento.status,
        dataHora: formatarDataHora(elo.timestampUtc),
        comentario: textoDoPayload(elo.payload, 'motivo') ?? textoDoPayload(elo.payload, 'observacao'),
      };
    });
}

function resumir(texto: string): string {
  const limpo = texto.trim().replace(/\s+/g, ' ');
  return limpo.length > TAMANHO_MAXIMO_DO_TITULO ? `${limpo.slice(0, TAMANHO_MAXIMO_DO_TITULO - 1)}…` : limpo;
}

function formatarDataHora(iso: string): string | undefined {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? undefined : dataHora.format(data);
}

function textoDoPayload(payload: Record<string, unknown>, chave: string): string | undefined {
  const valor = payload[chave];
  return typeof valor === 'string' && valor.trim() ? valor : undefined;
}

function resolverNomeAprovador(
  dto: SolicitacaoResponseDto,
  contexto: ContextoDoMapeamento,
): string | null {
  if (dto.status !== 'APROVADA') return null;
  const raw = dto as unknown as {
    aprovadorNome?: string;
    decididoPorId?: string;
    aprovadorId?: string;
  };
  if (raw.aprovadorNome) return raw.aprovadorNome;
  const id = raw.decididoPorId || raw.aprovadorId;
  if (!id) return null;
  if (id === contexto.usuarioAtualId) return contexto.usuarioAtualNome || 'Você';
  return id;
}

/** Separa os alertas de regras quebradas gravados pela API (`|`) ou inferidos pelas flags. */
export function alertasDeRegra(
  req: Pick<RequestItem, 'alertaRisco' | 'splitSuspected' | 'suspiciousDuplicate'>,
): string[] {
  const lista = (req.alertaRisco ?? '')
    .split('|')
    .map((parte) => parte.trim())
    .filter(Boolean);
  if (lista.length > 0) return lista;
  if (req.splitSuspected) {
    lista.push('Suspeita de fracionamento nos últimos 30 dias acima do teto da alçada.');
  }
  if (req.suspiciousDuplicate) {
    lista.push('Suspeita de duplicidade: pedido idêntico identificado nos últimos 7 dias.');
  }
  return lista;
}
