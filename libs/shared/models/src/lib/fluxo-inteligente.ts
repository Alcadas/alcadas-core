import { CATEGORIAS_SOLICITACAO } from './categorias';
import {
  FaixaRegraAlcada,
  PapelAprovadorRegra,
  QuorumRegra,
  rotuloPapelAprovador,
} from './modelos-regras';
import { ApprovalLevel } from './models';
import {
  DEPARTAMENTO_TODOS,
  ehDepartamentoTodos,
  normalizarCategoriaFluxo,
} from './resolucao-fluxo';

export type TipoNoFluxo =
  | 'TRIGGER'
  | 'CONDITION_VALUE'
  | 'APPROVER'
  | 'RISK_CHECK'
  | 'SLA_TIMER'
  | 'TERMINAL';

export interface ConfigNoFluxo {
  operator?: '<' | '<=' | '>' | '>=' | 'ENTRE';
  valueMin?: number;
  valueMax?: number;
  currency?: string;
  approverRole?: PapelAprovadorRegra;
  quorum?: 'UNICO' | 'DUPLO' | 'UNANIME';
  enforceSod?: boolean;
  slaHours?: number;
  escalateTo?: string;
  riskWindowDays?: number;
  checkDuplicate?: boolean;
  checkSplit?: boolean;
  costCenter?: string;
  category?: string;
  /** Vínculo vivo com a regra reutilizável do catálogo. */
  regraCatalogoId?: string;
}

export interface NoFluxo {
  id: string;
  type: TipoNoFluxo;
  title: string;
  subtitle: string;
  tag: string;
  tagColor: string;
  icon: string;
  isNew?: boolean;
  config: ConfigNoFluxo;
}

export interface RegraCatalogo {
  id?: string;
  type: TipoNoFluxo;
  title: string;
  description: string;
  icon: string;
  badge: string;
  badgeColor: string;
  category?: 'STANDARD' | 'CUSTOM';
  defaultConfig: ConfigNoFluxo;
}

export interface RespostasQuestionario {
  nome: string;
  departamento: string; // nome do departamento ou 'TODOS'
  categoria: string; // id de CATEGORIAS_SOLICITACAO
  temTeto: boolean;
  valorTeto?: number;
  regraTetoId?: string;
  aprovadorAteTeto: PapelAprovadorRegra;
  temFaixaAcima: boolean;
  limiteFaixa?: number;
  aprovadorAcima?: PapelAprovadorRegra;
  duplaAprovacao: boolean;
  parecerTecnico: boolean;
  temSla: boolean;
  slaHoras?: number;
  antiFracionamento: boolean;
  regrasExtrasIds: string[];
}

export interface ErroQuestionario {
  campo: keyof RespostasQuestionario;
  mensagem: string;
}

export interface ConfigRiscoFluxo {
  janelaDias: number;
  verificarFracionamento: boolean;
  verificarDuplicidade: boolean;
}

export interface AplicacaoDoFluxo {
  teto: number | null;
  violouTeto: boolean;
  regraViolada?: string;
  aprovadores: PapelAprovadorRegra[];
  quorum: 'UNICO' | 'DUPLO' | 'UNANIME';
  slaHoras: number | null;
  configRisco?: ConfigRiscoFluxo | null;
}

export interface OpcoesConstrucaoNos {
  ruleTitle?: string;
  costCenter?: string;
  category?: string;
  quorum?: QuorumRegra | 'UNICO' | 'DUPLO' | 'UNANIME' | string;
  slaHours?: number | null;
  includeRiskCheck?: boolean;
  initialIsNew?: boolean;
  faixas?: readonly FaixaRegraAlcada[];
  tituloRegraTeto?: string;
  regraTetoCatalogoId?: string;
}

const PAPEIS_VALIDOS = new Set<PapelAprovadorRegra>([
  'COORDENADOR',
  'GERENTE',
  'DIRETOR',
  'CFO',
  'CONSELHO',
]);

/** Formata número em moeda BRL sem decimais para valores inteiros. */
export function formatarMoedaBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Converte o papel de aprovador de uma regra (`COORDENADOR`, `GERENTE`, `DIRETOR`, `CFO`, `CONSELHO`)
 * para o papel e nível hierárquico usados pela API (`APROVADOR_N1`, `APROVADOR_N2`, `DIRETOR_CFO`).
 */
