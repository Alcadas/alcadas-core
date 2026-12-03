import { Component, computed, inject, signal } from '@angular/core';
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
  normalizarCategoriaFluxo,
  rotuloPapelAprovador,
} from '@alcadas-core/models';
import { LimitRuleStatus, RuleTemplateItem, WorkflowNode } from './limits.models';
import {
  buildWorkflowNodesFromFaixas,
  calculateCeilingFromNodes,
  formatCurrencyBRL,
} from './services/limits-workflow.utils';
import { LimitsService } from './services/limits.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { SidebarService } from '../../core/services/sidebar.service';

@Component({
  selector: 'app-limits',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './limits.component.html',
  styleUrl: './limits.component.scss',
})
export class LimitsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly limitsService = inject(LimitsService);
  private readonly sidebarService = inject(SidebarService);

  // Identificação e Metadados de Edição do Fluxo
  readonly currentRuleId = signal<string | null>(null);
  readonly currentRuleTitle = signal<string>('Fluxo de Compras & Capex de TI');
  readonly flowDepartment = signal<string>('Tecnologia & Infraestrutura');
  readonly flowCompany = signal<string>('Matriz Corporativa SP');
  readonly flowCategory = signal<string>('EQUIPAMENTOS');
  readonly flowStatus = signal<'ATIVO' | 'RASCUNHO' | 'HOMOLOGACAO'>('ATIVO');
  readonly flowThreshold = signal<number>(150000);
  readonly flowVersion = signal<string>('v2.4');

  readonly companiesList = [
    'Matriz Corporativa SP',
    'Filial Rio de Janeiro',
    'Filial Curitiba',
    'Todas as Unidades (Global)',
  ];

  readonly DEPARTAMENTO_TODOS = DEPARTAMENTO_TODOS;
  readonly approverRoles = PAPEIS_APROVADOR_REGRA;
  readonly slaPresets = [12, 24, 48, 72] as const;

  // Modo de edição: Simples (padrão: faixas + controles + simulador) vs Avançado (coluna de nós)
  readonly editorMode = signal<'simple' | 'advanced'>('simple');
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
   * Departamentos disponíveis filtrados estritamente pela Unidade selecionada (`flowCompany`)
   * e pelo tenant ativo (RNF07 / Issue #110).
   */
  readonly availableDepartments = computed<string[]>(() => {
    const unit = this.flowCompany();
    const fromTenant = this.limitsService
      .getDepartmentsByUnit(unit)
      .map((d) => d.name);
    return Array.from(new Set(fromTenant));
  });

  get departmentsList(): string[] {
    return this.availableDepartments();
  }

  onCompanyChange(novaUnidade: string): void {
    this.flowCompany.set(novaUnidade);
    const permitidos = this.availableDepartments();
    if (!ehDepartamentoTodos(this.flowDepartment()) && !permitidos.includes(this.flowDepartment())) {
      this.flowDepartment.set(permitidos[0] ?? DEPARTAMENTO_TODOS);
    }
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
      title: 'Teto Gerência Operacional (<= R$ 15.000)',
      subtitle: 'Solicitações abaixo de R$ 15.000 são liberadas por 1 Gerente',
      tag: 'Valor <= R$ 15.000',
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
      title: 'Homologação & Trilha SHA-256',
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
    const newId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newNode: WorkflowNode = {
      id: newId,
      type: template.type,
      title: template.title,
      subtitle: template.description,
      tag: template.badge,
      tagColor: template.badgeColor,
      icon: template.icon,
      isNew: true, // Borda dashed e indicação clara de nova regra em criação
      config: { ...template.defaultConfig },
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
            updatedTag = `Valor ${updatedConfig.operator || '<='} R$ ${Number(value).toLocaleString('pt-BR')}`;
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
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.currentRuleId.set(id);
      const rule = this.limitsService.getRuleById(id);
      if (rule) {
        this.currentRuleTitle.set(rule.title);
        const ruleUnit =
          rule.company ||
          (rule.locationOrCenter && this.companiesList.includes(rule.locationOrCenter)
            ? rule.locationOrCenter
            : 'Matriz Corporativa SP');
        this.flowCompany.set(ruleUnit);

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
      } else {
        this.currentRuleTitle.set(`Alçada #${id}`);
      }
    }

    setTimeout(() => {
      this.isLoading.set(false);
    }, 300);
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
    const depto = ehDepartamentoTodos(this.flowDepartment())
      ? 'Todos os Departamentos'
      : this.flowDepartment();
    const generated = construirNosDeFaixas(this.simpleFaixas(), {
      ruleTitle: this.currentRuleTitle().trim() || 'Fluxo de Alçadas',
      costCenter: depto,
      category: this.flowCategory(),
      quorum: this.simpleDuplaAprovacao() ? 'DUPLO' : 'UNICO',
      slaHours: this.simpleSlaHours(),
      includeRiskCheck: this.simpleAntiFracionamento(),
    });
    this.workflowNodes.set(generated);
    this.flowThreshold.set(calculateCeilingFromNodes(generated));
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

  switchEditorMode(mode: 'simple' | 'advanced'): void {
    if (mode === 'simple') {
      this.syncSimpleStateFromNodes();
    }
    this.editorMode.set(mode);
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

  saveWorkflow(): void {
    this.saveErrorMessage.set(null);

    const conflict = this.activeConflict();
    if (conflict) {
      this.saveErrorMessage.set(
        `Já existe um fluxo ativo ("${conflict.title}") para esta categoria e departamento. Desative um deles ou salve como Rascunho.`,
      );
      return;
    }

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

    this.limitsService.saveWorkflow(ruleId, {
      title: this.currentRuleTitle().trim() || 'Fluxo de Alçadas',
      department: this.flowDepartment(),
      company: this.flowCompany(),
      category: this.flowCategory(),
      status: statusVal,
      ceilingAmount: ceiling || this.flowThreshold(),
      nodes: this.workflowNodes(),
    });

    this.saveSuccessMessage.set('Workflow de alçadas salvo e versionado com sucesso no Firestore!');
    setTimeout(() => {
      this.saveSuccessMessage.set(null);
    }, 3500);
  }
}
