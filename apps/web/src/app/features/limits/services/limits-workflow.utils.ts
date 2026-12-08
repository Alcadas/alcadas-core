import {
  descreverOrigemFluxo,
  FaixaRegraAlcada,
  OrigemFluxo,
  resolverFluxoPorCategoria,
  ModeloRegraAlcada,
  QuorumRegra,
  rotuloPapelAprovador,
  construirNosDeFaixas,
  aplicarFluxo,
  formatarMoedaBRL,
} from '@alcadas-core/models';
import { LimitRuleItem, LimitStep, WorkflowNode } from '../limits.models';

export interface BuildWorkflowNodesOptions {
  ruleTitle?: string;
  costCenter?: string;
  category?: string;
  quorum?: QuorumRegra | string;
  slaHours?: number;
  initialIsNew?: boolean;
  faixas?: readonly FaixaRegraAlcada[];
}

/** Formata número em moeda brasileira BRL sem decimal quando inteiro ou com 2 decimais. */
export function formatCurrencyBRL(value: number): string {
  return formatarMoedaBRL(value);
}

/**
 * Constrói determinística e visualmente o pipeline sequencial de nós do fluxo
 * a partir das faixas de alçada, delegando para a lib compartilhada (`@alcadas-core/models`).
 */
export function buildWorkflowNodesFromFaixas(
  faixas: readonly FaixaRegraAlcada[] | undefined,
  options?: BuildWorkflowNodesOptions,
): WorkflowNode[] {
  return construirNosDeFaixas(faixas, {
    ruleTitle: options?.ruleTitle,
    costCenter: options?.costCenter,
    category: options?.category,
    quorum: options?.quorum,
    slaHours: options?.slaHours,
    initialIsNew: options?.initialIsNew,
    faixas: options?.faixas,
  });
}

/** Constrói os nós da esteira diretamente a partir de um ModeloRegraAlcada. */
export function buildWorkflowNodesFromModelo(
  modelo: ModeloRegraAlcada,
  options?: Partial<BuildWorkflowNodesOptions>,
): WorkflowNode[] {
  return buildWorkflowNodesFromFaixas(options?.faixas ?? modelo.faixas, {
    ruleTitle: options?.ruleTitle || modelo.nome,
    costCenter: options?.costCenter || modelo.centroCustoSugerido,
    category: options?.category || modelo.categoria,
    quorum: options?.quorum || modelo.quorum,
    slaHours: options?.slaHours || modelo.slaHoras,
    initialIsNew: options?.initialIsNew,
  });
}

/** Calcula o maior teto finito entre os nós de condição da esteira. */
export function calculateCeilingFromNodes(nodes: readonly WorkflowNode[]): number {
  const maximos = nodes
    .filter((n) => n.type === 'CONDITION_VALUE' && typeof n.config.valueMax === 'number' && Number.isFinite(n.config.valueMax))
    .map((n) => n.config.valueMax as number);
  return maximos.length > 0 ? Math.max(...maximos) : 0;
}

/** Extrai os passos do stepper resumido (exibido nos cards da listagem) a partir dos nós do pipeline. */
export function extractStepsFromNodes(nodes: readonly WorkflowNode[]): LimitStep[] {
  const approverNodes = nodes.filter((n) => n.type === 'APPROVER');
  const roleNames = approverNodes.map((a) => a.title.replace('Aprovação: ', '')).join(' / ');

  return [
    { name: 'Solicitação', status: 'completed', icon: 'description' },
    { name: 'Triagem SoD', status: 'completed', icon: 'security' },
    { name: roleNames ? `Alçada ${roleNames}` : 'Alçadas Hierárquicas', status: 'pending', icon: 'person_check' },
    { name: 'Homologação e trilha de auditoria protegida', status: 'pending', icon: 'verified' },
  ];
}