export function mapearPapelRegraParaSistema(papel: PapelAprovadorRegra): {
  papel: 'APROVADOR_N1' | 'APROVADOR_N2' | 'DIRETOR_CFO';
  nivel: ApprovalLevel;
} {
  switch (papel) {
    case 'COORDENADOR':
      return { papel: 'APROVADOR_N1', nivel: 'N1' };
    case 'GERENTE':
      return { papel: 'APROVADOR_N2', nivel: 'N2' };
    case 'DIRETOR':
    case 'CFO':
    case 'CONSELHO':
    default:
      return { papel: 'DIRETOR_CFO', nivel: 'N3' };
  }
}

/**
 * Converte um papel de sistema (`APROVADOR_N1`, `APROVADOR_N2`, `DIRETOR_CFO`) em nível de alçada.
 */
export function nivelPorPapelSistema(papel: string | null | undefined): ApprovalLevel {
  if (papel === 'APROVADOR_N1') return 'N1';
  if (papel === 'APROVADOR_N2') return 'N2';
  return 'N3';
}

/**
 * Constrói deterministicamente o pipeline de nós a partir de faixas de alçada.
 * Usado pelo questionário e reaproveitado pelo utilitário do frontend.
 */
export function construirNosDeFaixas(
  faixas: readonly FaixaRegraAlcada[] | undefined,
  options?: OpcoesConstrucaoNos,
): NoFluxo[] {
  const safeFaixas = Array.isArray(faixas) && faixas.length > 0 ? faixas : [];
  const costCenter = options?.costCenter?.trim() || 'CC-Geral · Matriz';
  const category = options?.category?.trim() || 'Despesas Corporativas';
  const quorum = options?.quorum || 'Aprovador Único';
  const includeSla = options?.slaHours !== null;
  const slaHours =
    typeof options?.slaHours === 'number' && options.slaHours > 0 ? options.slaHours : 24;
  const includeRiskCheck = options?.includeRiskCheck ?? true;
  const isNew = options?.initialIsNew ?? false;

  const quorumType: 'UNICO' | 'DUPLO' | 'UNANIME' =
    quorum === 'Quórum Duplo' || quorum === 'DUPLO'
      ? 'DUPLO'
      : quorum === 'Quórum Unânime' || quorum === 'UNANIME'
        ? 'UNANIME'
        : 'UNICO';

  const quorumLabel =
    quorumType === 'DUPLO'
      ? 'Quórum Duplo'
      : quorumType === 'UNANIME'
        ? 'Quórum Unânime'
        : '1 Assinatura';

  const categoryLabel =
    CATEGORIAS_SOLICITACAO.find((c) => c.id === normalizarCategoriaFluxo(category))?.label ??
    category;

  const nodes: NoFluxo[] = [];

  // 1. TRIGGER
  nodes.push({
    id: 'node-trigger',
    type: 'TRIGGER',
    title: `Início: ${options?.ruleTitle || 'Solicitação de Alçada'}`,
    subtitle: `Gatilho disparado para ${costCenter}`,
    tag: `Categoria: ${categoryLabel}`,
    tagColor: '#3B82F6',
    icon: 'play_arrow',
    isNew,
    config: {
      costCenter,
      category,
    },
  });

  // 2. RISK_CHECK
  if (includeRiskCheck) {
    nodes.push({
      id: 'node-risk',
      type: 'RISK_CHECK',
      title: 'Triagem de Risco & Segregação (SoD)',
      subtitle:
        'Bloqueio estrito de autorrequisição e verificação anti-fracionamento em janela de 30 dias',
      tag: 'Motor de Risco',
      tagColor: '#EC4899',
      icon: 'security',
      isNew,
      config: {
        riskWindowDays: 30,
        checkDuplicate: true,
        checkSplit: true,
      },
    });
  }

  // 3. FAIXAS -> CONDITION_VALUE + APPROVER
  safeFaixas.forEach((faixa, index) => {
    const idx = index + 1;
    const maxVal =
      typeof faixa.valorMaximo === 'number' && Number.isFinite(faixa.valorMaximo)
        ? faixa.valorMaximo
        : null;
    const hasMax = maxVal !== null;
    const minVal = typeof faixa.valorMinimo === 'number' ? faixa.valorMinimo : 0;
    const papel: PapelAprovadorRegra = (faixa.papelAprovador || 'GERENTE') as PapelAprovadorRegra;
    const papelLabel = rotuloPapelAprovador(papel);
    const techApproval = !!faixa.aprovacaoTecnica;

    const conditionTitle =
      idx === 1 && options?.tituloRegraTeto
        ? `${options.tituloRegraTeto} (${hasMax ? formatarMoedaBRL(maxVal) : 'Livre'})`
        : hasMax
          ? `Teto Faixa ${idx} (${formatarMoedaBRL(maxVal)})`
          : `Alçada Faixa ${idx} (Acima de ${formatarMoedaBRL(minVal)})`;

    const conditionSubtitle = hasMax
      ? `Solicitações entre ${formatarMoedaBRL(minVal)} e ${formatarMoedaBRL(maxVal)}`
      : `Solicitações superiores a ${formatarMoedaBRL(minVal)} sem limite máximo`;

    const conditionTag = hasMax
      ? `Valor <= ${formatarMoedaBRL(maxVal)}`
      : `Valor > ${formatarMoedaBRL(minVal)}`;

    nodes.push({
      id: `node-cond-${idx}`,
      type: 'CONDITION_VALUE',
      title: conditionTitle,
      subtitle: conditionSubtitle,
      tag: conditionTag,
      tagColor: '#644EF3',
      icon: 'calculate',
      isNew,
      config: {
        operator: hasMax ? '<=' : '>',
        valueMin: minVal,
        valueMax: hasMax ? maxVal : undefined,
        currency: 'BRL',
        ...(idx === 1 && options?.regraTetoCatalogoId
          ? { regraCatalogoId: options.regraTetoCatalogoId }
          : {}),
      },
    });

    const approverTitle = techApproval
      ? `Aprovação: ${papelLabel} (+ Parecer Técnico de TI)`
      : `Aprovação: ${papelLabel}`;

    const approverSubtitle = techApproval
      ? `Exige chancela técnica prévia de TI e assinatura do ${papelLabel}`
      : `Deliberação obrigatória por ${papelLabel} com assinatura digital e segregação SoD`;

    const approverTag = techApproval
      ? `${quorumLabel} · ${papelLabel} + TI`
      : `${quorumLabel} · ${papelLabel}`;

    nodes.push({
      id: `node-app-${idx}`,
      type: 'APPROVER',
      title: approverTitle,
      subtitle: approverSubtitle,
      tag: approverTag,
      tagColor: '#10B981',
      icon: techApproval ? 'verified_user' : quorumType === 'DUPLO' ? 'group' : 'person_check',
      isNew,
      config: {
        approverRole: papel,
        quorum: quorumType,
        enforceSod: true,
      },
    });
  });

  // 4. SLA_TIMER
  if (includeSla) {
    nodes.push({
      id: 'node-sla',
      type: 'SLA_TIMER',
      title: `SLA de Decisão: ${slaHours} Horas`,
      subtitle: 'Caso expire o prazo limite, escalona automaticamente para o superior imediato',
      tag: `Tempo Máx: ${slaHours}h`,
      tagColor: '#F59E0B',
      icon: 'schedule',
      isNew,
      config: {
        slaHours,
        escalateTo: 'SUPERIOR_DIRETO',
      },
    });
  }

  // 5. TERMINAL
  nodes.push({
    id: 'node-terminal',
    type: 'TERMINAL',
    title: 'Homologação & Trilha SHA-256',
    subtitle: 'Gravação determinística do elo criptográfico e liberação da despesa',
    tag: 'Concluído',
    tagColor: '#059669',
    icon: 'verified',
    isNew,
    config: {},
  });

  return nodes;
}

