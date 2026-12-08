import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CATEGORIAS_SOLICITACAO,
  DEPARTAMENTO_TODOS,
  FaixaRegraAlcada,
  PAPEIS_APROVADOR_REGRA,
  PapelAprovadorRegra,
  aplicarFluxo,
  construirNosDeFaixas,
  ehDepartamentoTodos,
  formatarMoedaBRL as formatarReais,
  normalizarCategoriaFluxo,
  rotuloPapelAprovador,
} from '@alcadas-core/models';
import { LimitRuleItem, LimitRuleStatus, RuleTemplateItem, WorkflowNode } from './limits.models';
import {
  buildWorkflowNodesFromFaixas,
  calculateCeilingFromNodes,
  formatCurrencyBRL,
} from './services/limits-workflow.utils';
import { LimitsService } from './services/limits.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { SidebarService } from '../../core/services/sidebar.service';
import { RequestsService } from '../requests/services/requests.service';
import { RequestItem } from '../requests/requests.models';
import { AuditTrailGraphComponent } from '../../shared/components/audit-trail-graph/audit-trail-graph.component';
import {
  ActionsPipelineStage,
  WorkflowActionsPipelineComponent,
  montarEtapasPipelineActions,
} from '../../shared/components/workflow-actions-pipeline/workflow-actions-pipeline.component';
import { EloAuditoriaDto } from '@alcadas-core/models';
import {
  ModoDoEditor,
  UNIDADE_GLOBAL,
  lerModoDoEditor,
  salvarModoDoEditor,
} from './modo-do-editor';

