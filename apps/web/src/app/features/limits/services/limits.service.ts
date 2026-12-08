import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, throwError } from 'rxjs';
import {
  DEPARTAMENTO_TODOS,
  FaixaRegraAlcada,
  MODELOS_REGRAS_ALCADA,
  ModeloRegraAlcada,
  QuorumRegra,
  RespostasQuestionario,
  ehDepartamentoTodos,
  gerarFaixasDoQuestionario,
  gerarNosDoQuestionario,
  normalizarCategoriaFluxo,
  normalizarDepartamentoFluxo,
} from '@alcadas-core/models';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG } from '../../../core/config/app-config';
import { SettingsService } from '../../settings/services/settings.service';
import { OrganizationDepartment } from '../../settings/models/organization.model';
import { LimitRuleItem, LimitRuleStatus, RuleTemplateItem, WorkflowNode } from '../limits.models';
import {
  calculateCeilingFromNodes,
  extractStepsFromNodes,
  mapModeloToLimitRule,
} from './limits-workflow.utils';

export const STORAGE_KEY_WORKFLOWS = 'alcadas.workflows.v1';

export function chaveStorageWorkflows(tenantId?: string | null): string {
  const limpo = (tenantId ?? '').trim();
  return limpo ? `${STORAGE_KEY_WORKFLOWS}.${limpo}` : STORAGE_KEY_WORKFLOWS;
}

export function lerWorkflowsDoStorage(tenantId?: string | null): LimitRuleItem[] | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(chaveStorageWorkflows(tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function salvarWorkflowsNoStorage(
  workflows: LimitRuleItem[],
  tenantId?: string | null,
): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(chaveStorageWorkflows(tenantId), JSON.stringify(workflows));
  } catch {
    // ignora se localStorage estiver inacessível
  }
}