/**
 * Converte respostas do questionário em faixas de alçada determinísticas.
 */
export function gerarFaixasDoQuestionario(r: RespostasQuestionario): FaixaRegraAlcada[] {
  const aprovador1: PapelAprovadorRegra = PAPEIS_VALIDOS.has(r.aprovadorAteTeto)
    ? r.aprovadorAteTeto
    : 'GERENTE';

  if (r.temTeto && typeof r.valorTeto === 'number' && Number.isFinite(r.valorTeto) && r.valorTeto > 0) {
    const faixa1: FaixaRegraAlcada = {
      id: 'faixa-1',
      valorMinimo: 0,
      valorMaximo: r.valorTeto,
      papelAprovador: aprovador1,
      aprovacaoTecnica: r.parecerTecnico,
    };

    if (r.temFaixaAcima && r.aprovadorAcima && PAPEIS_VALIDOS.has(r.aprovadorAcima)) {
      const temLimiteSuperior =
        typeof r.limiteFaixa === 'number' &&
        Number.isFinite(r.limiteFaixa) &&
        r.limiteFaixa > r.valorTeto;
      const faixa2: FaixaRegraAlcada = {
        id: 'faixa-2',
        valorMinimo: Number((r.valorTeto + 0.01).toFixed(2)),
        valorMaximo: temLimiteSuperior ? r.limiteFaixa! : null,
        papelAprovador: r.aprovadorAcima,
        aprovacaoTecnica: r.parecerTecnico,
      };
      return [faixa1, faixa2];
    }

    return [faixa1];
  }

  // Sem teto inicial definido
  if (
    r.temFaixaAcima &&
    typeof r.limiteFaixa === 'number' &&
    Number.isFinite(r.limiteFaixa) &&
    r.limiteFaixa > 0 &&
    r.aprovadorAcima &&
    PAPEIS_VALIDOS.has(r.aprovadorAcima)
  ) {
    return [
      {
        id: 'faixa-1',
        valorMinimo: 0,
        valorMaximo: r.limiteFaixa,
        papelAprovador: aprovador1,
        aprovacaoTecnica: r.parecerTecnico,
      },
      {
        id: 'faixa-2',
        valorMinimo: Number((r.limiteFaixa + 0.01).toFixed(2)),
        valorMaximo: null,
        papelAprovador: r.aprovadorAcima,
        aprovacaoTecnica: r.parecerTecnico,
      },
    ];
  }

  return [
    {
      id: 'faixa-1',
      valorMinimo: 0,
      valorMaximo: null,
      papelAprovador: aprovador1,
      aprovacaoTecnica: r.parecerTecnico,
    },
  ];
}