@Component({
  selector: 'app-limits',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PageHeaderComponent,
    WorkflowActionsPipelineComponent,
    AuditTrailGraphComponent,
  ],
  templateUrl: './limits.component.html',
  styleUrl: './limits.component.scss',
})
export class LimitsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly limitsService = inject(LimitsService);
  private readonly requestsService = inject(RequestsService, { optional: true });
  private readonly sidebarService = inject(SidebarService);

  // Visão ativa: editor (Simples/Avançado) ou monitoramento ao vivo dos pedidos no fluxo
  readonly activeView = signal<'editor' | 'requests'>('editor');

  // Visão unificada Fluxo & Auditoria (estilo GitHub Actions)
  readonly auditRunFilter = signal<'TODOS' | 'APROVADA' | 'REJEITADA' | 'PENDENTE' | 'EM_AJUSTE'>('TODOS');
  readonly auditRunSearch = signal<string>('');
  readonly runsSidebarCollapsed = signal<boolean>(false);
  readonly selectedAuditRequestId = signal<string | null>(null);
  readonly selectedAuditTrail = signal<EloAuditoriaDto[]>([]);
  readonly loadingAuditTrail = signal<boolean>(false);
  readonly verifyingAuditTrail = signal<boolean>(false);
  readonly selectedPipelineStageId = signal<string | null>(null);
  readonly selectedPipelineStage = computed<ActionsPipelineStage | null>(() => {
    const id = this.selectedPipelineStageId();
    if (!id) return null;
    return this.pipelineStages().find((s) => s.id === id) ?? null;
  });
  readonly selectedStageNode = computed(() => {
    const stage = this.selectedPipelineStage();
    if (!stage) return null;
    return this.workflowNodes().find((n) => n.id === stage.id || n.title === stage.title) ?? null;
  });
  readonly currentRuleCeiling = computed(() => this.flowThreshold());
  readonly auditVerification = signal<{
    status: 'INTEGRA' | 'INCONSISTENTE';
    totalElos: number;
    mensagem: string;
  } | null>(null);

  readonly pipelineStages = computed<ActionsPipelineStage[]>(() =>
    montarEtapasPipelineActions(
      this.workflowNodes(),
      this.selectedAuditRequest(),
      this.selectedAuditTrail(),
    ),
  );

  readonly highlightedAuditSeqs = computed<number[]>(() => {
    const stageId = this.selectedPipelineStageId();
    if (!stageId) return [];
    return this.pipelineStages().find((s) => s.id === stageId)?.relatedSeqs ?? [];
  });

  readonly stageLabelBySeq = computed<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const stage of this.pipelineStages()) {
      for (const seq of stage.relatedSeqs) {
        if (!map[seq]) {
          map[seq] = stage.title.replace(/^Aprovação\s+\d+\s+·\s+/, 'Aprovação · ');
        }
      }
    }
    return map;
  });

  readonly flowCategoryLabel = computed(
    () => this.categoriesList.find((c) => c.id === this.flowCategory())?.label ?? this.flowCategory(),
  );

  readonly flowDepartmentLabel = computed(() =>
    ehDepartamentoTodos(this.flowDepartment()) ? 'Todos os departamentos' : this.flowDepartment(),
  );

  readonly filteredAuditRequests = computed<RequestItem[]>(() => {
    const f = this.auditRunFilter();
    const q = this.auditRunSearch().trim().toLowerCase();
    let list = this.flowRequests();
    if (f !== 'TODOS') {
      list = list.filter((r) => r.status === f);
    }
    if (q) {
      list = list.filter(
        (r) =>
          r.codigo.toLowerCase().includes(q) ||
          r.titulo.toLowerCase().includes(q) ||
          r.solicitante.nome.toLowerCase().includes(q),
      );
    }
    return list;
  });

  readonly selectedAuditRequest = computed<RequestItem | null>(() => {
    const id = this.selectedAuditRequestId();
    if (!id) return null;
    return this.flowRequests().find((r) => r.id === id) ?? null;
  });

  readonly flowRequests = computed<RequestItem[]>(() => {
    const ruleId = this.currentRuleId();
    const all = this.requestsService?.requests() ?? [];
    if (!ruleId) return [];
    return all.filter((r) => r.fluxoId === ruleId);
  });

  readonly flowRequestsStats = computed(() => {
    const lista = this.flowRequests();
    let pendentes = 0;
    let valorPendente = 0;
    let emAjuste = 0;
    let aprovadas = 0;
    let recusadas = 0;
    for (const r of lista) {
      if (r.status === 'PENDENTE') {
        pendentes += 1;
        valorPendente += Number(r.valor || 0);
      } else if (r.status === 'EM_AJUSTE') {
        emAjuste += 1;
      } else if (r.status === 'APROVADA') {
        aprovadas += 1;
      } else if (r.status === 'REJEITADA') {
        recusadas += 1;
      }
    }
    return {
      total: lista.length,
      pendentes,
      valorPendente,
      emAjuste,
      aprovadas,
      recusadas,
    };
  });

  readonly flowStageLanes = computed(() => {
    const lista = this.flowRequests();
    return [
      {
        id: 'n1',
        title: 'Coordenação (N1)',
        items: lista.filter(
          (r) => r.status === 'PENDENTE' && r.aprovadorEsperadoPapel === 'APROVADOR_N1',
        ),
      },
      {
        id: 'n2',
        title: 'Gerência (N2)',
        items: lista.filter(
          (r) => r.status === 'PENDENTE' && r.aprovadorEsperadoPapel === 'APROVADOR_N2',
        ),
      },
      {
        id: 'n3',
        title: 'Diretoria / CFO',
        items: lista.filter(
          (r) =>
            r.status === 'PENDENTE' &&
            r.aprovadorEsperadoPapel !== 'APROVADOR_N1' &&
            r.aprovadorEsperadoPapel !== 'APROVADOR_N2',
        ),
      },
      {
        id: 'ajuste',
        title: 'Em Ajuste',
        items: lista.filter((r) => r.status === 'EM_AJUSTE'),
      },
      {
        id: 'concluidas',
        title: 'Concluídas',
        items: lista.filter((r) => r.status === 'APROVADA' || r.status === 'REJEITADA'),
      },
    ];
  });

  /**
   * Simulador de Impacto Real: avalia pedidos abertos (PENDENTE/EM_AJUSTE) deste fluxo
   * contra a configuração atual em edição antes de salvar.
   */
  readonly openRequestsImpact = computed(() => {
    const abertas = this.flowRequests().filter(
      (r) => r.status === 'PENDENTE' || r.status === 'EM_AJUSTE',
    );
    const nos = this.workflowNodes();
    let excedemNovoTeto = 0;
    let mudamEtapas = 0;
    let semImpacto = 0;

    for (const req of abertas) {
      const simulado = aplicarFluxo(nos, req.valor);
      if (simulado.violouTeto) {
        excedemNovoTeto += 1;
      } else {
        const etapasAtuais = Math.max(1, (req.fluxoDestinado?.totalEtapas ?? 2) - 1);
        if (simulado.aprovadores.length > 0 && simulado.aprovadores.length !== etapasAtuais) {
          mudamEtapas += 1;
        } else {
          semImpacto += 1;
        }
      }
    }

    return {
      totalAbertas: abertas.length,
      excedemNovoTeto,
      mudamEtapas,
      semImpacto,
    };
  });

  // Identificação e Metadados de Edição do Fluxo
  readonly currentRuleId = signal<string | null>(null);
  readonly currentRuleTitle = signal<string>('Fluxo de Compras & Capex de TI');
  readonly flowDepartment = signal<string>('Tecnologia & Infraestrutura');
  readonly flowCategory = signal<string>('EQUIPAMENTOS');
  readonly flowStatus = signal<'ATIVO' | 'RASCUNHO' | 'HOMOLOGACAO'>('ATIVO');
  readonly flowThreshold = signal<number>(150000);
  readonly flowVersion = signal<string>('v2.4');
  readonly isSaving = signal<boolean>(false);
  private hasUserEdited = false;
  private lastHydratedSignature: string | null = null;

  readonly DEPARTAMENTO_TODOS = DEPARTAMENTO_TODOS;
  readonly approverRoles = PAPEIS_APROVADOR_REGRA;
  readonly slaPresets = [12, 24, 48, 72] as const;

  // Modo de edição: Simples (padrão: faixas + controles + simulador) vs Avançado (coluna de nós)
  /** Abre no último modo usado; quem nunca escolheu abre no "Simples" (#189, #196). */
  readonly editorMode = signal<ModoDoEditor>(lerModoDoEditor());
  readonly simulatorAmount = signal<number>(8000);
  readonly simpleFaixas = signal<FaixaRegraAlcada[]>([
    { id: 'f1', valorMinimo: 0, valorMaximo: 15000, papelAprovador: 'GERENTE' },
  ]);
  readonly simpleDuplaAprovacao = signal<boolean>(false);
  readonly simpleSlaHours = signal<number | null>(24);
  readonly simpleAntiFracionamento = signal<boolean>(true);

  readonly simulationResult = computed(() =>
    aplicarFluxo(this.workflowNodes(), Number(this.simulatorAmount()) || 0),
  );

  readonly simulationApproversLabel = computed(() => {
    const aprovadores = this.simulationResult().aprovadores;
    if (aprovadores.length === 0) return 'Esteira padrão';
    return aprovadores.map((p) => rotuloPapelAprovador(p)).join(' → ');
  });

  /**
   * Departamentos do tenant ativo (RNF07). Desde o #196 o editor não tem mais "Unidade":
   * todo fluxo vale para todas as unidades, então a lista mostra todos os departamentos.
   */
  readonly availableDepartments = computed<string[]>(() => {
    const fromTenant = this.limitsService
      .getDepartmentsByUnit(UNIDADE_GLOBAL)
      .map((d) => d.name);
    return Array.from(new Set(fromTenant));
  });

  get departmentsList(): string[] {
    return this.availableDepartments();
  }

  /**
   * Categorias de despesa do catálogo único (o mesmo da criação de solicitação).
   * A categoria do fluxo é o que liga uma solicitação a este fluxo (#119).
   */
  readonly categoriesList = CATEGORIAS_SOLICITACAO;

  // Estado de Carregamento da Esteira
  readonly isLoading = signal(true);

  // Inserção contextual de nós (+ entre cards)
  readonly pendingInsertIndex = signal<number | null>(null);

  // Sidebar Esquerdo de Regras (começa recolhido, porém visível na tela)
  readonly isLibraryExpanded = signal(false);
  readonly isSettingsMenuOpen = signal(false);

  toggleSettingsMenu(event?: Event): void {
    event?.stopPropagation();
    this.isSettingsMenuOpen.update((v) => !v);
  }

  closeSettingsMenu(): void {
    this.isSettingsMenuOpen.set(false);
  }

  // Notificação de Salvo / Aviso
  readonly saveSuccessMessage = signal<string | null>(null);
  readonly saveErrorMessage = signal<string | null>(null);

  // Busca na Biblioteca de Regras
  readonly templateSearch = signal('');

  // 1. Regras Disponíveis na Biblioteca Lateral (Centralizado via LimitsService)
  readonly ruleTemplates = this.limitsService.ruleTemplatesState;

  // Regras filtradas pela barra de busca
  readonly filteredTemplates = computed(() => {
    const query = this.templateSearch().trim().toLowerCase();
    if (!query) return this.ruleTemplates();
    return this.ruleTemplates().filter(
      (t) =>
        t.title.toLowerCase().includes(query) ||
        t.description.toLowerCase().includes(query) ||
        t.badge.toLowerCase().includes(query),
    );
  });

  readonly calculatedCeiling = computed(() => {
    const fromNodes = calculateCeilingFromNodes(this.workflowNodes());
    return fromNodes > 0 ? fromNodes : this.flowThreshold();
  });

  readonly activeConflict = computed(() => {
    if (this.flowStatus() !== 'ATIVO') return null;
    return this.limitsService.hasActiveConflict(
      this.flowCategory(),
      this.flowDepartment(),
      this.currentRuleId(),
    );
  });

  sectionForNodeType(type: WorkflowNode['type']): string {
    switch (type) {
      case 'TRIGGER':
        return 'Gatilho';
      case 'RISK_CHECK':
      case 'SLA_TIMER':
        return 'Regras automáticas';
      case 'CONDITION_VALUE':
      case 'APPROVER':
        return 'Faixas de aprovação';
      case 'TERMINAL':
        return 'Conclusão';
    }
  }

  sectionLabelAt(index: number): string | null {
    const nodes = this.workflowNodes();
    const current = nodes[index];
    if (!current) return null;
    const label = this.sectionForNodeType(current.type);
    if (index === 0) return label;
    const prev = nodes[index - 1];
    return prev && this.sectionForNodeType(prev.type) === label ? null : label;
  }

  readonly formatCurrency = formatCurrencyBRL;

  // 2. Nós do Fluxo Sequencial Atual (Pipeline)
  readonly workflowNodes = signal<WorkflowNode[]>([
    {
      id: 'node-1',
      type: 'TRIGGER',
      title: 'Início: Solicitação Criada',
      subtitle: 'Disparado pelo Portal de Requisições ou ERP integrado',
      tag: 'Origem',
      tagColor: '#3B82F6',
      icon: 'play_arrow',
      config: {
        costCenter: 'CC-104 - TI e Infra',
        category: 'EQUIPAMENTOS',
      },
    },
    {
      id: 'node-2',
      type: 'RISK_CHECK',
      title: 'Triagem de Risco & Segregação (SoD)',
      subtitle: 'Bloqueio de autorrequisição e verificação anti-fracionamento em 30 dias',
      tag: 'Motor de Risco',
      tagColor: '#EC4899',
      icon: 'security',
      config: {
        riskWindowDays: 30,
        checkDuplicate: true,
        checkSplit: true,
      },
    },
    {
      id: 'node-3',
      type: 'CONDITION_VALUE',
        title: `Teto Gerência Operacional (até ${formatarReais(15000)})`,
      subtitle: 'Solicitações abaixo de R$ 15.000 são liberadas por 1 Gerente',
        tag: `Valor até ${formatarReais(15000)}`,
      tagColor: '#644EF3',
      icon: 'calculate',
      config: {
        operator: '<=',
        valueMin: 0,
        valueMax: 15000,
        currency: 'BRL',
      },
    },
    {
      id: 'node-4',
      type: 'APPROVER',
      title: 'Aprovação Individual do Gerente',
      subtitle: 'Assinatura digital com chave privada do Gerente do Centro de Custo',
      tag: '1 Assinatura',
      tagColor: '#10B981',
      icon: 'person_check',
      config: {
        approverRole: 'GERENTE',
        quorum: 'UNICO',
        enforceSod: true,
      },
    },
    {
      id: 'node-5',
      type: 'SLA_TIMER',
      title: 'SLA de Decisão: 48 Horas',
      subtitle: 'Caso expire, escalona para Diretoria Executiva',
      tag: 'Tempo Máx: 48h',
      tagColor: '#F59E0B',
      icon: 'schedule',
      config: {
        slaHours: 48,
        escalateTo: 'SUPERIOR_DIRETO',
      },
    },
    {
      id: 'node-6',
      type: 'TERMINAL',
        title: 'Homologação e trilha de auditoria protegida',
      subtitle: 'Gravação de elo criptográfico e liberação para pagamento',
      tag: 'Concluído',
      tagColor: '#059669',
      icon: 'verified',
      config: {},
    },
  ]);

  // Começa com NENHUM nó selecionado (conforme solicitado pelo usuário!)
  readonly selectedNodeId = signal<string | null>(null);

  // Objeto do nó selecionado
  readonly selectedNode = computed(() => {
    const id = this.selectedNodeId();
    if (!id) return null;
    return this.workflowNodes().find((n) => n.id === id) || null;
  });

  selectNode(id: string): void {
    this.selectedNodeId.set(id);
  }

  closeInspector(): void {
    this.selectedNodeId.set(null);
  }

  // Controle da Biblioteca de Modelos (Sidebar Retrátil Esquerdo)
  toggleLibrary(): void {
    this.isLibraryExpanded.update((v) => !v);
  }

  expandLibrary(): void {
    this.isLibraryExpanded.set(true);
  }

  collapseLibrary(): void {
    this.isLibraryExpanded.set(false);
  }

  // Início de inserção contextual (+) entre cards
  startInsertBetween(index: number, event: Event): void {
    event.stopPropagation();
    this.pendingInsertIndex.set(index + 1);
    this.isLibraryExpanded.set(true); // Expande a biblioteca para que o usuário escolha o modelo
  }

  cancelInsert(): void {
    this.pendingInsertIndex.set(null);
  }

  // Adiciona novo nó no fluxo baseado num modelo da esquerda
  addNode(template: RuleTemplateItem): void {
    this.hasUserEdited = true;
    const newId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const regraCatalogoId =
      template.category === 'CUSTOM' || template.id
        ? template.id || template.title
        : undefined;
    const newNode: WorkflowNode = {
      id: newId,
      type: template.type,
      title: template.title,
      subtitle: template.description,
      tag: template.badge,
      tagColor: template.badgeColor,
      icon: template.icon,
      isNew: true, // Borda dashed e indicação clara de nova regra em criação
      config: {
        ...template.defaultConfig,
        ...(regraCatalogoId ? { regraCatalogoId } : {}),
      },
    };

    const insertIdx = this.pendingInsertIndex();

    this.workflowNodes.update((nodes) => {
      const copy = [...nodes];
      if (insertIdx !== null && insertIdx >= 0 && insertIdx <= copy.length) {
        copy.splice(insertIdx, 0, newNode);
      } else {
        const lastIndex = copy.length - 1;
        if (lastIndex >= 0 && copy[lastIndex].type === 'TERMINAL') {
          copy.splice(lastIndex, 0, newNode);
        } else {
          copy.push(newNode);
        }
      }
      return copy;
    });

    this.pendingInsertIndex.set(null);
    this.isLibraryExpanded.set(false); // Recolhe a biblioteca para focar no inspetor
    this.selectedNodeId.set(newId); // Expande a barra lateral direita para a regra recém-criada

    // Rola suavemente até a nova regra e dá foco nela
    this.focusNode(newId);
  }

  // Foca e rola suavemente até a regra adicionada na coluna vertical
  focusNode(nodeId: string): void {
    setTimeout(() => {
      const el = document.getElementById(nodeId);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  }

  // Remove um nó do fluxo
  deleteNode(id: string, event?: Event): void {
    if (event) event.stopPropagation();
    this.workflowNodes.update((nodes) => nodes.filter((n) => n.id !== id));
    if (this.selectedNodeId() === id) {
      this.selectedNodeId.set(null);
    }
  }

  // Move nó para cima ou para baixo
  moveNode(index: number, direction: 'up' | 'down', event: Event): void {
    event.stopPropagation();
    this.workflowNodes.update((nodes) => {
      const copy = [...nodes];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= copy.length) return copy;
      const temp = copy[index];
      copy[index] = copy[targetIndex];
      copy[targetIndex] = temp;
      return copy;
    });
  }

  // Atualiza campo no nó selecionado
  updateConfig(key: keyof WorkflowNode['config'], value: unknown): void {
    const node = this.selectedNode();
    if (!node) return;

    this.workflowNodes.update((nodes) =>
      nodes.map((n) => {
        if (n.id === node.id) {
          const updatedConfig = { ...n.config, [key]: value };
          let updatedTag = n.tag;

          if (n.type === 'CONDITION_VALUE' && key === 'valueMax') {
            const operator = updatedConfig.operator ?? '<=';
            updatedTag = `Valor ${operator === '<=' ? 'até' : operator} ${formatarReais(Number(value))}`;
          }
          if (n.type === 'APPROVER' && key === 'quorum') {
            updatedTag = value === 'DUPLO' ? 'Quórum Duplo' : '1 Assinatura';
          }
          if (n.type === 'SLA_TIMER' && key === 'slaHours') {
            updatedTag = `Tempo Máx: ${value}h`;
          }

          return {
            ...n,
            config: updatedConfig,
            tag: updatedTag,
          };
        }
        return n;
      })
    );
  }

  updateNodeField(field: 'title' | 'subtitle', value: string): void {
    const node = this.selectedNode();
    if (!node) return;

    this.workflowNodes.update((nodes) =>
      nodes.map((n) => (n.id === node.id ? { ...n, [field]: value } : n))
    );
  }

  constructor() {
    this.sidebarService.collapse();
    this.requestsService?.ensureLoaded?.();
    if (this.route.snapshot.queryParamMap?.get('aba') === 'pedidos') {
      this.activeView.set('requests');
    }
    this.limitsService.loadFromBackend();
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.currentRuleId.set(id);
      const rule = this.limitsService.getRuleById(id);
      if (rule) {
        this.hydrateFromRule(rule);
      } else {
        this.currentRuleTitle.set(`Alçada #${id}`);
      }
    }

    effect(() => {
      const ruleId = this.currentRuleId();
      const rules = this.limitsService.allRules();
      if (!ruleId || this.hasUserEdited) return;
      const latest = rules.find((r) => r.id === ruleId);
      if (!latest) return;
      const signature = this.buildRuleSignature(latest);
      if (signature !== this.lastHydratedSignature) {
        this.hydrateFromRule(latest);
      }
    });

    effect(() => {
      const list = this.flowRequests();
      const currentSelected = this.selectedAuditRequestId();
      if (currentSelected === null && list.length > 0) {
        this.selectAuditRequest(list[0]);
      }
    });

    setTimeout(() => {
      this.isLoading.set(false);
    }, 300);
    this.syncSimpleStateFromNodes();
  }

  private buildRuleSignature(rule: LimitRuleItem): string {
    return JSON.stringify({
      title: rule.title,
      department: rule.department,
      category: rule.category,
      status: rule.status,
      ceilingAmount: rule.ceilingAmount,
      nodesCount: rule.nodes?.length ?? 0,
      triggerCat: rule.nodes?.find((n) => n.type === 'TRIGGER')?.config?.category ?? null,
    });
  }

  private hydrateFromRule(rule: LimitRuleItem): void {
    this.lastHydratedSignature = this.buildRuleSignature(rule);
    this.currentRuleTitle.set(rule.title);
    const permitidos = this.availableDepartments();
    if (ehDepartamentoTodos(rule.department)) {
      this.flowDepartment.set(DEPARTAMENTO_TODOS);
    } else if (rule.department && permitidos.includes(rule.department)) {
      this.flowDepartment.set(rule.department);
    } else {
      this.flowDepartment.set(permitidos[0] ?? DEPARTAMENTO_TODOS);
    }
    const categoriaDoFluxo = normalizarCategoriaFluxo(rule.category);
    if (categoriaDoFluxo) this.flowCategory.set(categoriaDoFluxo);
    if (rule.status) {
      this.flowStatus.set(
        rule.status === 'ACTIVE'
          ? 'ATIVO'
          : rule.status === 'COMPLETED'
            ? 'HOMOLOGACAO'
            : 'RASCUNHO',
      );
    }
    if (rule.ceilingAmount) this.flowThreshold.set(rule.ceilingAmount);

    if (rule.nodes && rule.nodes.length > 0) {
      this.workflowNodes.set(rule.nodes);
    } else if (rule.faixas && rule.faixas.length > 0) {
      const generated = buildWorkflowNodesFromFaixas(rule.faixas, {
        ruleTitle: rule.title,
        costCenter: rule.locationOrCenter || rule.department,
        quorum: rule.quorumLabel,
        slaHours: rule.slaHours,
        category: rule.category,
      });
      this.workflowNodes.set(generated);
    }
    this.syncTriggerNodeWithMeta();
    this.syncSimpleStateFromNodes();
  }

  private syncSimpleStateFromNodes(): void {
    const nodes = this.workflowNodes();
    const faixas: FaixaRegraAlcada[] = [];
    let pendingCond: { min: number; max: number | null } | null = null;
    let dupla = false;
    let sla: number | null = null;
    let antiFrac = false;

    for (const node of nodes) {
      if (node.type === 'RISK_CHECK') antiFrac = true;
      if (node.type === 'SLA_TIMER' && node.config.slaHours && node.config.slaHours > 0) {
        sla = node.config.slaHours;
      }
      if (node.type === 'CONDITION_VALUE') {
        pendingCond = {
          min: typeof node.config.valueMin === 'number' ? node.config.valueMin : 0,
          max: typeof node.config.valueMax === 'number' && node.config.valueMax > 0 ? node.config.valueMax : null,
        };
      }
      if (node.type === 'APPROVER') {
        if (node.config.quorum === 'DUPLO') dupla = true;
        faixas.push({
          id: `sf-${faixas.length + 1}`,
          valorMinimo: pendingCond?.min ?? 0,
          valorMaximo: pendingCond?.max ?? null,
          papelAprovador: (node.config.approverRole || 'GERENTE') as PapelAprovadorRegra,
          aprovacaoTecnica: node.title.toLowerCase().includes('técnic'),
        });
        pendingCond = null;
      }
    }

    if (faixas.length > 0) {
      this.simpleFaixas.set(faixas);
    }
    this.simpleDuplaAprovacao.set(dupla);
    this.simpleSlaHours.set(sla);
    this.simpleAntiFracionamento.set(antiFrac);
  }

  private rebuildNodesFromSimpleState(): void {
    this.hasUserEdited = true;
    const depto = ehDepartamentoTodos(this.flowDepartment())
      ? 'Todos os Departamentos'
      : this.flowDepartment();

    // Preserva vínculos regraCatalogoId por tipo de nó antes de regenerar as faixas
    const vinculosPorTipo = new Map<string, string[]>();
    for (const node of this.workflowNodes()) {
      const refId = node.config?.regraCatalogoId;
      if (!refId) continue;
      const lista = vinculosPorTipo.get(node.type) ?? [];
      lista.push(refId);
      vinculosPorTipo.set(node.type, lista);
    }

    const generated = construirNosDeFaixas(this.simpleFaixas(), {
      ruleTitle: this.currentRuleTitle().trim() || 'Fluxo de Alçadas',
      costCenter: depto,
      category: this.flowCategory(),
      quorum: this.simpleDuplaAprovacao() ? 'DUPLO' : 'UNICO',
      slaHours: this.simpleSlaHours(),
      includeRiskCheck: this.simpleAntiFracionamento(),
    }).map((node) => {
      const fila = vinculosPorTipo.get(node.type);
      const refId = fila && fila.length > 0 ? fila.shift() : undefined;
      if (!refId) return node;
      return {
        ...node,
        config: {
          ...node.config,
          regraCatalogoId: refId,
        },
      };
    });
    this.workflowNodes.set(generated);
    this.flowThreshold.set(calculateCeilingFromNodes(generated));
  }

  readonly linkedCatalogRule = computed<RuleTemplateItem | null>(() => {
    const refId = this.selectedNode()?.config?.regraCatalogoId;
    if (!refId) return null;
    return (
      this.ruleTemplates().find((r) => r.id === refId || r.title === refId) ?? null
    );
  });

  unlinkSelectedNodeFromCatalog(): void {
    const node = this.selectedNode();
    if (!node?.config?.regraCatalogoId) return;
    this.hasUserEdited = true;
    this.workflowNodes.update((nodes) =>
      nodes.map((n) => {
        if (n.id !== node.id) return n;
        const nextConfig = { ...n.config };
        delete nextConfig.regraCatalogoId;
        return { ...n, config: nextConfig };
      }),
    );
  }

  updateSimpleFaixa(index: number, patch: Partial<FaixaRegraAlcada>): void {
    this.simpleFaixas.update((list) =>
      list.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    );
    this.rebuildNodesFromSimpleState();
  }

  addSimpleFaixa(): void {
    this.simpleFaixas.update((list) => {
      const last = list[list.length - 1];
      const nextMin =
        last && typeof last.valorMaximo === 'number' && last.valorMaximo > 0
          ? Number((last.valorMaximo + 0.01).toFixed(2))
          : 15000.01;
      return [
        ...list,
        {
          id: `sf-${Date.now()}`,
          valorMinimo: nextMin,
          valorMaximo: null,
          papelAprovador: 'DIRETOR',
        },
      ];
    });
    this.rebuildNodesFromSimpleState();
  }

  removeSimpleFaixa(index: number): void {
    if (this.simpleFaixas().length <= 1) return;
    this.simpleFaixas.update((list) => list.filter((_, i) => i !== index));
    this.rebuildNodesFromSimpleState();
  }

  setSimpleDuplaAprovacao(enabled: boolean): void {
    this.simpleDuplaAprovacao.set(enabled);
    this.rebuildNodesFromSimpleState();
  }

  setSimpleSlaHours(hours: number | null): void {
    this.simpleSlaHours.set(hours);
    this.rebuildNodesFromSimpleState();
  }

  setSimpleAntiFracionamento(enabled: boolean): void {
    this.simpleAntiFracionamento.set(enabled);
    this.rebuildNodesFromSimpleState();
  }

  switchEditorMode(mode: ModoDoEditor): void {
    if (mode === 'simple') {
      this.syncSimpleStateFromNodes();
    }
    this.activeView.set('editor');
    this.editorMode.set(mode);
    salvarModoDoEditor(mode);
  }

  openRequestsView(): void {
    this.activeView.set('requests');
  }

  openRequestDetail(req: RequestItem): void {
    void this.router.navigate(['/solicitacoes'], { queryParams: { abrir: req.id } });
  }

  openRequestTrail(req: RequestItem): void {
    void this.router.navigate(['/auditoria'], { queryParams: { solicitacaoId: req.id } });
  }

  openAllFlowRequests(): void {
    const id = this.currentRuleId();
    void this.router.navigate(['/solicitacoes'], {
      queryParams: id ? { fluxoId: id } : undefined,
    });
  }

  goBack(): void {
    this.router.navigate(['/alcadas/minhas-alcadas']);
  }

  goToRulesCatalog(): void {
    this.router.navigate(['/alcadas/regras']);
  }

  deleteWorkflow(): void {
    const id = this.currentRuleId();
    if (id) {
      this.limitsService.deleteRule(id);
      this.router.navigate(['/alcadas/minhas-alcadas']);
    }
  }

  onCategoryChange(categoria: string): void {
    this.hasUserEdited = true;
    const normalizada = normalizarCategoriaFluxo(categoria) ?? categoria;
    this.flowCategory.set(normalizada);
    this.syncTriggerNodeWithMeta();
  }

  onDepartmentChange(departamento: string): void {
    this.hasUserEdited = true;
    this.flowDepartment.set(departamento);
    this.syncTriggerNodeWithMeta();
  }

  private syncTriggerNodeWithMeta(): void {
    const categoriaId = normalizarCategoriaFluxo(this.flowCategory()) ?? this.flowCategory();
    const categoriaLabel =
      this.categoriesList.find((c) => c.id === categoriaId)?.label ?? categoriaId;
    const deptoLabel = ehDepartamentoTodos(this.flowDepartment())
      ? 'Todos os Departamentos'
      : this.flowDepartment();

    this.workflowNodes.update((nodes) =>
      nodes.map((node) => {
        if (node.type !== 'TRIGGER') return node;
        const ehTituloAutomatico =
          /^(nova solicita[çc][aã]o|solicita[çc][aã]o de)/i.test(node.title.trim());
        return {
          ...node,
          ...(ehTituloAutomatico ? { title: `Nova Solicitação de ${categoriaLabel}` } : {}),
          subtitle: `Categoria ${categoriaLabel} · ${deptoLabel}`,
          config: {
            ...node.config,
            category: categoriaId,
            costCenter: deptoLabel,
          },
        };
      }),
    );
  }

  selectAuditRequest(req: RequestItem | null): void {
    this.auditVerification.set(null);
    this.selectedPipelineStageId.set(null);
    if (!req) {
      this.selectedAuditRequestId.set('');
      this.selectedAuditTrail.set([]);
      return;
    }
    this.selectedAuditRequestId.set(req.id);
    if (!this.requestsService) {
      this.selectedAuditTrail.set([]);
      return;
    }
    this.loadingAuditTrail.set(true);
    this.requestsService.loadRawTrail(req.id).subscribe({
      next: (elos) => {
        this.selectedAuditTrail.set([...elos].sort((a, b) => a.sequencia - b.sequencia));
        this.loadingAuditTrail.set(false);
      },
      error: () => {
        this.selectedAuditTrail.set([]);
        this.loadingAuditTrail.set(false);
      },
    });
  }

  onPipelineStageSelect(stage: ActionsPipelineStage | null): void {
    this.selectedPipelineStageId.set(stage?.id ?? null);
  }

  closeStageDrawer(): void {
    this.selectedPipelineStageId.set(null);
  }

  stageExplanation(stage: ActionsPipelineStage): string {
    switch (stage.status) {
      case 'approved':
        return 'Esta etapa já foi deliberada e aprovada na esteira, registrando assinatura e elo imutável na trilha SHA-256.';
      case 'rejected':
        return 'A solicitação foi reprovada ou bloqueada por regra de governança nesta etapa.';
      case 'adjustment':
        return 'Etapa devolvida ao solicitante para revisão de valores, documentos ou justificativa.';
      case 'running':
        return 'Etapa atualmente em análise aguardando decisão do aprovador responsável dentro do SLA configurado.';
      case 'pending':
        return 'Etapa futura na esteira; será acionada automaticamente após a conclusão das etapas anteriores.';
      case 'blueprint':
      default:
        return 'Etapa configurada no desenho do fluxo. Define quem aprova, faixas de alçada, quórum mínimo e prazo de SLA.';
    }
  }

  onTrailSeqSelect(seq: number): void {
    const stage = this.pipelineStages().find((s) => s.relatedSeqs.includes(seq));
    if (stage) {
      this.selectedPipelineStageId.set(stage.id);
    }
  }

  exportSelectedAuditTrail(formato: 'json' | 'csv'): void {
    const req = this.selectedAuditRequest();
    if (!req || !this.requestsService) return;
    this.requestsService.exportTrail(req.id, formato).subscribe({
      next: (conteudo) => {
        const blob = new Blob([conteudo], {
          type: formato === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trilha-${req.codigo}.${formato}`;
        a.click();
        URL.revokeObjectURL(url);
      },
    });
  }

  verifySelectedAuditTrail(): void {
    const req = this.selectedAuditRequest();
    if (!req || !this.requestsService) return;
    this.verifyingAuditTrail.set(true);
    this.requestsService.verifyTrail(req.id).subscribe({
      next: (res) => {
        this.auditVerification.set({
          status: res.status,
          totalElos: res.totalElos,
          mensagem: res.mensagem,
        });
        this.verifyingAuditTrail.set(false);
      },
      error: () => {
        this.verifyingAuditTrail.set(false);
      },
    });
  }

  saveWorkflow(): void {
    if (this.isSaving()) return;
    this.saveErrorMessage.set(null);
    this.saveSuccessMessage.set(null);

    const conflict = this.activeConflict();
    if (conflict) {
      this.saveErrorMessage.set(
        `Já existe um fluxo ativo ("${conflict.title}") para esta categoria e departamento. Desative um deles ou salve como Rascunho.`,
      );
      return;
    }

    this.syncTriggerNodeWithMeta();
    this.workflowNodes.update((nodes) => nodes.map((n) => ({ ...n, isNew: false })));

    const ruleId = this.currentRuleId() || `ALC-${Math.floor(1000 + Math.random() * 9000)}`;
    this.currentRuleId.set(ruleId);

    const statusVal: LimitRuleStatus =
      this.flowStatus() === 'ATIVO'
        ? 'ACTIVE'
        : this.flowStatus() === 'HOMOLOGACAO'
          ? 'COMPLETED'
          : 'DRAFT';

    const ceiling = calculateCeilingFromNodes(this.workflowNodes());
    const categoriaNormalizada =
      normalizarCategoriaFluxo(this.flowCategory()) ?? this.flowCategory();

    this.isSaving.set(true);
    this.limitsService
      .saveWorkflowWithFeedback(ruleId, {
        title: this.currentRuleTitle().trim() || 'Fluxo de Alçadas',
        department: this.flowDepartment(),
        company: UNIDADE_GLOBAL,
        category: categoriaNormalizada,
        status: statusVal,
        ceilingAmount: ceiling || this.flowThreshold(),
        nodes: this.workflowNodes(),
      })
      .subscribe({
        next: (saved) => {
          this.isSaving.set(false);
          this.hasUserEdited = false;
          this.lastHydratedSignature = this.buildRuleSignature(saved);
          this.saveSuccessMessage.set(
            'Workflow de alçadas salvo e versionado com sucesso no Firestore!',
          );
          setTimeout(() => {
            this.saveSuccessMessage.set(null);
          }, 3500);
        },
        error: (err: unknown) => {
          this.isSaving.set(false);
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'Não foi possível salvar o fluxo no servidor.';
          this.saveErrorMessage.set(msg);
        },
      });
  }
}