@Injectable({
  providedIn: 'root',
})
export class LimitsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly authService = inject(AuthService, { optional: true });
  private readonly settingsService = inject(SettingsService, { optional: true });
  private readonly apiBaseUrl = inject(APP_CONFIG, { optional: true })?.apiBaseUrl ?? '/api';
  private pendingSaves = 0;
  private persistEpoch = 0;
  // Modelos de mercado pré-definidos (#69 / CP2)
  readonly marketModels = MODELOS_REGRAS_ALCADA;

  // Catálogo Central de Modelos de Regras (Padrões + Customizadas)
  readonly ruleTemplatesState = signal<RuleTemplateItem[]>([
    {
      type: 'CONDITION_VALUE',
      title: 'Teto de Valor (<, >, =)',
      description: 'Define limites monetários para disparar alçada ou escalonar aprovação.',
      icon: 'calculate',
      badge: 'Regra de Teto',
      badgeColor: '#644EF3',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 14,
      defaultConfig: {
        operator: '<=',
        valueMin: 0,
        valueMax: 15000,
        currency: 'BRL',
      },
    },
    {
      type: 'APPROVER',
      title: 'Aprovador Único',
      description: 'Exige assinatura individual de um cargo ou hierarquia específica.',
      icon: 'person_check',
      badge: '1 Assinatura',
      badgeColor: '#10B981',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 22,
      defaultConfig: {
        approverRole: 'GERENTE',
        quorum: 'UNICO',
        enforceSod: true,
      },
    },
    {
      type: 'APPROVER',
      title: 'Dupla Aprovação (2 Pessoas)',
      description: 'Exige duas assinaturas mútuas independentes para liberação.',
      icon: 'group',
      badge: 'Quórum Duplo',
      badgeColor: '#8B5CF6',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 9,
      defaultConfig: {
        approverRole: 'DIRETOR',
        quorum: 'DUPLO',
        enforceSod: true,
      },
    },
    {
      type: 'SLA_TIMER',
      title: 'Tempo / SLA de Resposta',
      description: 'Estipula tempo máximo de espera antes de escalonar automaticamente.',
      icon: 'schedule',
      badge: 'SLA 48h',
      badgeColor: '#F59E0B',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 18,
      defaultConfig: {
        slaHours: 48,
        escalateTo: 'SUPERIOR_DIRETO',
      },
    },
    {
      type: 'RISK_CHECK',
      title: 'Anti-Fracionamento & SoD',
      description: 'Bloqueio estrito de autoaprovação e checagem de janelas móveis de 30 dias.',
      icon: 'security',
      badge: 'Motor de Risco',
      badgeColor: '#EC4899',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 26,
      defaultConfig: {
        riskWindowDays: 30,
        checkDuplicate: true,
        checkSplit: true,
      },
    },
    {
      type: 'TRIGGER',
      title: 'Gatilho de Centro de Custo',
      description: 'Aplica a alçada quando a despesa estiver associada a um departamento.',
      icon: 'account_tree',
      badge: 'Gatilho de Entrada',
      badgeColor: '#3B82F6',
      category: 'STANDARD',
      creationMethod: 'STANDARD',
      createdBy: 'Sistema Nativo',
      createdAt: 'Padrão do Sistema',
      usageCount: 30,
      defaultConfig: {
        costCenter: 'CC-104 - TI e Infra',
        category: 'Hardware & Equipamentos',
      },
    },
    // Regras Personalizadas (Exemplos criados pelos 3 caminhos)
    {
      type: 'APPROVER',
      title: 'Parecer Jurídico & Compliance > R$ 100k',
      description: 'Exige chancela prévia do corpo jurídico corporativo antes do envio ao CFO.',
      icon: 'gavel',
      badge: 'Chancela Jurídica',
      badgeColor: '#8B5CF6',
      category: 'CUSTOM',
      creationMethod: 'AI_PROMPT',
      createdBy: 'Gerado via Assistente IA',
      createdAt: 'Ontem às 16:40',
      usageCount: 3,
      defaultConfig: {
        approverRole: 'DIRETOR',
        quorum: 'UNICO',
        enforceSod: true,
      },
    },
    {
      type: 'CONDITION_VALUE',
      title: 'Teto Emergencial TI (Até R$ 50.000)',
      description: 'Despesas emergenciais de infraestrutura com aprovação imediata do CTO.',
      icon: 'bolt',
      badge: 'Emergência Cloud',
      badgeColor: '#EC4899',
      category: 'CUSTOM',
      creationMethod: 'DOCUMENT',
      createdBy: 'Importado de Politica_TI_2026.docx',
      createdAt: '18 Out 2026',
      usageCount: 5,
      defaultConfig: {
        operator: '<=',
        valueMin: 0,
        valueMax: 50000,
        currency: 'BRL',
      },
    },
    {
      type: 'SLA_TIMER',
      title: 'SLA Crítico Fast-Track (12 Horas)',
      description: 'Prazo limite reduzido para compras de matérias-primas críticas.',
      icon: 'timer',
      badge: 'Fast-Track 12h',
      badgeColor: '#F59E0B',
      category: 'CUSTOM',
      creationMethod: 'MANUAL',
      createdBy: 'Criado Manualmente por Admin',
      createdAt: '10 Out 2026',
      usageCount: 2,
      defaultConfig: {
        slaHours: 12,
        escalateTo: 'SUPERIOR_DIRETO',
      },
    },
  ]);

  readonly persistError = signal<string | null>(null);

  private currentTenantId(): string | null {
    return this.authService?.currentUser?.()?.tenantId ?? null;
  }

  private customRulesCatalogPayload(): RuleTemplateItem[] {
    return this.ruleTemplatesState().filter((r) => r.category === 'CUSTOM');
  }

  addRuleTemplate(template: RuleTemplateItem): void {
    const withId: RuleTemplateItem = {
      ...template,
      id: template.id || `rule-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    };
    this.ruleTemplatesState.update((list) => [withId, ...list]);
    this.persistWorkflowsToBackend(this.customRulesCatalogPayload());
  }

  /**
   * Atualiza uma regra reutilizável e propaga os novos parâmetros para todos os fluxos vinculados
   * via `regraCatalogoId` (ou título original em nós legados), recalculando teto e etapas.
   */
  updateRuleTemplate(
    originalTitle: string,
    updated: RuleTemplateItem,
  ): { updatedFlowsCount: number } {
    const existing = this.ruleTemplatesState().find((t) => t.title === originalTitle);
    const stableId = existing?.id || updated.id || originalTitle;
    const mergedRule: RuleTemplateItem = { ...updated, id: stableId };

    this.ruleTemplatesState.update((list) =>
      list.map((t) => (t.title === originalTitle ? mergedRule : t)),
    );

    const matchKeys = new Set(
      [stableId, existing?.id, originalTitle].filter((k): k is string => Boolean(k)),
    );
    let updatedFlowsCount = 0;

    this.rulesState.update((workflows) =>
      workflows.map((wf) => {
        if (!Array.isArray(wf.nodes) || wf.nodes.length === 0) return wf;
        let touched = false;

        const nextNodes = wf.nodes.map((node) => {
          const refId = node.config?.regraCatalogoId;
          const matches =
            (refId && matchKeys.has(refId)) ||
            (node.type === mergedRule.type && node.title === originalTitle);
          if (!matches) return node;

          touched = true;
          return {
            ...node,
            title: mergedRule.title,
            subtitle: mergedRule.description,
            tag: mergedRule.badge,
            tagColor: mergedRule.badgeColor,
            icon: mergedRule.icon,
            config: {
              ...node.config,
              ...mergedRule.defaultConfig,
              regraCatalogoId: stableId,
            },
          };
        });

        if (!touched) return wf;
        updatedFlowsCount++;
        return {
          ...wf,
          nodes: nextNodes,
          ceilingAmount: calculateCeilingFromNodes(nextNodes) || wf.ceilingAmount,
          steps: extractStepsFromNodes(nextNodes),
        };
      }),
    );

    this.persistWorkflowsToBackend(this.customRulesCatalogPayload());
    return { updatedFlowsCount };
  }

  deleteRuleTemplate(title: string): void {
    const target = this.ruleTemplatesState().find((t) => t.title === title);
    this.ruleTemplatesState.update((list) => list.filter((t) => t.title !== title));
    this.persistWorkflowsToBackend(this.customRulesCatalogPayload());
    if (target?.id && this.http && this.authService?.isAuthenticated?.()) {
      this.http
        .delete(`${this.apiBaseUrl}/organizacao/regras/${encodeURIComponent(target.id)}`)
        .subscribe({ error: () => undefined });
    }
  }

  getFlowsUsingRule(
    ruleTitle: string,
    ruleId?: string,
  ): Array<{ id: string; title: string; status: LimitRuleStatus }> {
    const norm = ruleTitle.trim().toLowerCase();
    if (!norm && !ruleId) return [];
    return this.rulesState()
      .filter((wf) =>
        (wf.nodes ?? []).some(
          (n) =>
            (ruleId && n.config?.regraCatalogoId === ruleId) ||
            n.config?.regraCatalogoId === ruleTitle ||
            (norm && n.title.toLowerCase().includes(norm)),
        ),
      )
      .map((wf) => ({ id: wf.id, title: wf.title, status: wf.status }));
  }

  countFlowsUsingRule(ruleTitle: string, ruleId?: string): number {
    return this.getFlowsUsingRule(ruleTitle, ruleId).length;
  }

  // Lista central de regras de alçada (inicia com fluxos salvos em storage ou padrão e sincroniza do Firestore via API)
  private readonly rulesState = signal<LimitRuleItem[]>(
    lerWorkflowsDoStorage(this.currentTenantId()) ?? this.getInitialSeedRules(),
  );

  readonly allRules = this.rulesState.asReadonly();

  // Filtros ativos
  readonly activeTab = signal<string>('all');
  readonly searchQuery = signal<string>('');

  readonly departments = computed(
    () => this.settingsService?.organization().departments ?? [],
  );

  /**
   * Retorna apenas os departamentos da organização ativa (isolamento por tenant — RNF07)
   * que estão efetivamente associados à unidade/filial informada (modelagem N:N — Issue #110).
   */
  getDepartmentsByUnit(unit?: string | null): OrganizationDepartment[] {
    const allDepts = this.departments();
    const trimmed = (unit ?? '').trim();
    if (!trimmed || trimmed === 'Todas as Unidades (Global)') {
      return allDepts;
    }

    return allDepts.filter((dept) => {
      const associatedUnits =
        Array.isArray(dept.units) && dept.units.length > 0
          ? dept.units
          : ['Matriz Corporativa SP'];
      return (
        associatedUnits.includes(trimmed) ||
        associatedUnits.includes('Todas as Unidades (Global)')
      );
    });
  }

  private getInitialSeedRules(): LimitRuleItem[] {
    const tiModel = MODELOS_REGRAS_ALCADA.find((m) => m.id === 'aquisicao-equipamentos-ti');
    const opsModel = MODELOS_REGRAS_ALCADA.find((m) => m.id === 'reembolso-despesas-operacionais');
    const finModel = MODELOS_REGRAS_ALCADA.find((m) => m.id === 'fornecedores-servicos-recorrentes');

    const seeds: LimitRuleItem[] = [];

    if (tiModel) {
      seeds.push(
        mapModeloToLimitRule(tiModel, {
          id: 'ALC-104',
          nome: 'Aquisição de Equipamentos de TI & Hardware',
          centroCusto: 'CC-TI-01 · Tecnologia & Infraestrutura',
          department: 'TI & Engenharia',
          status: 'ACTIVE',
          category: 'EQUIPAMENTOS',
          faixas: [
            { id: 'f1', valorMinimo: 0, valorMaximo: 15000, papelAprovador: 'GERENTE', aprovacaoTecnica: true },
            { id: 'f2', valorMinimo: 15000.01, valorMaximo: null, papelAprovador: 'DIRETOR', aprovacaoTecnica: true },
          ],
        }),
      );
    }

    if (opsModel) {
      seeds.push(
        mapModeloToLimitRule(opsModel, {
          id: 'ALC-102',
          nome: 'Despesas e Insumos Operacionais',
          centroCusto: 'CC-CENTRO · Clínica Centro',
          department: 'Operações',
          status: 'ACTIVE',
          category: 'SERVICOS_TERCEIROS',
        }),
      );
    }

    if (finModel) {
      seeds.push(
        mapModeloToLimitRule(finModel, {
          id: 'ALC-103',
          nome: 'Suprimentos e Material Administrativo',
          centroCusto: 'CC-FIN-02 · Controladoria & Finanças',
          department: 'Financeiro',
          status: 'ACTIVE',
          category: 'MATERIAL_ESCRITORIO',
        }),
      );
    }

    return seeds;
  }

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === chaveStorageWorkflows(this.currentTenantId()) && event.newValue) {
          try {
            const parsed = JSON.parse(event.newValue);
            if (Array.isArray(parsed)) {
              this.rulesState.set(parsed);
            }
          } catch {
            // ignora erro de parse
          }
        }
      });
    }
    this.loadFromBackend();
  }

  /**
   * Carrega fluxos e regras do Firestore via API (/api/organizacao/fluxos).
   */
  readonly loadError = signal<string | null>(null);
  private loadSequence = 0;

  loadFromBackend(onRulesCatalogLoaded?: (catalog: unknown[]) => void): void {
    if (!this.http || !this.authService?.isAuthenticated?.()) return;
    const tenantId = this.currentTenantId();
    const requestEpoch = this.persistEpoch;
    const sequence = ++this.loadSequence;
    this.loadError.set(null);
    this.http
      .get<{ workflows?: LimitRuleItem[]; rulesCatalog?: unknown[] }>(
        `${this.apiBaseUrl}/organizacao/fluxos`,
      )
      .subscribe({
        next: (res) => {
          if (tenantId !== this.currentTenantId() || sequence !== this.loadSequence) return;
          if (Array.isArray(res?.workflows) && this.pendingSaves === 0 && requestEpoch === this.persistEpoch) {
            const stored = lerWorkflowsDoStorage(tenantId);
            if (res.workflows.length > 0) {
              this.rulesState.set(res.workflows);
              salvarWorkflowsNoStorage(res.workflows, tenantId);
            } else if (stored && stored.length === 0) {
              this.rulesState.set([]);
            }
          }
          if (Array.isArray(res?.rulesCatalog)) {
            const customRemotas = res.rulesCatalog.filter(
              (item): item is RuleTemplateItem =>
                Boolean(item && typeof item === 'object' && 'title' in item && 'type' in item),
            );
            if (customRemotas.length > 0) {
              this.ruleTemplatesState.update((atual) => {
                const padroes = atual.filter((r) => r.category !== 'CUSTOM');
                const vistos = new Set<string>();
                const customUnicas: RuleTemplateItem[] = [];
                for (const item of customRemotas) {
                  const chave = (item.id || item.title).toLowerCase();
                  if (vistos.has(chave)) continue;
                  vistos.add(chave);
                  customUnicas.push({ ...item, category: 'CUSTOM' });
                }
                return [...customUnicas, ...padroes];
              });
            }
            if (onRulesCatalogLoaded) {
              onRulesCatalogLoaded(res.rulesCatalog);
            }
          }
        },
        error: () => {
          if (tenantId === this.currentTenantId() && sequence === this.loadSequence) {
            this.loadError.set('Não foi possível carregar os fluxos e modelos de regra.');
          }
        },
      });
  }

  persistWorkflowsToBackend(rulesCatalog?: unknown[], rollbackSnapshot?: LimitRuleItem[]): void {
    const tenantId = this.currentTenantId();
    salvarWorkflowsNoStorage(this.rulesState(), tenantId);
    if (!this.http || !this.authService?.isAuthenticated?.()) return;
    this.persistError.set(null);
    this.pendingSaves++;
    this.persistEpoch++;
    this.http
      .put(`${this.apiBaseUrl}/organizacao/fluxos`, {
        workflows: this.rulesState(),
        ...(rulesCatalog ? { rulesCatalog } : {}),
      })
      .pipe(
        finalize(() => {
          this.pendingSaves = Math.max(0, this.pendingSaves - 1);
        }),
      )
      .subscribe({
        error: (err: unknown) => {
          const msg = this.extrairMensagemErro(err);
          this.persistError.set(msg);
          if (rollbackSnapshot) {
            this.rulesState.set(rollbackSnapshot);
            salvarWorkflowsNoStorage(rollbackSnapshot, tenantId);
          }
        },
      });
  }

  private extrairMensagemErro(err: unknown): string {
    const raw = (err as { error?: { message?: string | string[] }; message?: string })?.error?.message;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.join(' ');
    }
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
    return (
      (err as { message?: string })?.message ||
      'Não foi possível sincronizar os fluxos com o servidor.'
    );
  }

  /**
   * Persiste uma única regra do catálogo (coleção rules_catalog no Firestore) e
   * devolve o Observable para a tela dar feedback de sucesso/erro (#69).
   */
  saveRuleCatalogEntry(rule: unknown): Observable<{ savedWorkflows: number; savedRules: number }> {
    if (!this.http) {
      return throwError(() => new Error('HttpClient indisponível.'));
    }
    return this.http.put<{ savedWorkflows: number; savedRules: number }>(
      `${this.apiBaseUrl}/organizacao/fluxos`,
      { rulesCatalog: [rule] },
    );
  }

  // Lista filtrada e reativa
  readonly filteredRules = computed(() => {
    
    const rules = this.rulesState();
    const tab = this.activeTab();
    const query = this.searchQuery().trim().toLowerCase();

    return rules.filter((rule) => {
      // Filtro por Tab
      if (tab === 'active' && rule.status !== 'ACTIVE') return false;
      if (tab === 'draft' && rule.status !== 'DRAFT') return false;
      if (tab === 'completed' && rule.status !== 'COMPLETED') return false;
      if (tab === 'ti' && !rule.department.toLowerCase().includes('tecnologia')) return false;

      // Filtro por Busca de Texto
      if (!query) return true;
      return (
        rule.title.toLowerCase().includes(query) ||
        rule.id.toLowerCase().includes(query) ||
        rule.department.toLowerCase().includes(query) ||
        rule.assignedTo.toLowerCase().includes(query)
      );
    });
  });

  // Métodos de consulta e alteração
  getRuleById(id: string): LimitRuleItem | undefined {
    return this.rulesState().find((r) => r.id === id);
  }

  deleteRule(id: string): void {
    this.rulesState.update((list) => list.filter((r) => r.id !== id));
    salvarWorkflowsNoStorage(this.rulesState(), this.currentTenantId());
    this.persistWorkflowsToBackend();
    if (this.http && this.authService?.isAuthenticated?.()) {
      this.http
        .delete(`${this.apiBaseUrl}/organizacao/fluxos/${encodeURIComponent(id)}`)
        .subscribe({ error: () => undefined });
    }
  }

  duplicateRule(id: string): LimitRuleItem | undefined {
    const original = this.getRuleById(id);
    if (!original) return undefined;

    const newId = `ALC-${Math.floor(1000 + Math.random() * 9000)}`;
    const copy: LimitRuleItem = {
      ...original,
      id: newId,
      title: `${original.title} (Cópia)`,
      status: 'DRAFT',
      statusLabel: 'Rascunho',
      createdAt: 'Hoje',
      updatedAt: new Date().toISOString(),
      currentStepLabel: 'Em Revisão',
      steps: original.steps.map((s) => ({ ...s, status: 'pending' })),
    };

    this.rulesState.update((list) => [copy, ...list]);
    this.persistWorkflowsToBackend();
    return copy;
  }

  updateRule(id: string, partial: Partial<LimitRuleItem>): LimitRuleItem | undefined {
    let updated: LimitRuleItem | undefined;
    this.rulesState.update((list) =>
      list.map((r) => {
        if (r.id === id) {
          updated = { ...r, ...partial, updatedAt: new Date().toISOString() };
          return updated;
        }
        return r;
      }),
    );
    if (updated) {
      this.persistWorkflowsToBackend();
    }
    return updated;
  }

  /**
   * Verifica se já existe um fluxo ATIVO com a mesma categoria e o mesmo departamento.
   */
  hasActiveConflict(
    categoria: string | null | undefined,
    departamento: string | null | undefined,
    ignoreRuleId?: string | null,
  ): LimitRuleItem | null {
    const catNorm = normalizarCategoriaFluxo(categoria);
    const depNorm = normalizarDepartamentoFluxo(departamento);
    if (!catNorm || !depNorm) return null;

    return (
      this.rulesState().find((rule) => {
        if (rule.status !== 'ACTIVE') return false;
        if (ignoreRuleId && rule.id === ignoreRuleId) return false;
        return (
          normalizarCategoriaFluxo(rule.category) === catNorm &&
          normalizarDepartamentoFluxo(rule.department) === depNorm
        );
      }) ?? null
    );
  }

  /**
   * Alterna rapidamente um fluxo entre Ativo e Rascunho, bloqueando ativação em caso de conflito.
   */
  toggleRuleStatus(ruleId: string): { ok: boolean; error?: string; rule?: LimitRuleItem } {
    const target = this.getRuleById(ruleId);
    if (!target) {
      return { ok: false, error: 'Fluxo não encontrado.' };
    }

    if (target.status === 'ACTIVE') {
      const updated = this.updateRule(ruleId, {
        status: 'DRAFT',
        statusLabel: 'Rascunho',
        currentStepLabel: 'Rascunho',
      });
      return { ok: true, rule: updated };
    }

    const conflict = this.hasActiveConflict(target.category, target.department, target.id);
    if (conflict) {
      return {
        ok: false,
        error: `Já existe um fluxo ativo ("${conflict.title}") para esta categoria e departamento. Desative-o antes de ativar "${target.title}".`,
      };
    }

    const updated = this.updateRule(ruleId, {
      status: 'ACTIVE',
      statusLabel: 'Ativo',
      currentStepLabel: 'Esteira Ativa',
    });
    return { ok: true, rule: updated };
  }

  /**
   * Cria um fluxo completo (com nós e faixas gerados deterministicamente) a partir do questionário.
   */
  createFlowFromQuestionnaire(
    respostas: RespostasQuestionario,
    ativar = true,
  ): LimitRuleItem {
    const newId = `ALC-${Math.floor(1000 + Math.random() * 9000)}`;
    const categoriaNorm = normalizarCategoriaFluxo(respostas.categoria) ?? respostas.categoria;
    const departamento = ehDepartamentoTodos(respostas.departamento)
      ? DEPARTAMENTO_TODOS
      : respostas.departamento.trim();
    const departamentoLabel = ehDepartamentoTodos(departamento)
      ? 'Todos os Departamentos'
      : departamento;

    const nodes = gerarNosDoQuestionario(respostas, this.ruleTemplatesState());
    const faixas = gerarFaixasDoQuestionario(respostas);
    const steps = extractStepsFromNodes(nodes);
    const ceiling = calculateCeilingFromNodes(nodes);
    const status: LimitRuleStatus = ativar ? 'ACTIVE' : 'DRAFT';

    const newRule: LimitRuleItem = {
      id: newId,
      title: respostas.nome.trim(),
      department: departamento,
      assignedTo: `Gestores de ${departamentoLabel}`,
      employmentType: 'Despesas Corporativas',
      locationOrCenter: departamentoLabel,
      channelOrOrigin: 'Questionário de Alçada',
      status,
      statusLabel: status === 'ACTIVE' ? 'Ativo' : 'Rascunho',
      ceilingAmount: ceiling,
      quorumLabel: respostas.duplaAprovacao ? 'Quórum Duplo' : '1 Aprovador',
      slaHours: respostas.temSla && respostas.slaHoras ? respostas.slaHoras : 24,
      sodEnforced: respostas.antiFracionamento,
      createdAt: 'Hoje',
      accentColor: '#644EF3',
      steps,
      currentStepLabel: status === 'ACTIVE' ? 'Esteira Ativa' : 'Rascunho',
      faixas,
      nodes,
      company: 'Todas as Unidades (Global)',
      category: categoriaNorm,
    };

    this.rulesState.update((list) => [newRule, ...list]);
    this.persistWorkflowsToBackend();
    return newRule;
  }

  createRuleFromModelo(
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
      status?: LimitRuleStatus;
    },
  ): LimitRuleItem {
    const newRule = { ...mapModeloToLimitRule(modelo, overrides), updatedAt: new Date().toISOString() };
    this.rulesState.update((list) => [newRule, ...list]);
    this.persistWorkflowsToBackend();
    return newRule;
  }

  saveWorkflow(
    ruleId: string,
    workflowData: {
      title: string;
      department: string;
      company?: string;
      category?: string;
      status: LimitRuleStatus;
      ceilingAmount?: number;
      nodes: WorkflowNode[];
      faixas?: FaixaRegraAlcada[];
    },
  ): LimitRuleItem {
    const { saved, previousSnapshot } = this.aplicarWorkflowLocal(ruleId, workflowData);
    this.persistWorkflowsToBackend(undefined, previousSnapshot);
    return saved;
  }

  /**
   * Salva o fluxo e aguarda a confirmação do backend (`PUT /organizacao/fluxos`).
   * Em caso de erro HTTP (400/409/rede), reverte o estado local e propaga a mensagem da API.
   */
  saveWorkflowWithFeedback(
    ruleId: string,
    workflowData: {
      title: string;
      department: string;
      company?: string;
      category?: string;
      status: LimitRuleStatus;
      ceilingAmount?: number;
      nodes: WorkflowNode[];
      faixas?: FaixaRegraAlcada[];
    },
  ): Observable<LimitRuleItem> {
    const { saved, previousSnapshot } = this.aplicarWorkflowLocal(ruleId, workflowData);
    const tenantId = this.currentTenantId();
    salvarWorkflowsNoStorage(this.rulesState(), tenantId);

    if (!this.http || !this.authService?.isAuthenticated?.()) {
      return of(saved);
    }

    this.persistError.set(null);
    this.pendingSaves++;
    this.persistEpoch++;

    return this.http
      .put(`${this.apiBaseUrl}/organizacao/fluxos`, {
        workflows: this.rulesState(),
      })
      .pipe(
        map(() => saved),
        catchError((err: unknown) => {
          const msg = this.extrairMensagemErro(err);
          this.persistError.set(msg);
          this.rulesState.set(previousSnapshot);
          salvarWorkflowsNoStorage(previousSnapshot, tenantId);
          return throwError(() => new Error(msg));
        }),
        finalize(() => {
          this.pendingSaves = Math.max(0, this.pendingSaves - 1);
        }),
      );
  }

  private aplicarWorkflowLocal(
    ruleId: string,
    workflowData: {
      title: string;
      department: string;
      company?: string;
      category?: string;
      status: LimitRuleStatus;
      ceilingAmount?: number;
      nodes: WorkflowNode[];
      faixas?: FaixaRegraAlcada[];
    },
  ): { saved: LimitRuleItem; previousSnapshot: LimitRuleItem[] } {
    const previousSnapshot = this.rulesState();
    const existing = this.getRuleById(ruleId);
    const steps = extractStepsFromNodes(workflowData.nodes);
    const ceiling =
      typeof workflowData.ceilingAmount === 'number' && workflowData.ceilingAmount > 0
        ? workflowData.ceilingAmount
        : calculateCeilingFromNodes(workflowData.nodes);
    const statusLabel =
      workflowData.status === 'ACTIVE'
        ? 'Ativo'
        : workflowData.status === 'COMPLETED'
          ? 'Homologado'
          : 'Rascunho';

    if (existing) {
      let updated: LimitRuleItem | undefined;
      this.rulesState.update((list) =>
        list.map((r) => {
          if (r.id === ruleId) {
            updated = {
              ...r,
              title: workflowData.title,
              department: workflowData.department,
              company: workflowData.company,
              category: workflowData.category,
              status: workflowData.status,
              statusLabel,
              ceilingAmount: ceiling,
              nodes: workflowData.nodes,
              steps,
              ...(workflowData.faixas ? { faixas: workflowData.faixas } : {}),
            };
            return updated;
          }
          return r;
        }),
      );
      return { saved: updated || existing, previousSnapshot };
    }

    const newRule: LimitRuleItem = {
      id: ruleId,
      title: workflowData.title,
      department: workflowData.department,
      assignedTo: `Gestores de ${workflowData.department}`,
      employmentType: 'Despesas Corporativas',
      locationOrCenter: workflowData.company || `${workflowData.department} · Matriz`,
      channelOrOrigin: 'Portal Web',
      status: workflowData.status,
      statusLabel,
      ceilingAmount: ceiling,
      quorumLabel: '1 Aprovador',
      slaHours: 24,
      sodEnforced: true,
      createdAt: 'Hoje',
      updatedAt: new Date().toISOString(),
      accentColor: '#644EF3',
      steps,
      currentStepLabel: 'Esteira Configurada',
      nodes: workflowData.nodes,
      company: workflowData.company,
      category: workflowData.category,
      ...(workflowData.faixas ? { faixas: workflowData.faixas } : {}),
    };

    this.rulesState.update((list) => [newRule, ...list]);
    return { saved: newRule, previousSnapshot };
  }

  createRule(partial: Partial<LimitRuleItem>): LimitRuleItem {
    const newId = partial.id || `ALC-${Math.floor(1000 + Math.random() * 9000)}`;
    const statusVal = partial.status || 'DRAFT';
    const newRule: LimitRuleItem = {
      id: newId,
      title: partial.title || 'Nova Regra de Alçada',
      department: partial.department || 'Geral',
      assignedTo: partial.assignedTo || 'Atribuído a Gestor',
      employmentType: partial.employmentType || 'Despesas Corporativas',
      locationOrCenter: partial.locationOrCenter || 'CC-Geral · Matriz',
      channelOrOrigin: partial.channelOrOrigin || 'Portal Web',
      status: statusVal,
      statusLabel: partial.statusLabel || (statusVal === 'ACTIVE' ? 'Ativo' : 'Rascunho'),
      ceilingAmount: partial.ceilingAmount || 20000,
      quorumLabel: partial.quorumLabel || '1 Aprovador',
      slaHours: partial.slaHours || 48,
      sodEnforced: partial.sodEnforced ?? true,
      createdAt: partial.createdAt || 'Hoje',
      updatedAt: new Date().toISOString(),
      accentColor: partial.accentColor || '#644EF3',
      currentStepLabel: partial.currentStepLabel || 'Rascunho Inicial',
      steps: partial.steps || [
        { name: 'Solicitação', status: 'completed', icon: 'description' },
        { name: 'Triagem SoD', status: 'pending', icon: 'security' },
        { name: 'Alçada Gerencial', status: 'pending', icon: 'person_check' },
        { name: 'Homologação e trilha de auditoria protegida', status: 'pending', icon: 'verified' },
      ],
      modeloId: partial.modeloId,
      faixas: partial.faixas,
      nodes: partial.nodes,
      company: partial.company,
      category: partial.category,
    };

    this.rulesState.update((list) => [newRule, ...list]);
    this.persistWorkflowsToBackend();
    return newRule;
  }
}