/**
 * Valida as respostas do questionário antes de gerar/salvar o fluxo.
 */
export function validarQuestionario(r: RespostasQuestionario): ErroQuestionario[] {
  const erros: ErroQuestionario[] = [];

  if (!r.nome?.trim()) {
    erros.push({ campo: 'nome', mensagem: 'Informe o nome do fluxo.' });
  }

  if (!r.departamento?.trim()) {
    erros.push({ campo: 'departamento', mensagem: 'Selecione o departamento do fluxo.' });
  }

  if (!normalizarCategoriaFluxo(r.categoria)) {
    erros.push({ campo: 'categoria', mensagem: 'Selecione uma categoria válida.' });
  }

  if (!PAPEIS_VALIDOS.has(r.aprovadorAteTeto)) {
    erros.push({ campo: 'aprovadorAteTeto', mensagem: 'Selecione quem aprova a primeira faixa.' });
  }

  if (r.temTeto) {
    if (typeof r.valorTeto !== 'number' || !Number.isFinite(r.valorTeto) || r.valorTeto <= 0) {
      erros.push({ campo: 'valorTeto', mensagem: 'O valor de teto deve ser maior que zero.' });
    }
  }

  if (r.temFaixaAcima) {
    if (!r.aprovadorAcima || !PAPEIS_VALIDOS.has(r.aprovadorAcima)) {
      erros.push({
        campo: 'aprovadorAcima',
        mensagem: 'Selecione quem aprova valores acima da primeira faixa.',
      });
    }
    if (r.temTeto && typeof r.valorTeto === 'number' && r.valorTeto > 0) {
      if (
        r.limiteFaixa !== undefined &&
        r.limiteFaixa !== null &&
        (!Number.isFinite(r.limiteFaixa) || r.limiteFaixa <= r.valorTeto)
      ) {
        erros.push({
          campo: 'limiteFaixa',
          mensagem: 'O limite da faixa acima deve ser maior que o teto inicial.',
        });
      }
    } else if (
      typeof r.limiteFaixa !== 'number' ||
      !Number.isFinite(r.limiteFaixa) ||
      r.limiteFaixa <= 0
    ) {
      erros.push({
        campo: 'limiteFaixa',
        mensagem: 'Informe o valor de corte (maior que zero) para acionar a segunda faixa.',
      });
    }
  }

  if (r.temSla) {
    if (typeof r.slaHoras !== 'number' || !Number.isFinite(r.slaHoras) || r.slaHoras <= 0) {
      erros.push({ campo: 'slaHoras', mensagem: 'O prazo de SLA deve ser maior que zero.' });
    }
  }

  return erros;
}