/** Cria um objeto LimitRuleItem completo a partir de um modelo pré-definido e opções. */
export function mapModeloToLimitRule(
  modelo: ModeloRegraAlcada,
  overrides?: {
    id?: string;
    nome?: string;
    centroCusto?: string;
    quorum?: QuorumRegra;
    slaHoras?: number;
    faixas?: FaixaRegraAlcada[];
    department?: string;
    company?: string;
    category?: string;
    status?: LimitRuleItem['status'];
  },
): LimitRuleItem {
  const newId = overrides?.id || `ALC-${Math.floor(1000 + Math.random() * 9000)}`;
  const title = overrides?.nome || modelo.nome;
  const costCenter = overrides?.centroCusto || modelo.centroCustoSugerido;
  const quorum = overrides?.quorum || modelo.quorum;
  const slaHours = overrides?.slaHoras ?? modelo.slaHoras;
  const faixas = overrides?.faixas ? overrides.faixas.map((f) => ({ ...f })) : modelo.faixas.map((f) => ({ ...f }));
  const category = overrides?.category || modelo.categoria;
  const department =
    overrides?.department ||
    (costCenter.includes('·') ? costCenter.split('·')[1].trim() : costCenter) ||
    'Operações';

  const nodes = buildWorkflowNodesFromFaixas(faixas, {
    ruleTitle: title,
    costCenter,
    category,
    quorum,
    slaHours,
  });

  const ceiling = calculateCeilingFromNodes(nodes);
  const status = overrides?.status || 'ACTIVE';

  return {
    id: newId,
    title,
    department,
    assignedTo: `Gestores de ${department}`,
    employmentType: 'Despesas Corporativas',
    locationOrCenter: costCenter,
    channelOrOrigin: 'Portal Web',
    status,
    statusLabel: status === 'ACTIVE' ? 'Ativo' : status === 'COMPLETED' ? 'Homologado' : 'Rascunho',
    ceilingAmount: ceiling,
    quorumLabel: quorum,
    slaHours,
    sodEnforced: true,
    createdAt: 'Hoje',
    accentColor: '#644EF3',
    steps: extractStepsFromNodes(nodes),
    currentStepLabel: 'Esteira Configurada',
    modeloId: modelo.id,
    faixas,
    nodes,
    company: overrides?.company || 'Matriz Corporativa SP',
    category,
  };
}

export interface SolicitacaoAvaliacaoInput {
  valor: number;
  categoria?: string;
  centroCustoId?: string;
  departamento?: string;
  fluxoId?: string;
  titulo?: string;
  descricao?: string;
}

export interface ResultadoAvaliacaoFluxo {
  aprovado: boolean;
  fluxoId: string;
  fluxoNome: string;
  /** Como o fluxo foi escolhido (#119). */
  origemFluxo: OrigemFluxo;
  origemLabel: string;
  status: 'PENDENTE' | 'EM_AJUSTE';
  statusLabel: string;
  statusIcon: string;
  alertaRisco: string | null;
  tetoMaximo?: number;
  regraViolada?: string;
  /** Total de passos da regra que atendeu o pedido; é o que a API usa para contar as etapas (#179). */
  etapasDaRegra?: number;
  /** Aprovadores reais resolvidos pelos nós do fluxo para o valor informado. */
  aprovadoresNomes?: string[];
  quorum?: 'UNICO' | 'DUPLO' | 'UNANIME';
  slaHoras?: number | null;
  etapaAtualNumero: number;
  etapaAtualNome: string;
  etapas: {
    numero: number;
    nome: string;
    papel: string;
    responsavelNome?: string;
    status: 'CONCLUIDA' | 'EM_ANALISE' | 'PENDENTE' | 'REJEITADA' | 'AJUSTE';
    dataHora?: string;
    comentario?: string;
  }[];
}

