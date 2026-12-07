/**
 * Limpeza de dados operacionais de teste e carga do cenário de demonstração (Apresentação / Demo Day).
 *
 * O que faz:
 * - Preserva 100% das contas e senhas reais no Firebase Auth (apenas lê UIDs/nomes do tenant para
 *   amarrar os pedidos de demonstração aos perfis que você usará no palco, respeitando SoD).
 * - Preserva `organization/config`, `cost_centers` e `approval_tiers` já existentes em produção
 *   (criando apenas o que estiver faltando; passe `--reset-org` se quiser sobrescrever).
 * - Remove recursivamente apenas as coleções operacionais do tenant alvo:
 *   `requests` (incluindo subcoleção `audit_blocks`), `workflows`, `rules_catalog` e `delegations`.
 * - Popula um cenário curado: 3 regras reutilizáveis, 3 fluxos inteligentes ativos e 8 solicitações
 *   em todos os estados da máquina de estados, com trilha SHA-256 100% íntegra (ADR-006).
 *
 * Backup recomendado antes de executar em produção:
 *   FIREBASE_PROJECT_ID=alcadas-producao-f40ec \
 *   FIREBASE_SERVICE_ACCOUNT_JSON='<json puro ou base64>' \
 *   npm run firestore:export
 *
 * Pré-visualização (sem alterar o banco):
 *   FIREBASE_PROJECT_ID=alcadas-producao-f40ec \
 *   FIREBASE_SERVICE_ACCOUNT_JSON='<json puro ou base64>' \
 *   DEMO_CONFIRMAR=resetar-producao \
 *   npm run demo:reset-prod -- --dry-run
 *
 * Execução em produção:
 *   FIREBASE_PROJECT_ID=alcadas-producao-f40ec \
 *   FIREBASE_SERVICE_ACCOUNT_JSON='<json puro ou base64>' \
 *   DEMO_CONFIRMAR=resetar-producao \
 *   npm run demo:reset-prod
 *
 * Ensaio nos emuladores locais (não exige credencial nem DEMO_CONFIRMAR):
 *   npm run demo:reset-local
 */