/**
 * Gera os nós do fluxo a partir das respostas do questionário e do catálogo de regras.
 */
export function gerarNosDoQuestionario(
  r: RespostasQuestionario,
  catalogo: readonly RegraCatalogo[] = [],
): NoFluxo[] {
  const faixas = gerarFaixasDoQuestionario(r);
  const regraTeto = r.regraTetoId
    ? catalogo.find((item) => item.id === r.regraTetoId || item.title === r.regraTetoId)
    : undefined;

  const deptoLabel = ehDepartamentoTodos(r.departamento)
    ? 'Todos os Departamentos'
    : r.departamento.trim() || DEPARTAMENTO_TODOS;

  const nodes = construirNosDeFaixas(faixas, {
    ruleTitle: r.nome.trim() || 'Fluxo de Alçada',
    costCenter: deptoLabel,
    category: normalizarCategoriaFluxo(r.categoria) ?? r.categoria,
    quorum: r.duplaAprovacao ? 'DUPLO' : 'UNICO',
    slaHours: r.temSla ? (r.slaHoras ?? 24) : null,
    includeRiskCheck: r.antiFracionamento,
    tituloRegraTeto: regraTeto?.title,
    regraTetoCatalogoId: regraTeto ? regraTeto.id || regraTeto.title : undefined,
  });

  // Insere regras personalizadas extras selecionadas do catálogo antes do nó TERMINAL
  const extrasIds = Array.isArray(r.regrasExtrasIds) ? r.regrasExtrasIds : [];
  if (extrasIds.length > 0 && catalogo.length > 0) {
    const terminalIdx = nodes.findIndex((n) => n.type === 'TERMINAL');
    const insertAt = terminalIdx >= 0 ? terminalIdx : nodes.length;
    const extraNodes: NoFluxo[] = [];

    extrasIds.forEach((extraId, idx) => {
      if (r.regraTetoId && extraId === r.regraTetoId) return;
      const regra = catalogo.find((item) => item.id === extraId || item.title === extraId);
      if (!regra) return;
      extraNodes.push({
        id: `node-extra-${idx + 1}`,
        type: regra.type,
        title: regra.title,
        subtitle: regra.description,
        tag: regra.badge,
        tagColor: regra.badgeColor,
        icon: regra.icon,
        config: {
          ...regra.defaultConfig,
          regraCatalogoId: regra.id || regra.title,
        },
      });
    });

    if (extraNodes.length > 0) {
      nodes.splice(insertAt, 0, ...extraNodes);
    }
  }

  return nodes;
}

/**
 * Interpreta os nós de um fluxo para um determinado valor monetário.
 *
 * Regras:
 * - Teto: se houver condições com `valueMax` e nenhuma faixa aberta (`>` sem `valueMax`),
 *   o teto é o maior `valueMax`. Valores acima dele marcam `violouTeto: true`.
 * - Faixas de aprovação (escalonamento cumulativo): aprovam todos os níveis até a faixa
 *   que cobre `valor` (ex.: até R$ 15.000 → [GERENTE]; acima → [GERENTE, DIRETOR]).
 * - Quórum e SLA extraídos dos nós `APPROVER` e `SLA_TIMER`.
 */