/**
 * Motor de Governança de Alçadas (#89 / Requisito de Negócio):
 * Avalia automaticamente uma solicitação frente às regras e fluxos de alçada ativos.
 *
 * Se a solicitação violar uma regra de teto (ex: nó CONDITION_VALUE ou ceilingAmount):
 * - A solicitação é reprovada na etapa de governança automática.
 * - Recebe status 'EM_AJUSTE', com indicação clara do teto e regra violada.
 * - NÃO é liberada para a caixa de entrada de aprovações do gerente.
 *
 * Se a solicitação estiver em conformidade:
 * - A etapa de governança é aprovada automaticamente.
 * - Recebe status 'PENDENTE' e é liberada para análise e deliberação humana do gestor.
 */
export function avaliarSolicitacaoNoFluxo(
  input: SolicitacaoAvaliacaoInput,
  regrasDisponiveis: readonly LimitRuleItem[],
): ResultadoAvaliacaoFluxo {
  const agoraFormatado = new Date().toLocaleString('pt-BR');
  const valor = Number(input.valor) || 0;

  // 1. Localiza o fluxo ativo compatível
  const regrasAtivas = regrasDisponiveis.filter((r) => r.status === 'ACTIVE');
  const pool = regrasAtivas.length > 0 ? regrasAtivas : regrasDisponiveis;

  // A categoria decide o fluxo, com a mesma regra da API (#119). Um fluxoId explícito
  // só vale para reavaliar uma solicitação que já está nesse fluxo.
  let fluxo = input.fluxoId ? pool.find((r) => r.id === input.fluxoId) : undefined;
  let origemFluxo: OrigemFluxo = fluxo ? 'CATEGORIA' : 'PADRAO';

  if (!fluxo) {
    const ccNorm = (input.centroCustoId || '').toLowerCase();
    const deptNorm = (input.departamento || '').toLowerCase();
    const resolucao = resolverFluxoPorCategoria(
      regrasDisponiveis,
      input.categoria,
      (r) => {
        const matchCenter =
          Boolean(ccNorm) &&
          (r.locationOrCenter?.toLowerCase().includes(ccNorm) ||
            r.nodes?.some(
              (n) =>
                n.type === 'TRIGGER' &&
                typeof n.config?.costCenter === 'string' &&
                n.config.costCenter.toLowerCase().includes(ccNorm),
            ));
        const matchDept = Boolean(deptNorm) && r.department?.toLowerCase().includes(deptNorm);
        return Boolean(matchCenter || matchDept);
      },
      input.departamento,
    );
    fluxo = resolucao.fluxo ?? undefined;
    origemFluxo = resolucao.origem;
  }

  const fluxoId = fluxo?.id || 'wf-padrao';
  const fluxoNome = fluxo?.title || 'Esteira padrão de alçadas';
  const origemLabel = descreverOrigemFluxo(origemFluxo, input.categoria);

  // 2. Interpreta os nós do fluxo com a mesma regra da API (`aplicarFluxo`)
  const aplicado = fluxo?.nodes?.length ? aplicarFluxo(fluxo.nodes, valor) : null;
  let tetoMaximo: number | undefined = aplicado?.teto ?? undefined;
  let regraNome = aplicado?.regraViolada || 'Teto de Governança Orçamentária';

  if (tetoMaximo === undefined && typeof fluxo?.ceilingAmount === 'number' && fluxo.ceilingAmount > 0) {
    tetoMaximo = fluxo.ceilingAmount;
  }

  if (fluxo?.nodes?.length && !aplicado?.regraViolada) {
    const cond = fluxo.nodes.find((n) => n.type === 'CONDITION_VALUE' && n.title);
    if (cond?.title) {
      regraNome = cond.title;
    }
  }

  // Identifica o(s) aprovador(es) conforme a faixa do valor
  const aprovadoresNomes =
    aplicado && aplicado.aprovadores.length > 0
      ? aplicado.aprovadores.map((p) => rotuloPapelAprovador(p))
      : undefined;
  const papelAprovador = aprovadoresNomes
    ? aprovadoresNomes.join(' → ')
    : (() => {
        const approverNode = fluxo?.nodes?.find((n) => n.type === 'APPROVER');
        return approverNode
          ? approverNode.title.replace('Aprovação: ', '').trim()
          : fluxo?.assignedTo || 'Gerente Responsável';
      })();

  // 3. Validação das Regras Automáticas
  const violouTeto = Boolean(aplicado?.violouTeto) || (typeof tetoMaximo === 'number' && valor > tetoMaximo);

  if (violouTeto) {
    const tetoFormatado = formatCurrencyBRL(tetoMaximo!);
    const valorFormatado = formatCurrencyBRL(valor);
    const alertaRisco = `Teto de Alçada Excedido: O valor solicitado de ${valorFormatado} excede o limite máximo permitido de ${tetoFormatado} configurado na regra "${regraNome}" do fluxo "${fluxoNome}". Ajuste o valor ou divida a solicitação para prosseguir.`;

    return {
      aprovado: false,
      fluxoId,
      fluxoNome,
      origemFluxo,
      origemLabel,
      status: 'EM_AJUSTE',
      statusLabel: 'Ajuste solicitado',
      statusIcon: 'edit_note',
      alertaRisco,
      tetoMaximo,
      regraViolada: regraNome,
      etapasDaRegra: fluxo?.steps?.length,
      aprovadoresNomes,
      quorum: aplicado?.quorum,
      slaHoras: aplicado?.slaHoras ?? null,
      etapaAtualNumero: 2,
      etapaAtualNome: 'Aguardando ajuste do solicitante',
      etapas: [
        {
          numero: 1,
          nome: 'Submissão da Solicitação',
          papel: 'Solicitante',
          status: 'CONCLUIDA',
          dataHora: agoraFormatado,
          comentario: input.descricao ? `Proposta submetida: ${input.descricao}` : undefined,
        },
        {
          numero: 2,
          nome: `Validação Automática: ${regraNome}`,
          papel: 'Motor de Governança',
          status: 'AJUSTE',
          dataHora: agoraFormatado,
          comentario: `Reprovado automaticamente pelo motor de governança: o valor (${valorFormatado}) excede o teto permitido de ${tetoFormatado}.`,
        },
        {
          numero: 3,
          nome: `Deliberação: ${papelAprovador}`,
          papel: papelAprovador,
          status: 'PENDENTE',
          comentario: 'Bloqueado: aguardando regularização pelo solicitante para liberação da esteira.',
        },
      ],
    };
  }

  // Aprovado no motor de regras
  const tetoInfo = tetoMaximo ? ` (limite de ${formatCurrencyBRL(tetoMaximo)})` : '';
  return {
    aprovado: true,
    fluxoId,
    fluxoNome,
    origemFluxo,
    origemLabel,
    status: 'PENDENTE',
    statusLabel: 'Em análise',
    statusIcon: 'hourglass_top',
    alertaRisco: null,
    tetoMaximo,
    etapasDaRegra: fluxo?.steps?.length,
    aprovadoresNomes,
    quorum: aplicado?.quorum,
    slaHoras: aplicado?.slaHoras ?? null,
    etapaAtualNumero: 3,
    etapaAtualNome: 'Aguardando aprovador',
    etapas: [
      {
        numero: 1,
        nome: 'Submissão da Solicitação',
        papel: 'Solicitante',
        status: 'CONCLUIDA',
        dataHora: agoraFormatado,
        comentario: input.descricao ? `Proposta submetida: ${input.descricao}` : undefined,
      },
      {
        numero: 2,
        nome: `Validação Automática: ${regraNome}`,
        papel: 'Motor de Governança',
        status: 'CONCLUIDA',
        dataHora: agoraFormatado,
        comentario: `✓ Aprovado automaticamente pelo motor de governança de alçadas${tetoInfo}.`,
      },
      {
        numero: 3,
        nome: `Deliberação: ${papelAprovador}`,
        papel: papelAprovador,
        status: 'EM_ANALISE',
        comentario: 'Aguardando parecer e assinatura digital do gestor responsável.',
      },
    ],
  };
}
