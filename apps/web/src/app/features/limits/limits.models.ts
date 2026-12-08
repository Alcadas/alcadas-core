import { FaixaRegraAlcada } from '@alcadas-core/models';

export type NodeType = 'TRIGGER' | 'CONDITION_VALUE' | 'APPROVER' | 'RISK_CHECK' | 'SLA_TIMER' | 'TERMINAL';

export interface WorkflowNode {
  id: string;
  type: NodeType;
  title: string;
  subtitle: string;
  tag: string;
  tagColor: string;
  icon: string;
  isNew?: boolean; // Indica se é uma regra recém-criada (borda dashed)
  // Configurações específicas
  config: {
    // Para Condição de Valor
    operator?: '<' | '<=' | '>' | '>=' | 'ENTRE';
    valueMin?: number;
    valueMax?: number;
    currency?: string;
    // Para Aprovadores
    approverRole?: 'COORDENADOR' | 'GERENTE' | 'DIRETOR' | 'CFO' | 'CONSELHO';
    quorum?: 'UNICO' | 'DUPLO' | 'UNANIME';
    enforceSod?: boolean; // Segregação de Funções estrita
    // Para SLA
    slaHours?: number;
    escalateTo?: string;
    // Para Risco
    riskWindowDays?: number;
    checkDuplicate?: boolean;
    checkSplit?: boolean;
    // Para Triggers
    costCenter?: string;
    category?: string;
    /** Vínculo vivo com a regra reutilizável do catálogo. */
    regraCatalogoId?: string;
  };
}

export interface RuleTemplateItem {
  id?: string;
  type: NodeType;
  title: string;
  description: string;
  icon: string;
  badge: string;
  badgeColor: string;
  category?: 'STANDARD' | 'CUSTOM';
  creationMethod?: 'STANDARD' | 'DOCUMENT' | 'AI_PROMPT' | 'MANUAL';
  createdBy?: string;
  createdAt?: string;
  usageCount?: number;
  defaultConfig: WorkflowNode['config'];
}

// Modelos para o Gerenciamento de Alçadas (Minhas Alçadas)
export type LimitRuleStatus = 'ACTIVE' | 'DRAFT' | 'COMPLETED' | 'INACTIVE';

export interface LimitStep {
  name: string;
  status: 'completed' | 'active' | 'pending' | 'rejected';
  icon?: string;
}

export interface LimitRuleItem {
  id: string;
  title: string;
  department: string;
  assignedTo: string;
  employmentType?: string;
  locationOrCenter: string;
  channelOrOrigin: string;
  status: LimitRuleStatus;
  statusLabel: string;
  ceilingAmount: number;
  quorumLabel: string;
  slaHours: number;
  sodEnforced: boolean;
  createdAt: string;
  updatedAt?: string;
  accentColor: string;
  steps: LimitStep[];
  currentStepLabel?: string;
  /** Identificador do modelo de regra de alçada original (#69). */
  modeloId?: string;
  /** Faixas de valores e alçadas configuradas no modelo (#69). */
  faixas?: FaixaRegraAlcada[];
  /** Pipeline completo de nós persistido no editor de fluxos (#69). */
  nodes?: WorkflowNode[];
  /** Empresa/unidade do fluxo. */
  company?: string;
  /** Categoria / finalidade do fluxo. */
  category?: string;
}