export function aplicarFluxo(
  nos: readonly Partial<NoFluxo>[] | undefined,
  valor: number,
): AplicacaoDoFluxo {
  if (!Array.isArray(nos) || nos.length === 0) {
    return {
      teto: null,
      violouTeto: false,
      aprovadores: [],
      quorum: 'UNICO',
      slaHoras: null,
    };
  }

  let slaHoras: number | null = null;
  let configRisco: ConfigRiscoFluxo | null = null;
  let quorum: 'UNICO' | 'DUPLO' | 'UNANIME' = 'UNICO';
  const prioridadeQuorum: Record<'UNICO' | 'DUPLO' | 'UNANIME', number> = {
    UNICO: 1,
    DUPLO: 2,
    UNANIME: 3,
  };

  let maxCeiling: number | null = null;
  let maxCeilingTitle: string | undefined;
  let hasOpenEndedBand = false;

  const etapas: Array<{
    papel: PapelAprovadorRegra;
    valueMin: number | null;
    valueMax: number | null;
  }> = [];

  let condicaoPendente: { valueMin: number | null; valueMax: number | null } | null = null;

  for (const no of nos) {
    const config = (no.config ?? {}) as ConfigNoFluxo;

    if (no.type === 'RISK_CHECK' && configRisco === null) {
      configRisco = {
        janelaDias:
          typeof config.riskWindowDays === 'number' &&
          Number.isFinite(config.riskWindowDays) &&
          config.riskWindowDays > 0
            ? config.riskWindowDays
            : 30,
        verificarFracionamento: config.checkSplit !== false,
        verificarDuplicidade: config.checkDuplicate !== false,
      };
      continue;
    }

    if (no.type === 'SLA_TIMER') {
      if (
        slaHoras === null &&
        typeof config.slaHours === 'number' &&
        Number.isFinite(config.slaHours) &&
        config.slaHours > 0
      ) {
        slaHoras = config.slaHours;
      }
      continue;
    }

    if (no.type === 'CONDITION_VALUE') {
      const vMin =
        typeof config.valueMin === 'number' && Number.isFinite(config.valueMin)
          ? config.valueMin
          : null;
      const vMax =
        typeof config.valueMax === 'number' &&
        Number.isFinite(config.valueMax) &&
        config.valueMax > 0
          ? config.valueMax
          : null;

      if (vMax !== null) {
        if (maxCeiling === null || vMax > maxCeiling) {
          maxCeiling = vMax;
          maxCeilingTitle = no.title || undefined;
        }
      } else if (config.operator === '>' || config.operator === '>=') {
        hasOpenEndedBand = true;
      }

      condicaoPendente = { valueMin: vMin, valueMax: vMax };
      continue;
    }

    if (no.type === 'APPROVER') {
      if (config.quorum && prioridadeQuorum[config.quorum] > prioridadeQuorum[quorum]) {
        quorum = config.quorum;
      }
      const papel = config.approverRole;
      if (papel && PAPEIS_VALIDOS.has(papel)) {
        etapas.push({
          papel,
          valueMin: condicaoPendente?.valueMin ?? null,
          valueMax: condicaoPendente?.valueMax ?? null,
        });
      }
      condicaoPendente = null;
    }
  }

  const teto = !hasOpenEndedBand && maxCeiling !== null ? maxCeiling : null;
  const violouTeto = teto !== null && valor > teto;
  const regraViolada = violouTeto ? maxCeilingTitle : undefined;

  const aprovadores: PapelAprovadorRegra[] = [];
  let faixaCoberta = false;

  for (const etapa of etapas) {
    if (faixaCoberta) {
      // Ainda inclui aprovadores extras sem condição de faixa (ex.: Parecer Jurídico extra do catálogo)
      if (etapa.valueMin === null && etapa.valueMax === null) {
        if (aprovadores[aprovadores.length - 1] !== etapa.papel) {
          aprovadores.push(etapa.papel);
        }
      }
      continue;
    }

    if (aprovadores[aprovadores.length - 1] !== etapa.papel) {
      aprovadores.push(etapa.papel);
    }

    if (etapa.valueMax !== null && valor <= etapa.valueMax) {
      faixaCoberta = true;
    }
  }

  return {
    teto,
    violouTeto,
    ...(regraViolada ? { regraViolada } : {}),
    aprovadores,
    quorum,
    slaHoras,
    ...(configRisco ? { configRisco } : {}),
  };
}