import { createHash } from 'node:crypto';
import { cert, getApps, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import { Firestore, getFirestore } from 'firebase-admin/firestore';

export const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

const COLECOES_OPERACIONAIS = ['requests', 'workflows', 'rules_catalog', 'delegations'] as const;

export interface AtoresDemo {
  solicitante: { uid: string; nome: string };
  gerente: { uid: string; nome: string };
  diretor: { uid: string; nome: string };
  cfo: { uid: string; nome: string };
}

export interface EloDemo {
  sequencia: number;
  hashAtual: string;
  hashAnterior: string;
  tipoEvento:
    | 'CRIACAO_SOLICITACAO'
    | 'APROVACAO'
    | 'REJEICAO'
    | 'PEDIDO_AJUSTE'
    | 'REENVIO_SOLICITACAO'
    | 'BLOQUEIO_SOD'
    | 'BLOQUEIO_FRACIONAMENTO';
  authorId: string;
  authorRole: string;
  timestampUtc: string;
  payload: Record<string, unknown>;
}

export interface SolicitacaoDemoSeed {
  id: string;
  documento: Record<string, unknown>;
  elos: EloDemo[];
}

export interface CenarioDemo {
  regrasCatalogo: Array<Record<string, unknown> & { id: string }>;
  fluxos: Array<Record<string, unknown> & { id: string }>;
  solicitacoes: SolicitacaoDemoSeed[];
}

export const ATORES_PADRAO: AtoresDemo = {
  solicitante: { uid: 'startop-solicitante', nome: 'Solicitante Startop' },
  gerente: { uid: 'startop-gerente', nome: 'Gerente Startop' },
  diretor: { uid: 'startop-diretor', nome: 'Diretor Startop' },
  cfo: { uid: 'startop-cfo', nome: 'CFO Startop' },
};

const DEPARTAMENTOS_PADRAO = [
  { id: 'dep-fin', code: 'CC-101', name: 'Controladoria & Finanças', monthlyBudget: 450000, color: '#f59e0b' },
  { id: 'dep-ti', code: 'CC-305', name: 'Tecnologia & Infraestrutura', monthlyBudget: 320000, color: '#644ef3' },
  { id: 'dep-op', code: 'CC-402', name: 'Operações & Logística', monthlyBudget: 290000, color: '#ec4899' },
] as const;

const FAIXAS_PADRAO = [
  { level: 'N1', approverRole: 'APROVADOR_N1', roleTitle: 'Coordenador', minAmount: 0.01, maxAmount: 15000 },
  { level: 'N2', approverRole: 'APROVADOR_N2', roleTitle: 'Gerente', minAmount: 15000.01, maxAmount: 75000 },
  { level: 'N3', approverRole: 'DIRETOR_CFO', roleTitle: 'Diretor / CFO', minAmount: 75000.01, maxAmount: null },
] as const;

/** JSON canônico com chaves ordenadas (idêntico ao AuditoriaService — ADR-006). */
export function canonicalStringify(value: unknown): string {
  if (value === null || value === undefined || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .sort()
    .filter((k) => record[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(record[k])}`);
  return `{${entries.join(',')}}`;
}

/** Fórmula canônica do elo SHA-256 (idêntica ao AuditoriaService — ADR-006). */
export function calcularHashEloDemo(input: {
  hashAnterior: string;
  timestampUtc: string;
  authorId: string;
  tipoEvento: EloDemo['tipoEvento'];
  payload: Record<string, unknown>;
}): string {
  const rawData = `${input.hashAnterior}|${input.timestampUtc}|${input.authorId}|${input.tipoEvento}|${canonicalStringify(input.payload)}`;
  return createHash('sha256').update(rawData, 'utf8').digest('hex');
}

/** Constrói uma cadeia encadeada de elos SHA-256 usando o mesmo payload gravado no documento. */
function construirCadeiaElos(
  eventos: Array<{
    tipoEvento: EloDemo['tipoEvento'];
    authorId: string;
    authorRole: string;
    timestampUtc: string;
    payload: Record<string, unknown>;
  }>,
): EloDemo[] {
  const elos: EloDemo[] = [];
  let hashAnterior = GENESIS_HASH;

  eventos.forEach((ev, idx) => {
    const hashAtual = calcularHashEloDemo({
      hashAnterior,
      timestampUtc: ev.timestampUtc,
      authorId: ev.authorId,
      tipoEvento: ev.tipoEvento,
      payload: ev.payload,
    });
    elos.push({
      sequencia: idx + 1,
      hashAnterior,
      hashAtual,
      tipoEvento: ev.tipoEvento,
      authorId: ev.authorId,
      authorRole: ev.authorRole,
      timestampUtc: ev.timestampUtc,
      payload: ev.payload,
    });
    hashAnterior = hashAtual;
  });

  return elos;
}

/** Verifica localmente se a cadeia gerada passa na validação de integridade do AuditoriaService. */
export function verificarCadeiaDemo(elos: EloDemo[]): { integra: boolean; motivo?: string } {
  if (elos.length === 0) {
    return { integra: false, motivo: 'Cadeia vazia' };
  }
  let esperadoAnterior = GENESIS_HASH;
  for (let i = 0; i < elos.length; i++) {
    const elo = elos[i];
    if (elo.sequencia !== i + 1) {
      return { integra: false, motivo: `Sequência quebrada no elo ${elo.sequencia}` };
    }
    if (elo.hashAnterior !== esperadoAnterior) {
      return { integra: false, motivo: `Encadeamento quebrado no elo ${elo.sequencia}` };
    }
    const recalculado = calcularHashEloDemo({
      hashAnterior: elo.hashAnterior,
      timestampUtc: elo.timestampUtc,
      authorId: elo.authorId,
      tipoEvento: elo.tipoEvento,
      payload: elo.payload,
    });
    if (recalculado !== elo.hashAtual) {
      return { integra: false, motivo: `Hash divergente no elo ${elo.sequencia}` };
    }
    esperadoAnterior = elo.hashAtual;
  }
  return { integra: true };
}

function isoDeslocado(agoraMs: number, horasDelta: number): string {
  return new Date(agoraMs + horasDelta * 3600 * 1000).toISOString();
}

/** Monta todo o cenário de demonstração (regras, fluxos e 8 solicitações com trilha SHA-256). */
export function montarCenarioDemo(
  tenantId: string,
  atores: AtoresDemo = ATORES_PADRAO,
  agora: Date = new Date(),
): CenarioDemo {
  const agoraMs = agora.getTime();
  const agoraIso = agora.toISOString();

  // 1. Catálogo de Regras Reutilizáveis (RuleTemplateItem)
  const regrasCatalogo: Array<Record<string, unknown> & { id: string }> = [
    {
      id: 'REG-TI-FAIXAS',
      type: 'CONDITION_VALUE',
      title: 'Teto Padrão TI & Hardware (R$ 75.000)',
      description: 'Controla compras de tecnologia até R$ 75.000 na alçada do Gerente e escalona valores superiores para Diretor/CFO.',
      icon: 'payments',
      badge: 'Valor',
      badgeColor: 'purple',
      category: 'CUSTOM',
      creationMethod: 'MANUAL',
      createdBy: atores.cfo.nome,
      createdAt: isoDeslocado(agoraMs, -120),
      usageCount: 1,
      defaultConfig: {
        operator: '<=',
        valueMin: 0,
        valueMax: 75000,
        currency: 'BRL',
      },
    },
    {
      id: 'REG-QUORUM-CRITICO',
      type: 'APPROVER',
      title: 'Quórum Duplo — Compras Críticas',
      description: 'Exige 2 assinaturas de aprovadores distintos (Gerente + Diretor/CFO) com Segregação de Funções estrita.',
      icon: 'groups',
      badge: 'Quórum 2x',
      badgeColor: 'indigo',
      category: 'CUSTOM',
      creationMethod: 'MANUAL',
      createdBy: atores.cfo.nome,
      createdAt: isoDeslocado(agoraMs, -96),
      usageCount: 1,
      defaultConfig: {
        approverRole: 'GERENTE',
        quorum: 'DUPLO',
        enforceSod: true,
      },
    },
    {
      id: 'REG-SLA-OPS',
      type: 'SLA_TIMER',
      title: 'SLA 24h com Escalonamento Automático',
      description: 'Sinaliza atraso após 24 horas sem decisão e escalona a pendência para a Diretoria.',
      icon: 'schedule',
      badge: 'SLA 24h',
      badgeColor: 'amber',
      category: 'CUSTOM',
      creationMethod: 'MANUAL',
      createdBy: atores.diretor.nome,
      createdAt: isoDeslocado(agoraMs, -72),
      usageCount: 1,
      defaultConfig: {
        slaHours: 24,
        escalateTo: 'DIRETOR',
      },
    },
  ];

  // 2. Fluxos Inteligentes Ativos (LimitRuleItem)
  const fluxos: Array<Record<string, unknown> & { id: string }> = [
    {
      id: 'FLX-TI-01',
      title: 'Aquisição de TI & Hardware',
      category: 'EQUIPAMENTOS',
      department: 'Tecnologia & Infraestrutura',
      company: 'Todas as Unidades (Global)',
      locationOrCenter: 'CC-305 · Tecnologia & Infraestrutura',
      assignedTo: atores.gerente.nome,
      channelOrOrigin: 'Portal Corporativo',
      status: 'ACTIVE',
      statusLabel: 'Ativo',
      ceilingAmount: 75000,
      quorumLabel: 'Único (Gerente → Diretor/CFO)',
      slaHours: 24,
      sodEnforced: true,
      createdAt: isoDeslocado(agoraMs, -120),
      accentColor: '#644ef3',
      steps: [
        { name: 'Submissão', status: 'completed' },
        { name: 'Análise de Risco (30d)', status: 'active' },
        { name: 'Gerente N2', status: 'pending' },
        { name: 'Diretor / CFO', status: 'pending' },
      ],
      faixas: [
        { valorMin: 0, valorMax: 15000, aprovadorPapel: 'GERENTE', quorum: 'UNICO', slaHoras: 24 },
        { valorMin: 15000.01, valorMax: 75000, aprovadorPapel: 'GERENTE', quorum: 'UNICO', slaHoras: 24 },
        { valorMin: 75000.01, valorMax: null, aprovadorPapel: 'DIRETOR', quorum: 'UNICO', slaHoras: 24 },
      ],
      nodes: [
        {
          id: 'n-ti-trigger',
          type: 'TRIGGER',
          title: 'Nova Solicitação de Equipamentos',
          subtitle: 'Categoria EQUIPAMENTOS · Tecnologia & Infraestrutura',
          tag: 'Gatilho',
          tagColor: 'blue',
          icon: 'bolt',
          config: { category: 'EQUIPAMENTOS', costCenter: 'dep-ti' },
        },
        {
          id: 'n-ti-risk',
          type: 'RISK_CHECK',
          title: 'Motor de Riscos (30d / 7d)',
          subtitle: 'Verifica fracionamento em 30 dias e duplicidade em 7 dias',
          tag: 'Risco',
          tagColor: 'rose',
          icon: 'shield',
          config: { riskWindowDays: 30, checkSplit: true, checkDuplicate: true },
        },
        {
          id: 'n-ti-cond',
          type: 'CONDITION_VALUE',
          title: 'Teto Gerencial TI (R$ 75.000)',
          subtitle: 'Vinculado ao Catálogo: REG-TI-FAIXAS',
          tag: 'Valor',
          tagColor: 'purple',
          icon: 'payments',
          config: { operator: '<=', valueMin: 0, valueMax: 75000, currency: 'BRL', regraCatalogoId: 'REG-TI-FAIXAS' },
        },
        {
          id: 'n-ti-n2',
          type: 'APPROVER',
          title: 'Aprovação Gerente N2',
          subtitle: 'Alçada até R$ 75.000 · SoD ativo',
          tag: 'N2',
          tagColor: 'indigo',
          icon: 'verified_user',
          config: { approverRole: 'GERENTE', quorum: 'UNICO', enforceSod: true },
        },
        {
          id: 'n-ti-n3',
          type: 'APPROVER',
          title: 'Escalonamento Diretor / CFO',
          subtitle: 'Obrigatório acima de R$ 75.000',
          tag: 'N3',
          tagColor: 'indigo',
          icon: 'account_balance',
          config: { approverRole: 'DIRETOR', quorum: 'UNICO', enforceSod: true },
        },
        {
          id: 'n-ti-sla',
          type: 'SLA_TIMER',
          title: 'SLA 24h',
          subtitle: 'Vinculado ao Catálogo: REG-SLA-OPS',
          tag: 'SLA',
          tagColor: 'amber',
          icon: 'schedule',
          config: { slaHours: 24, escalateTo: 'DIRETOR', regraCatalogoId: 'REG-SLA-OPS' },
        },
        {
          id: 'n-ti-end',
          type: 'TERMINAL',
          title: 'Decisão Registrada na Trilha SHA-256',
          subtitle: 'Encerramento imutável',
          tag: 'Fim',
          tagColor: 'emerald',
          icon: 'check_circle',
          config: {},
        },
      ],
    },
    {
      id: 'FLX-OPS-01',
      title: 'Serviços & Manutenção Operacional',
      category: 'SERVICOS_TERCEIROS',
      department: 'TODOS',
      company: 'Todas as Unidades (Global)',
      locationOrCenter: 'CC-402 · Operações & Logística (Global)',
      assignedTo: atores.gerente.nome,
      channelOrOrigin: 'Portal Corporativo',
      status: 'ACTIVE',
      statusLabel: 'Ativo',
      ceilingAmount: 50000,
      quorumLabel: 'Quórum Duplo (2 assinaturas)',
      slaHours: 48,
      sodEnforced: true,
      createdAt: isoDeslocado(agoraMs, -96),
      accentColor: '#ec4899',
      steps: [
        { name: 'Submissão', status: 'completed' },
        { name: 'Análise de Risco (30d)', status: 'active' },
        { name: 'Quórum Duplo (N2 + N3)', status: 'pending' },
      ],
      faixas: [
        { valorMin: 0, valorMax: 50000, aprovadorPapel: 'GERENTE', quorum: 'DUPLO', slaHoras: 48 },
      ],
      nodes: [
        {
          id: 'n-ops-trigger',
          type: 'TRIGGER',
          title: 'Nova Solicitação de Serviços',
          subtitle: 'Categoria Serviços de Terceiros · Todos os Departamentos',
          tag: 'Gatilho',
          tagColor: 'blue',
          icon: 'bolt',
          config: { category: 'SERVICOS_TERCEIROS' },
        },
        {
          id: 'n-ops-risk',
          type: 'RISK_CHECK',
          title: 'Trava Anti-Fracionamento (30d)',
          subtitle: 'Soma de pedidos no mesmo centro e categoria',
          tag: 'Risco',
          tagColor: 'rose',
          icon: 'shield',
          config: { riskWindowDays: 30, checkSplit: true, checkDuplicate: true },
        },
        {
          id: 'n-ops-quorum',
          type: 'APPROVER',
          title: 'Quórum Duplo (2 Aprovadores)',
          subtitle: 'Vinculado ao Catálogo: REG-QUORUM-CRITICO',
          tag: 'Quórum 2x',
          tagColor: 'indigo',
          icon: 'groups',
          config: { approverRole: 'GERENTE', quorum: 'DUPLO', enforceSod: true, regraCatalogoId: 'REG-QUORUM-CRITICO' },
        },
        {
          id: 'n-ops-sla',
          type: 'SLA_TIMER',
          title: 'SLA 48h Operações',
          subtitle: 'Alerta preventivo antes do vencimento',
          tag: 'SLA',
          tagColor: 'amber',
          icon: 'schedule',
          config: { slaHours: 48, escalateTo: 'DIRETOR' },
        },
        {
          id: 'n-ops-end',
          type: 'TERMINAL',
          title: 'Encerramento Auditado',
          subtitle: 'Selo SHA-256',
          tag: 'Fim',
          tagColor: 'emerald',
          icon: 'check_circle',
          config: {},
        },
      ],
    },
    {
      id: 'FLX-FIN-01',
      title: 'Suprimentos & Material Corporativo',
      category: 'MATERIAL_ESCRITORIO',
      department: 'Controladoria & Finanças',
      company: 'Todas as Unidades (Global)',
      locationOrCenter: 'CC-101 · Controladoria & Finanças',
      assignedTo: atores.cfo.nome,
      channelOrOrigin: 'Portal Corporativo',
      status: 'ACTIVE',
      statusLabel: 'Ativo',
      ceilingAmount: 100000,
      quorumLabel: 'Aprovação Direta Diretor / CFO',
      slaHours: 36,
      sodEnforced: true,
      createdAt: isoDeslocado(agoraMs, -72),
      accentColor: '#f59e0b',
      steps: [
        { name: 'Submissão', status: 'completed' },
        { name: 'Diretor / CFO', status: 'pending' },
      ],
      faixas: [
        { valorMin: 0, valorMax: 100000, aprovadorPapel: 'CFO', quorum: 'UNICO', slaHoras: 36 },
      ],
      nodes: [
        {
          id: 'n-fin-trigger',
          type: 'TRIGGER',
          title: 'Solicitação de Material de Escritório',
          subtitle: 'Categoria Material de Escritório · Controladoria & Finanças',
          tag: 'Gatilho',
          tagColor: 'blue',
          icon: 'bolt',
          config: { category: 'MATERIAL_ESCRITORIO', costCenter: 'dep-fin' },
        },
        {
          id: 'n-fin-cfo',
          type: 'APPROVER',
          title: 'Aprovação Diretor / CFO',
          subtitle: 'Governança financeira direta',
          tag: 'N3',
          tagColor: 'indigo',
          icon: 'account_balance',
          config: { approverRole: 'CFO', quorum: 'UNICO', enforceSod: true },
        },
        {
          id: 'n-fin-sla',
          type: 'SLA_TIMER',
          title: 'SLA 36h Controladoria',
          subtitle: 'Monitoramento de prazo',
          tag: 'SLA',
          tagColor: 'amber',
          icon: 'schedule',
          config: { slaHours: 36, escalateTo: 'CFO' },
        },
        {
          id: 'n-fin-end',
          type: 'TERMINAL',
          title: 'Encerramento Auditado',
          subtitle: 'Selo SHA-256',
          tag: 'Fim',
          tagColor: 'emerald',
          icon: 'check_circle',
          config: {},
        },
      ],
    },
  ];

  // 3. Oito Solicitações Curadas + Trilhas SHA-256 100% íntegras
  const solicitacoes: SolicitacaoDemoSeed[] = [];

  // #1 PENDENTE dentro do teto do Gerente (pronta para aprovar ao vivo)
  {
    const id = 'demo-sol-01';
    const criadaEm = isoDeslocado(agoraMs, -3);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-ti',
          valor: 12500,
          categoria: 'EQUIPAMENTOS',
          fornecedor: 'CloudScale Infraestrutura LTDA',
          justificativa: 'Upgrade de instâncias e armazenamento SSD para suportar o pico de acessos do fechamento trimestral.',
          fluxoId: 'FLX-TI-01',
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Upgrade de Servidores Cloud AWS',
        centroCustoId: 'dep-ti',
        valor: 12500,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'CloudScale Infraestrutura LTDA',
        justificativa: 'Upgrade de instâncias e armazenamento SSD para suportar o pico de acessos do fechamento trimestral.',
        status: 'PENDENTE',
        versao: 1,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        fluxoId: 'FLX-TI-01',
        fluxoNome: 'Aquisição de TI & Hardware',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['APROVADOR_N2'],
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [],
        slaHoras: 24,
        slaExpiraEm: isoDeslocado(agoraMs, 21),
        tetoMaximo: 75000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: criadaEm,
      },
      elos,
    });
  }

  // #2 PENDENTE acima do teto do Gerente (demonstra 403 para Gerente e aprovação pelo Diretor/CFO)
  {
    const id = 'demo-sol-02';
    const criadaEm = isoDeslocado(agoraMs, -5);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-ti',
          valor: 92000,
          categoria: 'EQUIPAMENTOS',
          fornecedor: 'Enterprise Core Sistemas S.A.',
          justificativa: 'Renovação anual do licenciamento corporativo do ERP com módulo fiscal e suporte 24x7.',
          fluxoId: 'FLX-TI-01',
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Renovação Anual ERP Corporativo',
        centroCustoId: 'dep-ti',
        valor: 92000,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'Enterprise Core Sistemas S.A.',
        justificativa: 'Renovação anual do licenciamento corporativo do ERP com módulo fiscal e suporte 24x7.',
        status: 'PENDENTE',
        versao: 1,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        fluxoId: 'FLX-TI-01',
        fluxoNome: 'Aquisição de TI & Hardware',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['DIRETOR_CFO'],
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [],
        slaHoras: 24,
        slaExpiraEm: isoDeslocado(agoraMs, 19),
        tetoMaximo: 75000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: criadaEm,
      },
      elos,
    });
  }

  // #3 PENDENTE com Quórum DUPLO (1/2 assinaturas — Gerente já assinou; Diretor/CFO fecha 2/2)
  {
    const id = 'demo-sol-03';
    const criadaEm = isoDeslocado(agoraMs, -14);
    const aprov1Em = isoDeslocado(agoraMs, -6);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-op',
          valor: 28400,
          categoria: 'SERVICOS_TERCEIROS',
          fornecedor: 'FleetCare Manutenção Pesada LTDA',
          justificativa: 'Revisão preventiva semestral de 12 veículos utilitários da operação logística regional.',
          fluxoId: 'FLX-OPS-01',
        },
      },
      {
        tipoEvento: 'APROVACAO',
        authorId: atores.gerente.uid,
        authorRole: 'APROVADOR_N2',
        timestampUtc: aprov1Em,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'PENDENTE',
          observacao: 'Primeira assinatura do quórum duplo registrada (1/2). Orçamento validado.',
          quorumProgresso: '1/2',
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Manutenção Preventiva Frota Logística',
        centroCustoId: 'dep-op',
        valor: 28400,
        categoria: 'SERVICOS_TERCEIROS',
        fornecedor: 'FleetCare Manutenção Pesada LTDA',
        justificativa: 'Revisão preventiva semestral de 12 veículos utilitários da operação logística regional.',
        status: 'PENDENTE',
        versao: 2,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        aprovadorId: atores.gerente.uid,
        observacaoDecisao: 'Primeira assinatura do quórum duplo registrada (1/2). Orçamento validado.',
        fluxoId: 'FLX-OPS-01',
        fluxoNome: 'Serviços & Manutenção Operacional',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
        totalEtapas: 2,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        quorumFluxo: 'DUPLO',
        aprovacoesEtapaAtual: [atores.gerente.uid],
        slaHoras: 48,
        slaExpiraEm: isoDeslocado(agoraMs, 34),
        tetoMaximo: 50000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: aprov1Em,
      },
      elos,
    });
  }

  // #4 EM_AJUSTE (painel "Precisa de você" do Solicitante + reenvio T05 ao vivo)
  {
    const id = 'demo-sol-04';
    const criadaEm = isoDeslocado(agoraMs, -20);
    const ajusteEm = isoDeslocado(agoraMs, -8);
    const motivoAjuste = 'Favor anexar o comparativo de 3 cotações e detalhar o número exato de usuários contemplados.';
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-fin',
          valor: 8900,
          categoria: 'EQUIPAMENTOS',
          fornecedor: 'DataViz Analytics Brasil',
          justificativa: 'Contratação trimestral de licenças de BI para dashboards de controladoria.',
          fluxoId: 'tier-n1',
        },
      },
      {
        tipoEvento: 'PEDIDO_AJUSTE',
        authorId: atores.gerente.uid,
        authorRole: 'APROVADOR_N2',
        timestampUtc: ajusteEm,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'EM_AJUSTE',
          motivo: motivoAjuste,
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Licenças Software BI Trimestral',
        centroCustoId: 'dep-fin',
        valor: 8900,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'DataViz Analytics Brasil',
        justificativa: 'Contratação trimestral de licenças de BI para dashboards de controladoria.',
        status: 'EM_AJUSTE',
        versao: 2,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        aprovadorId: atores.gerente.uid,
        decididoPorId: atores.gerente.uid,
        motivoDecisao: motivoAjuste,
        lastDecisionReason: motivoAjuste,
        fluxoId: 'tier-n1',
        fluxoNome: 'Alçada N1 — Coordenação',
        origemFluxo: 'PADRAO',
        etapasFluxo: ['APROVADOR_N1'],
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [],
        slaHoras: 24,
        tetoMaximo: 15000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: ajusteEm,
      },
      elos,
    });
  }

  // #5 APROVADA com ciclo completo de 5 elos SHA-256 (destaque para o Grafo de Auditoria!)
  {
    const id = 'demo-sol-05';
    const t1 = isoDeslocado(agoraMs, -72);
    const t2 = isoDeslocado(agoraMs, -60);
    const t3 = isoDeslocado(agoraMs, -52);
    const t4 = isoDeslocado(agoraMs, -40);
    const t5 = isoDeslocado(agoraMs, -30);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: t1,
        payload: {
          centroCustoId: 'dep-ti',
          valor: 48000,
          categoria: 'EQUIPAMENTOS',
          fornecedor: 'TechPro Workstations Brasil',
          justificativa: 'Aquisição de 6 workstations de alto desempenho para o time de Engenharia de Dados.',
          fluxoId: 'FLX-TI-01',
        },
      },
      {
        tipoEvento: 'PEDIDO_AJUSTE',
        authorId: atores.gerente.uid,
        authorRole: 'APROVADOR_N2',
        timestampUtc: t2,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'EM_AJUSTE',
          motivo: 'Negociar desconto corporativo de 6% com o fornecedor antes da aprovação final.',
        },
      },
      {
        tipoEvento: 'REENVIO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: t3,
        payload: {
          statusAnterior: 'EM_AJUSTE',
          statusNovo: 'PENDENTE',
          valorAnterior: 48000,
          valorNovo: 45000,
          justificativaAjuste: 'Desconto negociado com o fornecedor aplicado (redução de R$ 3.000,00).',
        },
      },
      {
        tipoEvento: 'APROVACAO',
        authorId: atores.gerente.uid,
        authorRole: 'APROVADOR_N2',
        timestampUtc: t4,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'PENDENTE',
          etapa: 1,
          observacao: 'Valor renegociado dentro do orçamento do CC-305. Encaminhado para ratificação.',
        },
      },
      {
        tipoEvento: 'APROVACAO',
        authorId: atores.diretor.uid,
        authorRole: 'DIRETOR_CFO',
        timestampUtc: t5,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'APROVADA',
          etapa: 2,
          observacao: 'Aprovado em conformidade com o plano anual de expansão de TI.',
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Workstations Engenharia de Dados',
        centroCustoId: 'dep-ti',
        valor: 45000,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'TechPro Workstations Brasil',
        justificativa: 'Aquisição de 6 workstations de alto desempenho com desconto corporativo negociado.',
        status: 'APROVADA',
        versao: 5,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        aprovadorId: atores.diretor.uid,
        decididoPorId: atores.diretor.uid,
        observacaoDecisao: 'Aprovado em conformidade com o plano anual de expansão de TI.',
        fluxoId: 'FLX-TI-01',
        fluxoNome: 'Aquisição de TI & Hardware',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
        totalEtapas: 2,
        etapaAtual: 2,
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [atores.diretor.uid],
        slaHoras: 24,
        tetoMaximo: 75000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: t1,
        updatedAt: t5,
      },
      elos,
    });
  }

  // #6 REJEITADA (estado terminal com justificativa formal)
  {
    const id = 'demo-sol-06';
    const criadaEm = isoDeslocado(agoraMs, -48);
    const rejeitadaEm = isoDeslocado(agoraMs, -36);
    const motivoRejeicao = 'Escopo não previsto no orçamento anual da Controladoria; postergar para o próximo exercício fiscal.';
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-fin',
          valor: 64000,
          categoria: 'MATERIAL_ESCRITORIO',
          fornecedor: 'OfficeSupply Corporativo LTDA',
          justificativa: 'Aquisição extraordinária de mobiliário e suprimentos corporativos sem previsão no orçamento.',
          fluxoId: 'FLX-FIN-01',
        },
      },
      {
        tipoEvento: 'REJEICAO',
        authorId: atores.cfo.uid,
        authorRole: 'DIRETOR_CFO',
        timestampUtc: rejeitadaEm,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'REJEITADA',
          motivo: motivoRejeicao,
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Suprimentos Corporativos sem Orçamento Previsto',
        centroCustoId: 'dep-fin',
        valor: 64000,
        categoria: 'MATERIAL_ESCRITORIO',
        fornecedor: 'OfficeSupply Corporativo LTDA',
        justificativa: 'Aquisição extraordinária de mobiliário e suprimentos corporativos sem previsão no orçamento.',
        status: 'REJEITADA',
        versao: 2,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        aprovadorId: atores.cfo.uid,
        decididoPorId: atores.cfo.uid,
        motivoDecisao: motivoRejeicao,
        lastDecisionReason: motivoRejeicao,
        fluxoId: 'FLX-FIN-01',
        fluxoNome: 'Suprimentos & Material Corporativo',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['DIRETOR_CFO'],
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [],
        slaHoras: 36,
        tetoMaximo: 100000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: rejeitadaEm,
      },
      elos,
    });
  }

  // #7 APROVADA — Parcela 1 na janela de 30 dias (base para o alerta de fracionamento do #8)
  {
    const id = 'demo-sol-07';
    const criadaEm = isoDeslocado(agoraMs, -168); // 7 dias atrás
    const aprovadaEm = isoDeslocado(agoraMs, -156);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-op',
          valor: 9800,
          categoria: 'SERVICOS_TERCEIROS',
          fornecedor: 'LogiPack Suprimentos Industriais',
          justificativa: 'Lote 1 de serviços de embalagem e paletização para expedição mensal.',
          fluxoId: 'FLX-OPS-01',
        },
      },
      {
        tipoEvento: 'APROVACAO',
        authorId: atores.gerente.uid,
        authorRole: 'APROVADOR_N2',
        timestampUtc: aprovadaEm,
        payload: {
          statusAnterior: 'PENDENTE',
          statusNovo: 'APROVADA',
          observacao: 'Lote inicial aprovado dentro da faixa operacional.',
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Lote 1 — Serviços de Paletização Logística',
        centroCustoId: 'dep-op',
        valor: 9800,
        categoria: 'SERVICOS_TERCEIROS',
        fornecedor: 'LogiPack Suprimentos Industriais',
        justificativa: 'Lote 1 de serviços de embalagem e paletização para expedição mensal.',
        status: 'APROVADA',
        versao: 2,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        aprovadorId: atores.gerente.uid,
        decididoPorId: atores.gerente.uid,
        observacaoDecisao: 'Lote inicial aprovado dentro da faixa operacional.',
        fluxoId: 'FLX-OPS-01',
        fluxoNome: 'Serviços & Manutenção Operacional',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['APROVADOR_N2'],
        totalEtapas: 1,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        quorumFluxo: 'UNICO',
        aprovacoesEtapaAtual: [atores.gerente.uid],
        slaHoras: 48,
        tetoMaximo: 50000,
        alertaDuplicidade: false,
        alertaFracionamento: false,
        suspiciousDuplicate: false,
        splitSuspected: false,
        createdAt: criadaEm,
        updatedAt: aprovadaEm,
      },
      elos,
    });
  }

  // #8 PENDENTE — Parcela 2 com Alerta de Fracionamento 30 dias (Motor de Riscos RF05)
  {
    const id = 'demo-sol-08';
    const criadaEm = isoDeslocado(agoraMs, -2);
    const elos = construirCadeiaElos([
      {
        tipoEvento: 'CRIACAO_SOLICITACAO',
        authorId: atores.solicitante.uid,
        authorRole: 'SOLICITANTE',
        timestampUtc: criadaEm,
        payload: {
          centroCustoId: 'dep-op',
          valor: 9600,
          categoria: 'SERVICOS_TERCEIROS',
          fornecedor: 'LogiPack Suprimentos Industriais',
          justificativa: 'Lote complementar de serviços de embalagem e paletização para expedição da quinzena.',
          fluxoId: 'FLX-OPS-01',
          alertaFracionamento: true,
        },
      },
    ]);
    solicitacoes.push({
      id,
      documento: {
        id,
        tenantId,
        titulo: 'Lote 2 — Serviços de Paletização Logística',
        centroCustoId: 'dep-op',
        valor: 9600,
        categoria: 'SERVICOS_TERCEIROS',
        fornecedor: 'LogiPack Suprimentos Industriais',
        justificativa: 'Lote complementar de serviços de embalagem e paletização para expedição da quinzena.',
        status: 'PENDENTE',
        versao: 1,
        solicitanteId: atores.solicitante.uid,
        solicitanteNome: atores.solicitante.nome,
        fluxoId: 'FLX-OPS-01',
        fluxoNome: 'Serviços & Manutenção Operacional',
        origemFluxo: 'CATEGORIA',
        etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
        totalEtapas: 2,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        quorumFluxo: 'DUPLO',
        aprovacoesEtapaAtual: [],
        slaHoras: 48,
        slaExpiraEm: isoDeslocado(agoraMs, 46),
        tetoMaximo: 50000,
        alertaDuplicidade: false,
        alertaFracionamento: true,
        suspiciousDuplicate: false,
        splitSuspected: true,
        alertaRisco: 'Possível fracionamento detectado: soma de R$ 19.400,00 em 30 dias na categoria SERVICOS_TERCEIROS (CC-402) excede a faixa base de R$ 15.000,00.',
        createdAt: criadaEm,
        updatedAt: agoraIso,
      },
      elos,
    });
  }

  return { regrasCatalogo, fluxos, solicitacoes };
}

function abortar(mensagem: string): never {
  console.error(`✖ [DEMO-RESET] ${mensagem}`);
  process.exit(1);
}

function usandoEmuladores(): boolean {
  return Boolean(process.env['FIRESTORE_EMULATOR_HOST'] && process.env['FIREBASE_AUTH_EMULATOR_HOST']);
}

function parseArgs(argv: string[]): { dryRun: boolean; tenantId: string; resetOrg: boolean } {
  const dryRun = argv.includes('--dry-run');
  const resetOrg = argv.includes('--reset-org');
  const tenantArg = argv.find((a) => a.startsWith('--tenant='));
  const tenantId = tenantArg ? tenantArg.split('=')[1].trim() : 'startop';
  if (!tenantId) {
    abortar('O valor de --tenant=<id> não pode ser vazio.');
  }
  return { dryRun, tenantId, resetOrg };
}

function validarAmbiente(): void {
  const firestoreEmulado = Boolean(process.env['FIRESTORE_EMULATOR_HOST']);
  const authEmulado = Boolean(process.env['FIREBASE_AUTH_EMULATOR_HOST']);
  if (firestoreEmulado !== authEmulado) {
    abortar('Defina os DOIS emuladores (FIRESTORE_EMULATOR_HOST e FIREBASE_AUTH_EMULATOR_HOST) ou nenhum.');
  }
  if (!process.env['FIREBASE_PROJECT_ID']) {
    abortar('FIREBASE_PROJECT_ID é obrigatório.');
  }
  if (!usandoEmuladores()) {
    if (process.env['DEMO_CONFIRMAR'] !== 'resetar-producao') {
      abortar('Este script limpa e reescreve dados no Firebase REAL. Confirme com DEMO_CONFIRMAR=resetar-producao.');
    }
    if (!process.env['FIREBASE_SERVICE_ACCOUNT_JSON'] && !process.env['GOOGLE_APPLICATION_CREDENTIALS']) {
      abortar('Informe a credencial: FIREBASE_SERVICE_ACCOUNT_JSON ou GOOGLE_APPLICATION_CREDENTIALS.');
    }
  }
}

function inicializarFirebase(): { auth: Auth; db: Firestore } {
  const bruto = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();
  let credencial;
  if (bruto && !usandoEmuladores()) {
    try {
      const json = JSON.parse(
        bruto.startsWith('{') ? bruto : Buffer.from(bruto, 'base64').toString('utf8'),
      ) as ServiceAccount;
      credencial = cert(json);
    } catch {
      abortar('FIREBASE_SERVICE_ACCOUNT_JSON inválida: esperado JSON da conta de serviço (puro ou base64).');
    }
  }
  const app =
    getApps()[0] ??
    initializeApp({
      projectId: process.env['FIREBASE_PROJECT_ID'],
      ...(credencial ? { credential: credencial } : {}),
    });
  return { auth: getAuth(app), db: getFirestore(app) };
}

/** Lê os UIDs reais já cadastrados no Firebase Auth do tenant (sem alterar senhas nem claims). */
async function resolverAtoresReais(auth: Auth, tenantId: string): Promise<AtoresDemo> {
  const atores: AtoresDemo = {
    solicitante: { ...ATORES_PADRAO.solicitante },
    gerente: { ...ATORES_PADRAO.gerente },
    diretor: { ...ATORES_PADRAO.diretor },
    cfo: { ...ATORES_PADRAO.cfo },
  };

  let nextPageToken: string | undefined;
  let diretorEncontrado = false;
  let cfoEncontrado = false;

  do {
    const page = await auth.listUsers(100, nextPageToken);
    for (const user of page.users) {
      const claims = (user.customClaims ?? {}) as Record<string, unknown>;
      if (claims['tenantId'] !== tenantId) continue;

      const role = String(claims['role'] ?? '');
      const nome = String(claims['name'] ?? user.displayName ?? role);
      const cargo = String(claims['jobTitle'] ?? claims['profissaoNome'] ?? '').toLowerCase();

      if (role === 'SOLICITANTE') {
        atores.solicitante = { uid: user.uid, nome };
      } else if (role === 'APROVADOR_N2' || role === 'APROVADOR_N1') {
        atores.gerente = { uid: user.uid, nome };
      } else if (role === 'DIRETOR_CFO' || role === 'ADMIN') {
        if (cargo.includes('cfo') || cargo.includes('financeir')) {
          atores.cfo = { uid: user.uid, nome };
          cfoEncontrado = true;
        } else if (!diretorEncontrado) {
          atores.diretor = { uid: user.uid, nome };
          diretorEncontrado = true;
        } else if (!cfoEncontrado) {
          atores.cfo = { uid: user.uid, nome };
          cfoEncontrado = true;
        }
      }
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);

  return atores;
}

async function contarDocumentosColecao(db: Firestore, caminho: string): Promise<number> {
  const refs = await db.collection(caminho).listDocuments();
  return refs.length;
}

async function garantirBaseOrganizacional(
  db: Firestore,
  tenantId: string,
  resetOrg: boolean,
  dryRun: boolean,
): Promise<{ criados: number; preservados: number }> {
  const agora = new Date().toISOString();
  const docs: Array<{ caminho: string; dados: Record<string, unknown> }> = [
    ...DEPARTAMENTOS_PADRAO.map((d) => ({
      caminho: `tenants/${tenantId}/cost_centers/${d.id}`,
      dados: {
        id: d.id,
        tenantId,
        code: d.code,
        name: d.name,
        monthlyBudget: d.monthlyBudget,
        department: d.name,
        managerName: 'Gerente Startop',
        color: d.color,
        active: true,
        isActive: true,
        createdAt: agora,
        updatedAt: agora,
      },
    })),
    ...FAIXAS_PADRAO.map((f) => ({
      caminho: `tenants/${tenantId}/approval_tiers/tier-${f.level.toLowerCase()}`,
      dados: {
        id: `tier-${f.level.toLowerCase()}`,
        tenantId,
        ...f,
        unlimited: f.maxAmount === null,
        requiredApprovals: 1,
        updatedAt: agora,
      },
    })),
  ];

  const refs = docs.map((d) => db.doc(d.caminho));
  const snaps = await db.getAll(...refs);

  let criados = 0;
  let preservados = 0;
  const batch = db.batch();

  snaps.forEach((snap, idx) => {
    if (!snap.exists || resetOrg) {
      if (!dryRun) {
        batch.set(refs[idx], docs[idx].dados);
      }
      criados++;
    } else {
      preservados++;
    }
  });

  if (!dryRun && criados > 0) {
    await batch.commit();
  }
  return { criados, preservados };
}

async function main(): Promise<void> {
  const { dryRun, tenantId, resetOrg } = parseArgs(process.argv.slice(2));
  validarAmbiente();

  const destino = usandoEmuladores() ? 'EMULADORES' : `PRODUÇÃO (${process.env['FIREBASE_PROJECT_ID']})`;
  console.log(`🧹 [DEMO-RESET] Destino: ${destino} | Tenant: ${tenantId}${dryRun ? ' | MODO DRY-RUN' : ''}`);

  const { auth, db } = inicializarFirebase();
  const atores = await resolverAtoresReais(auth, tenantId);
  console.log(
    `  Atores vinculados (Auth preservado): Solicitante=${atores.solicitante.uid}, Gerente=${atores.gerente.uid}, Diretor=${atores.diretor.uid}, CFO=${atores.cfo.uid}`,
  );

  // 1. Auto-verificação SHA-256 antes de tocar no banco
  const cenario = montarCenarioDemo(tenantId, atores);
  for (const sol of cenario.solicitacoes) {
    const check = verificarCadeiaDemo(sol.elos);
    if (!check.integra) {
      abortar(`Falha na auto-verificação SHA-256 de ${sol.id}: ${check.motivo}`);
    }
  }
  console.log(`  Auto-verificação SHA-256: ${cenario.solicitacoes.length}/${cenario.solicitacoes.length} trilhas 100% íntegras.`);

  // 2. Contagem / Limpeza recursiva das coleções operacionais
  for (const colecao of COLECOES_OPERACIONAIS) {
    const caminho = `tenants/${tenantId}/${colecao}`;
    const qtd = await contarDocumentosColecao(db, caminho);
    if (dryRun) {
      console.log(`  [dry-run] Removeria ${qtd} doc(s) em ${caminho} (recursivo)`);
    } else if (qtd > 0) {
      await db.recursiveDelete(db.collection(caminho));
      console.log(`  - Removidos ${qtd} doc(s) em ${caminho} (incluindo subcoleções)`);
    } else {
      console.log(`  = ${caminho} já estava vazia`);
    }
  }

  // 3. Garantir centros de custo e faixas base (sem sobrescrever se já existirem)
  const baseOrg = await garantirBaseOrganizacional(db, tenantId, resetOrg, dryRun);
  console.log(
    `  Base organizacional (cost_centers/approval_tiers): ${baseOrg.criados} ${dryRun ? 'seria(m) criado(s)' : 'criado(s)'}, ${baseOrg.preservados} preservado(s).`,
  );

  // 4. Escrita do cenário de demonstração
  const totalElos = cenario.solicitacoes.reduce((acc, s) => acc + s.elos.length, 0);
  if (dryRun) {
    console.log(
      `  [dry-run] Semearia ${cenario.regrasCatalogo.length} regras, ${cenario.fluxos.length} fluxos, ${cenario.solicitacoes.length} solicitações e ${totalElos} elos SHA-256.`,
    );
    console.log('✔ [DEMO-RESET] Dry-run concluído. Nenhuma alteração foi gravada.');
    return;
  }

  const batch = db.batch();
  for (const regra of cenario.regrasCatalogo) {
    batch.set(db.doc(`tenants/${tenantId}/rules_catalog/${regra.id}`), regra);
  }
  for (const fluxo of cenario.fluxos) {
    batch.set(db.doc(`tenants/${tenantId}/workflows/${fluxo.id}`), fluxo);
  }
  for (const sol of cenario.solicitacoes) {
    batch.set(db.doc(`tenants/${tenantId}/requests/${sol.id}`), sol.documento);
    for (const elo of sol.elos) {
      batch.set(
        db.doc(`tenants/${tenantId}/requests/${sol.id}/audit_blocks/${elo.sequencia}`),
        elo,
      );
    }
  }
  await batch.commit();

  console.log(
    `  + Semeados: ${cenario.regrasCatalogo.length} regras, ${cenario.fluxos.length} fluxos, ${cenario.solicitacoes.length} solicitações e ${totalElos} elos SHA-256.`,
  );
  console.log('✔ [DEMO-RESET] Concluído! Ambiente pronto para a apresentação.');
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((erro: unknown) => {
      const codigo = (erro as { code?: string }).code ?? (erro instanceof Error ? erro.name : 'erro');
      console.error(`✖ [DEMO-RESET] Falhou (${codigo}).`);
      process.exit(1);
    });
}
