import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { EloAuditoriaDto, JUSTIFICATIVA_MINIMA_ACIMA_DA_BASE, justificativaSuficiente } from '@alcadas-core/models';
import { AuthService } from '../../core/auth/auth.service';
import { podeDecidir } from '../../core/auth/roles';
import { SettingsService } from '../settings/services/settings.service';
import { mensagemDeErroDaApi } from '../../core/http/api-error';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TourService } from '../../core/services/tour.service';
import { RightDrawerComponent } from '../../shared/components/right-drawer/right-drawer.component';
import { PageHeaderComponent, PageHeaderTab } from '../../shared/components/page-header/page-header.component';
import {
  janelaDeFracionamento,
  montarPedidoRepetido,
  PedidoRepetido,
  podePedirNovamente,
} from './pedir-novamente';
import { alertasDeRegra, etapasDaTrilha, fluxoDaAlcada } from './requests.mapper';
import { TimelineExecucaoComponent } from '../../shared/components/timeline-execucao/timeline-execucao.component';
import { etapasDaSolicitacao } from './request-execution';
import {
  ApprovalStep,
  CostCenterOption,
  DecisionAction,
  LoadState,
  MOTIVO_MINIMO_DA_DECISAO,
  RequestItem,
  RequestPriority,
  RequestStatus,
  WorkflowDestination,
} from './requests.models';
import { RequestsService } from './services/requests.service';
import { LimitsService } from '../limits/services/limits.service';
import { valorPorExtenso } from './valor-por-extenso';
import { ProgressoAprovacaoComponent } from '../../shared/components/progresso-aprovacao/progresso-aprovacao.component';
import { montarProgresso } from '../../shared/components/progresso-aprovacao/progresso-aprovacao';
import { TableCellDirective, TableColumn, TableComponent } from '../../shared/components/table/table.component';
import { AuditTrailGraphComponent } from '../../shared/components/audit-trail-graph/audit-trail-graph.component';

export type RequestTab = 'todas' | 'pendentes' | 'aprovadas' | 'ajustes' | 'rejeitadas';
export type RequestSort = 'recentes' | 'maior_valor' | 'menor_valor';
export type RequestViewMode = 'kanban' | 'table';

export interface KanbanColumnConfig {
  status: RequestStatus;
  title: string;
  dotColor: string;
  badgeBg: string;
  badgeText: string;
}

export const KANBAN_COLUMNS: KanbanColumnConfig[] = [
  {
    status: 'PENDENTE',
    title: 'Em Análise',
    dotColor: '#f59e0b',
    badgeBg: '#fef3c7',
    badgeText: '#b45309',
  },
  {
    status: 'EM_AJUSTE',
    title: 'Em Ajustes',
    dotColor: '#6366f1',
    badgeBg: '#e0e7ff',
    badgeText: '#4338ca',
  },
  {
    status: 'APROVADA',
    title: 'Aprovadas',
    dotColor: '#10b981',
    badgeBg: '#d1fae5',
    badgeText: '#047857',
  },
  {
    status: 'REJEITADA',
    title: 'Recusadas',
    dotColor: '#ef4444',
    badgeBg: '#fee2e2',
    badgeText: '#b91c1c',
  },
];

export { MOTIVO_MINIMO_DA_DECISAO } from './requests.models';

const STATUS_POR_ABA: Record<Exclude<RequestTab, 'todas'>, RequestStatus> = {
  pendentes: 'PENDENTE',
  aprovadas: 'APROVADA',
  ajustes: 'EM_AJUSTE',
  rejeitadas: 'REJEITADA',
};

const MENSAGEM_DE_SUCESSO: Record<DecisionAction, string> = {
  aprovar: 'aprovada',
  rejeitar: 'rejeitada',
  ajuste: 'devolvida para ajuste',
};

@Component({
  selector: 'app-requests',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    TableComponent,
    TableCellDirective,
    FormsModule,
    RightDrawerComponent,
    PageHeaderComponent,
    TimelineExecucaoComponent,
    AuditTrailGraphComponent,
    ProgressoAprovacaoComponent,
  ],
  templateUrl: './requests.component.html',
  styleUrl: './requests.component.scss',
})
export class RequestsComponent implements OnInit, OnDestroy {
  protected readonly requestsService = inject(RequestsService);
  protected readonly alertasDeRegra = alertasDeRegra;
  private readonly authService = inject(AuthService);
  private readonly settingsService = inject(SettingsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly tourService = inject(TourService);
  private readonly limitsService = inject(LimitsService, { optional: true });

  private trailSubscription?: Subscription;
  private pollingSub: Subscription | null = null;
  private queryParamsSub: Subscription | null = null;
  private visibilityListener: (() => void) | null = null;

  goToCreatePage(): void {
    this.openCreateModal();
  }

  /** Pedido pedido em `?abrir=<id>`, aberto assim que a lista o trouxer (#200). */
  private readonly pedidoParaAbrir = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.pedidoParaAbrir();
      if (!id) return;
      const pedido = this.requestsService.requests().find((r) => r.id === id);
      if (!pedido) return;
      untracked(() => {
        this.pedidoParaAbrir.set(null);
        this.openDetailDrawer(pedido);
      });
    });
    const params = this.route.snapshot.queryParams;
    const abrirViaRota = this.route.snapshot.data?.['openCreateModal'] === true;
    if (abrirViaRota || (params && (params['nova'] === 'true' || params['criar'] === 'true'))) {
      setTimeout(() => this.openCreateModal(), 150);
    }
    effect(() => {
      const mode = this.viewMode();
      try {
        localStorage.setItem('alcadas.pref.requestsView', mode);
      } catch {
        // ignora se localStorage estiver indisponível
      }
    });
    if (params && params['criada'] === 'true') {
      setTimeout(() => {
        this.showToast('Nova solicitação submetida com sucesso à esteira de aprovação!', 'success');
      }, 100);
    }
    const statusParam = typeof params?.['status'] === 'string' ? params['status'].toUpperCase() : '';
    const abaPorStatus: Record<string, RequestTab> = {
      PENDENTE: 'pendentes',
      EM_AJUSTE: 'ajustes',
      APROVADA: 'aprovadas',
      REJEITADA: 'rejeitadas',
    };
    if (statusParam && abaPorStatus[statusParam]) {
      this.currentTab.set(abaPorStatus[statusParam]);
    }
    if (typeof params?.['q'] === 'string' && params['q'].trim()) {
      this.searchQuery.set(params['q'].trim());
    }
    if (typeof params?.['fluxoId'] === 'string' && params['fluxoId'].trim()) {
      this.selectedFluxoId.set(params['fluxoId'].trim());
    }
  }

  // Filtros e navegação
  readonly trackRequest = (request: RequestItem) => request.id;
  readonly tableColumns: TableColumn<RequestItem>[] = [
    { key: 'checkbox', header: 'Selecionar' },
    { key: 'code', header: 'Código' },
    { key: 'title', header: 'Finalidade e categoria' },
    { key: 'requester', header: 'Solicitante' },
    { key: 'cost-center', header: 'Centro de custo' },
    { key: 'value', header: 'Valor', align: 'end' },
    { key: 'workflow', header: 'Fluxo e etapa atual' },
    { key: 'status', header: 'Status' },
    { key: 'date', header: 'Data' },
    { key: 'actions', header: 'Ações' },
  ];

  readonly viewMode = signal<RequestViewMode>(lerModoVisualizacaoSolicitacoes());
  readonly kanbanColumns = KANBAN_COLUMNS;
  readonly currentTab = signal<RequestTab>('todas');
  readonly searchQuery = signal<string>('');
  readonly selectedCategory = signal<string>('TODAS');
  readonly selectedCostCenter = signal<string>('TODOS');
  readonly selectedFluxoId = signal<string>('TODOS');

  readonly availableFluxos = computed<Array<{ id: string; nome: string }>>(() => {
    const mapa = new Map<string, string>();
    for (const r of this.requestsService.requests()) {
      if (r.fluxoId && !mapa.has(r.fluxoId)) {
        mapa.set(r.fluxoId, r.fluxoDestinado?.nome || r.fluxoId);
      }
    }
    return Array.from(mapa.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  });
  readonly sortBy = signal<RequestSort>('recentes');
  readonly showKpis = signal<boolean>(true);
  readonly filtersExpanded = signal<boolean>(false);

  readonly activeFiltersCount = computed(
    () =>
      (this.selectedCategory() !== 'TODAS' ? 1 : 0) +
      (this.selectedCostCenter() !== 'TODOS' ? 1 : 0) +
      (this.selectedFluxoId() !== 'TODOS' ? 1 : 0) +
      (this.sortBy() !== 'recentes' ? 1 : 0),
  );

  toggleFilters(): void {
    this.filtersExpanded.update((v) => !v);
  }

  // Drag & Drop no Kanban
  readonly draggedRequestId = signal<string | null>(null);
  readonly dragOverColumn = signal<RequestStatus | null>(null);

  // Modal de Confirmação de Mudança de Status via Kanban (Ajuste / Reprovado / Aprovado)
  readonly isKanbanDecisionModalOpen = signal<boolean>(false);
  readonly kanbanDecisionRequest = signal<RequestItem | null>(null);
  readonly kanbanDecisionAction = signal<DecisionAction>('ajuste');
  readonly kanbanDecisionMotivo = signal<string>('');
  readonly kanbanDecisionError = signal<string | null>(null);
  readonly isKanbanDeciding = signal<boolean>(false);

  readonly headerTabs = computed<PageHeaderTab[]>(() => {
    const s = this.requestsService.stats();
    return [
      { id: 'todas', label: 'Todas', icon: 'apps', badge: s.total },
      { id: 'pendentes', label: 'Em Análise', icon: 'hourglass_top', badge: s.pendentes, badgeVariant: 'warning' },
      { id: 'aprovadas', label: 'Aprovadas', icon: 'verified', badge: s.aprovadas, badgeVariant: 'success' },
      { id: 'ajustes', label: 'Ajustes', icon: 'edit_note', badge: s.ajustes, badgeVariant: 'adjust' },
      { id: 'rejeitadas', label: 'Recusadas', icon: 'cancel', badge: s.rejeitadas, badgeVariant: 'danger' },
    ];
  });

  // Seleção e paginação
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly currentPage = signal<number>(1);
  readonly pageSize = signal<number>(10);

  // Drawers e Modais
  readonly isCreateModalOpen = signal<boolean>(false);
  readonly isCreateDrawerOpen = signal<boolean>(false);
  readonly isDetailDrawerOpen = signal<boolean>(false);
  readonly selectedRequest = signal<RequestItem | null>(null);
  readonly codigoCopiado = signal<'ok' | 'erro' | null>(null);
  private codigoCopiadoTimer?: ReturnType<typeof setTimeout>;

  // Modal / Modo de Edição pelo Solicitante
  readonly isEditModalOpen = signal<boolean>(false);
  readonly editingRequest = signal<RequestItem | null>(null);
  readonly editFormTitulo = signal<string>('');
  readonly editFormValor = signal<number | null>(null);
  readonly editFormValorDisplay = computed<string>(() => {
    const v = this.editFormValor();
    if (v === null || v === undefined || isNaN(v) || v <= 0) return '';
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);
  });
  readonly editFormCategoria = signal<string>('');
  readonly editFormCentroCustoId = signal<string>('');
  readonly editFormJustificativa = signal<string>('');
  readonly editFormFornecedor = signal<string>('');
  readonly editFormErrors = signal<Record<string, string>>({});
  readonly isSavingEdit = signal<boolean>(false);

  readonly isGlobalRequester = computed<boolean>(() => {
    const user = this.authService?.currentUser();
    if (!user) return true;
    if (user.email && user.email.toLowerCase() === 'dev@alcadas.com') return true;
    const globalRoles = [
      'DIRETOR',
      'DIRETOR_CFO',
      'DIRETORIA',
      'CFO',
      'ADMIN',
      'ADMINISTRADOR',
      'SUPER_USER',
    ];
    if (user.role && globalRoles.includes(user.role)) return true;
    if (user.roles?.some((r: string) => globalRoles.includes(r))) return true;
    return false;
  });

  readonly availableCostCenters = computed<CostCenterOption[]>(() => {
    const all = this.requestsService.costCenters();
    if (this.isGlobalRequester()) {
      return all;
    }

    const user = this.authService?.currentUser();
    if (!user) return all;

    const userCc = (user.costCenterId || '').toLowerCase().trim();
    const userDepId = (user.departmentId || '').toLowerCase().trim();
    const userDepName = (user.departmentName || '').toLowerCase().trim();

    if (!userCc && !userDepId && !userDepName) {
      return all;
    }

    const filtrados = all.filter((cc) => {
      const ccId = (cc.id || '').toLowerCase().trim();
      const ccCode = (cc.code || '').toLowerCase().trim();
      const ccNome = (cc.nome || '').toLowerCase().trim();
      const ccDept = (cc.departamento || '').toLowerCase().trim();

      const matchCc = Boolean(userCc && (ccId === userCc || ccCode === userCc));
      const matchDepId = Boolean(userDepId && ccId === userDepId);
      const matchDeptName = Boolean(
        userDepName &&
          ((ccDept &&
            (ccDept === userDepName ||
              ccDept.includes(userDepName) ||
              userDepName.includes(ccDept))) ||
            (ccNome &&
              (ccNome === userDepName ||
                ccNome.includes(userDepName) ||
                userDepName.includes(ccNome)))),
      );

      return matchCc || matchDepId || matchDeptName;
    });

    if (filtrados.length > 0) {
      return filtrados;
    }

    if (userCc || userDepName) {
      return [
        {
          id: user.costCenterId || user.departmentId || 'cc-user',
          code: user.costCenterId || 'CC-DEP',
          nome: user.departmentName || 'Meu Departamento',
          departamento: user.departmentName,
        },
      ];
    }

    return all;
  });

  readonly isCostCenterLocked = computed<boolean>(() => {
    return !this.isGlobalRequester() && this.availableCostCenters().length <= 1;
  });

  // Toast
  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'warning' | 'info'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Formulário de criação (US-02 / Modal Simples)
  readonly isSubmitting = signal<boolean>(false);
  readonly formTitulo = signal<string>('');
  readonly formCategoria = signal<string>(this.requestsService.categories[0]?.id ?? '');
  readonly formCentroCustoId = signal<string>('');
  readonly formValor = signal<number | null>(null);
  readonly formValorDisplay = computed<string>(() => {
    const v = this.formValor();
    if (v === null || v === undefined || isNaN(v) || v <= 0) return '';
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);
  });
  readonly formJustificativa = signal<string>('');
  readonly formErrors = signal<Record<string, string>>({});
  readonly justificativaMinima = JUSTIFICATIVA_MINIMA_ACIMA_DA_BASE;

  /** A justificativa longa só é exigida acima do limite base da categoria (RN02). */
  readonly exigeJustificativaLonga = computed(() => {
    const categoria = this.requestsService.categories.find((c) => c.id === this.formCategoria());
    return categoria !== undefined && (this.formValor() ?? 0) > categoria.limiteBase;
  });
  readonly limiteBaseDaCategoria = computed(
    () => this.requestsService.categories.find((c) => c.id === this.formCategoria())?.limiteBase ?? 0,
  );

  /** Conferência do valor digitado ("seis mil reais"), porque a máscara trabalha em centavos. */
  readonly valorEscrito = computed(() => valorPorExtenso(this.formValor()));

  /** Aviso de quantas aprovações o pedido terá; a API decide de fato ao criar (#179). */
  readonly previaAprovacao = computed(() =>
    this.requestsService.previaDeAprovacao(
      this.formValor(),
      this.formCentroCustoId(),
      this.formCategoria(),
    ),
  );

  // Detalhe: trilha (US-07) e decisão do aprovador (US-03)
  readonly trailRawBlocks = signal<EloAuditoriaDto[]>([]);
  readonly executionSteps = computed(() => {
    const request = this.selectedRequest();
    return request ? etapasDaSolicitacao(request) : [];
  });
  readonly trailSteps = signal<ApprovalStep[]>([]);
  readonly trailState = signal<LoadState>('carregando');
  readonly decisionMotivo = signal<string>('');
  readonly decisionError = signal<string | null>(null);
  readonly isDeciding = signal<boolean>(false);
  readonly motivoMinimo = MOTIVO_MINIMO_DA_DECISAO;

  /**
   * O que o aprovador pediu para corrigir: o motivo do último pedido de ajuste na trilha. Quando
   * o próprio motor de regras devolveu o pedido (teto excedido), usa o alerta gravado pela API (#180).
   */
  readonly motivoDoAjuste = computed<{ texto: string; autor: string | null } | null>(() => {
    const solicitacao = this.selectedRequest();
    if (!solicitacao || solicitacao.status !== 'EM_AJUSTE') return null;
    const pedido = [...this.trailSteps()]
      .reverse()
      .find((etapa) => etapa.status === 'AJUSTE' && etapa.comentario);
    if (pedido?.comentario) return { texto: pedido.comentario, autor: pedido.papel };
    if (solicitacao.alertaRisco) return { texto: solicitacao.alertaRisco, autor: null };
    return null;
  });

  /** "Corrigir pedido" só para o autor, como a API confere no T05 (#154). */
  readonly canFixSelected = computed(() => {
    const solicitacao = this.selectedRequest();
    const usuario = this.authService.currentUser();
    return (
      solicitacao !== null &&
      solicitacao.status === 'EM_AJUSTE' &&
      !!usuario?.id &&
      solicitacao.solicitante.id === usuario.id
    );
  });

  /** "Pedir novamente" no detalhe de um pedido aprovado ou rejeitado, só para o autor (#202). */
  readonly canRepeatSelected = computed(() =>
    podePedirNovamente(this.selectedRequest(), this.authService.currentUser()?.id),
  );

  /** Pedido de origem quando o formulário foi aberto por "Pedir novamente" (#202). */
  readonly pedidoDeOrigem = signal<PedidoRepetido | null>(null);

  /** Aviso de fracionamento: o que já entrou no mesmo centro e categoria em 30 dias (RF05). */
  readonly janelaDoPedido = computed(() => {
    if (!this.pedidoDeOrigem()) return null;
    const janela = janelaDeFracionamento(
      this.requestsService.requests(),
      this.formCentroCustoId(),
      this.formCategoria(),
    );
    return janela.quantidade > 0 ? janela : null;
  });

  // Cancelamento pelo autor (T06 / #120)
  readonly isCancelConfirmOpen = signal<boolean>(false);
  readonly cancelMotivo = signal<string>('');
  readonly cancelError = signal<string | null>(null);
  readonly isCancelling = signal<boolean>(false);

  /** Só o próprio autor, e só enquanto EM_AJUSTE (T06). A API confere de novo. */
  readonly canCancelSelected = computed(() => {
    const solicitacao = this.selectedRequest();
    const usuario = this.authService.currentUser();
    return (
      solicitacao !== null &&
      solicitacao.status === 'EM_AJUSTE' &&
      !!usuario?.id &&
      solicitacao.solicitante.id === usuario.id
    );
  });

  readonly stats = this.requestsService.stats;

  readonly suggestedWorkflow = computed<WorkflowDestination>(() =>
    fluxoDaAlcada(this.formValor() ?? 0, 'PENDENTE', this.requestsService.tiers()),
  );

  /** Pode decidir: aprovador, solicitação pendente e não ser o autor (SoD — CA-04.1). */
  readonly canDecideSelected = computed(() => {
    const solicitacao = this.selectedRequest();
    const usuario = this.authService.currentUser();
    return (
      solicitacao !== null &&
      solicitacao.status === 'PENDENTE' &&
      podeDecidir(usuario?.role) &&
      solicitacao.solicitante.id !== usuario?.id
    );
  });

  /**
   * Verifica se uma solicitação pertence ao usuário logado ou se o usuário tem privilégio de super admin / admin da empresa.
   */
  isRequestOwnedByCurrentUser(r: RequestItem): boolean {
    if (this.settingsService.isPlatformSuperAdmin()) return true;
    const user = this.authService.currentUser();
    if (!user) return true;
    // Administradores, Diretores e Gerentes Aprovadores da empresa podem ver as solicitações da organização
    const roleNormalized = (user.role || '').toUpperCase();
    const globalAdminRoles = [
      'ADMIN',
      'ADMINISTRADOR',
      'DIRETOR',
      'DIRETOR_CFO',
      'DIRETORIA',
      'CFO',
      'SUPER_USER',
      'APROVADOR_N2',
      'APROVADOR_N1',
    ];
    if (
      globalAdminRoles.includes(roleNormalized) ||
      user.roles?.some((r: string) => globalAdminRoles.includes(r.toUpperCase()))
    ) {
      return true;
    }
    const myId = user.id;
    const myEmail = (user.email || '').trim().toLowerCase();
    const myName = (user.name || '').trim().toLowerCase();

    return (
      (myId && r.solicitante.id === myId) ||
      (myEmail && r.solicitante.id?.toLowerCase() === myEmail) ||
      (myName && r.solicitante.nome?.trim().toLowerCase() === myName) ||
      r.solicitante.nome === 'Você'
    );
  }

  /**
   * Editar só o próprio pedido, PENDENTE ou EM_AJUSTE: o T05 recusa quem não é o autor (#154).
   * Não usa `isRequestOwnedByCurrentUser`, que libera gestores para a lista mostrar a empresa
   * inteira e por isso mostrava o botão a aprovadores (BUG-016, #184).
   */
  canEditRequest(r: RequestItem | null): boolean {
    if (!r) return false;
    if (r.status !== 'PENDENTE' && r.status !== 'EM_AJUSTE') return false;
    const usuario = this.authService.currentUser();
    return !!usuario?.id && r.solicitante?.id === usuario.id;
  }

  readonly filteredRequests = computed<RequestItem[]>(() => {
    const aba = this.currentTab();
    const busca = this.searchQuery().trim().toLowerCase();
    const categoria = this.selectedCategory();
    const centro = this.selectedCostCenter();
    const fluxoId = this.selectedFluxoId();

    const lista = this.requestsService.requests().filter(
      (r) =>
        this.isRequestOwnedByCurrentUser(r) &&
        (aba === 'todas' || r.status === STATUS_POR_ABA[aba]) &&
        (categoria === 'TODAS' || r.categoria === categoria) &&
        (centro === 'TODOS' || r.centroCustoId === centro) &&
        (fluxoId === 'TODOS' || r.fluxoId === fluxoId) &&
        (!busca ||
          [r.codigo, r.titulo, r.centroCustoNome, r.solicitante.nome].some((campo) =>
            campo.toLowerCase().includes(busca),
          )),
    );
    return ordenar(lista, this.sortBy());
  });

  readonly paginatedRequests = computed<RequestItem[]>(() => {
    const inicio = (this.currentPage() - 1) * this.pageSize();
    return this.filteredRequests().slice(inicio, inicio + this.pageSize());
  });

  readonly totalPages = computed<number>(() =>
    Math.max(1, Math.ceil(this.filteredRequests().length / this.pageSize())),
  );

  readonly isAllSelected = computed<boolean>(() => {
    const itens = this.paginatedRequests();
    const selecionados = this.selectedIds();
    return itens.length > 0 && itens.every((item) => selecionados.has(item.id));
  });

  readonly kanbanGroups = computed<Record<RequestStatus, RequestItem[]>>(() => {
    const groups: Record<RequestStatus, RequestItem[]> = {
      PENDENTE: [],
      EM_AJUSTE: [],
      APROVADA: [],
      REJEITADA: [],
    };
    for (const req of this.filteredRequests()) {
      groups[req.status]?.push(req);
    }
    return groups;
  });

  setViewMode(mode: RequestViewMode): void {
    this.viewMode.set(mode);
  }

  canDecideRequest(req: RequestItem): boolean {
    const usuario = this.authService.currentUser();
    return (
      req.status === 'PENDENTE' &&
      podeDecidir(usuario?.role) &&
      req.solicitante.id !== usuario?.id
    );
  }

  onDragStart(event: DragEvent, req: RequestItem): void {
    this.draggedRequestId.set(req.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', req.id);
    }
  }

  onDragEnd(): void {
    this.draggedRequestId.set(null);
    this.dragOverColumn.set(null);
  }

  onDragOverColumn(event: DragEvent, status: RequestStatus): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.dragOverColumn() !== status) {
      this.dragOverColumn.set(status);
    }
  }

  onDragLeaveColumn(event: DragEvent, status: RequestStatus): void {
    const currentTarget = event.currentTarget as HTMLElement | null;
    const related = event.relatedTarget as Node | null;
    if (currentTarget && related && currentTarget.contains(related)) {
      return;
    }
    if (this.dragOverColumn() === status) {
      this.dragOverColumn.set(null);
    }
  }

  onDropOnColumn(event: DragEvent, targetStatus: RequestStatus): void {
    event.preventDefault();
    const droppedId = this.draggedRequestId() || event.dataTransfer?.getData('text/plain') || null;
    this.draggedRequestId.set(null);
    this.dragOverColumn.set(null);

    if (!droppedId) return;
    const req = this.filteredRequests().find((r) => r.id === droppedId);
    if (!req || req.status === targetStatus) return;

    if (targetStatus === 'PENDENTE') {
      if (req.status === 'EM_AJUSTE' && this.canEditRequest(req)) {
        this.openEditModal(req);
      } else {
        this.showToast(
          'Somente solicitações "Em Ajustes" podem retornar para "Em Análise" após edição do solicitante.',
          'warning',
        );
      }
      return;
    }

    const actionByStatus: Record<Exclude<RequestStatus, 'PENDENTE'>, DecisionAction> = {
      EM_AJUSTE: 'ajuste',
      REJEITADA: 'rejeitar',
      APROVADA: 'aprovar',
    };
    const action = actionByStatus[targetStatus];

    if (req.status !== 'PENDENTE') {
      this.showToast(
        'Apenas solicitações "Em Análise" podem ser movidas para deliberação.',
        'warning',
      );
      return;
    }

    if (!this.canDecideRequest(req)) {
      this.showToast(
        'Ação bloqueada pelas regras de governança (SoD): você precisa ter perfil aprovador e não ser o autor do pedido.',
        'warning',
      );
      return;
    }

    this.openKanbanDecisionModal(req, action);
  }

  openKanbanDecisionModal(req: RequestItem, action: DecisionAction): void {
    this.kanbanDecisionRequest.set(req);
    this.kanbanDecisionAction.set(action);
    this.kanbanDecisionMotivo.set('');
    this.kanbanDecisionError.set(null);
    this.isKanbanDecisionModalOpen.set(true);
  }

  closeKanbanDecisionModal(): void {
    if (this.isKanbanDeciding()) return;
    this.isKanbanDecisionModalOpen.set(false);
    this.kanbanDecisionRequest.set(null);
    this.kanbanDecisionMotivo.set('');
    this.kanbanDecisionError.set(null);
  }

  confirmKanbanDecision(): void {
    const req = this.kanbanDecisionRequest();
    if (!req) return;
    const acao = this.kanbanDecisionAction();
    const motivo = this.kanbanDecisionMotivo().trim();

    if (acao !== 'aprovar' && motivo.length < MOTIVO_MINIMO_DA_DECISAO) {
      this.kanbanDecisionError.set(
        `Informe um motivo com pelo menos ${MOTIVO_MINIMO_DA_DECISAO} caracteres para registrar na auditoria.`,
      );
      return;
    }

    this.kanbanDecisionError.set(null);
    this.isKanbanDeciding.set(true);
    this.requestsService
      .decide(req, acao, acao === 'aprovar' ? motivo || undefined : motivo)
      .subscribe({
        next: (atualizada) => {
          this.isKanbanDeciding.set(false);
          this.isKanbanDecisionModalOpen.set(false);
          this.kanbanDecisionRequest.set(null);
          this.kanbanDecisionMotivo.set('');
          if (this.selectedRequest()?.id === atualizada.id) {
            this.selectedRequest.set(atualizada);
            this.loadTrail(atualizada.id);
          }
          this.showToast(`Solicitação ${atualizada.codigo} ${MENSAGEM_DE_SUCESSO[acao]}.`, 'success');
        },
        error: (erro: unknown) => {
          this.isKanbanDeciding.set(false);
          this.kanbanDecisionError.set(mensagemDeErroDaApi(erro));
        },
      });
  }

  getPriorityMeta(priority?: RequestPriority): { label: string; className: string } {
    switch (priority) {
      case 'CRITICA':
        return { label: 'Crítica', className: 'prio-critica' };
      case 'ALTA':
        return { label: 'Alta', className: 'prio-alta' };
      case 'BAIXA':
        return { label: 'Baixa', className: 'prio-baixa' };
      default:
        return { label: 'Média', className: 'prio-media' };
    }
  }

  getInitials(name: string): string {
    const parts = (name || 'US').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  /** "Aprovação 1 de 3", sem contar a Submissão como etapa (#198). */
  resumoDoAndamento(req: RequestItem): string {
    return montarProgresso(req.fluxoDestinado, req.status).resumo;
  }

  getWorkflowProgress(req: RequestItem): number {
    const { aprovacaoAtual, totalAprovacoes } = montarProgresso(req.fluxoDestinado, req.status);
    if (req.status === 'APROVADA') return 100;
    return totalAprovacoes ? Math.round((aprovacaoAtual / totalAprovacoes) * 100) : 0;
  }

  ngOnInit(): void {
    this.requestsService.load();
    this.requestsService.startPolling(8000);

    const aplicarQueryParams = (params: Record<string, unknown> | undefined) => {
      if (!params) return;
      const busca = params['q'];
      if (typeof busca === 'string' && busca.trim()) {
        this.searchQuery.set(busca.trim());
        this.currentPage.set(1);
      }
      const status = typeof params['status'] === 'string' ? params['status'].toUpperCase() : '';
      const mapaAba: Record<string, RequestTab> = {
        PENDENTE: 'pendentes',
        EM_AJUSTE: 'ajustes',
        APROVADA: 'aprovadas',
        REJEITADA: 'rejeitadas',
      };
      if (mapaAba[status]) {
        this.currentTab.set(mapaAba[status]);
        this.currentPage.set(1);
      }
      // `?abrir=<id>`: o painel do solicitante abre o detalhe de um pedido (#200).
      const abrir = params['abrir'];
      if (typeof abrir === 'string' && abrir.trim()) {
        this.pedidoParaAbrir.set(abrir.trim());
      }
    };

    aplicarQueryParams(this.route.snapshot?.queryParams);
    this.queryParamsSub = this.route.queryParams?.subscribe((params) => aplicarQueryParams(params)) ?? null;

    this.pollingSub = this.requestsService.statusEvents$.subscribe((event) => {
      if (!this.isRequestOwnedByCurrentUser(event.request)) {
        return;
      }

      switch (event.type) {
        case 'APROVADA':
          this.showToast(`Sua solicitação ${event.request.codigo} foi aprovada!`, 'success');
          break;
        case 'REJEITADA':
          this.showToast(`Sua solicitação ${event.request.codigo} foi recusada pelo aprovador.`, 'warning');
          break;
        case 'EM_AJUSTE':
          this.showToast(`A solicitação ${event.request.codigo} foi devolvida para ajustes.`, 'info');
          break;
        case 'AVANCO_ETAPA':
          this.showToast(
            `Solicitação ${event.request.codigo} avançou no fluxo. ${this.resumoDoAndamento(event.request)}.`,
            'info',
          );
          break;
      }
    });

    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          this.requestsService.loadSilent().subscribe();
          this.requestsService.loadCostCenters().subscribe();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
      window.addEventListener('focus', this.visibilityListener);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.codigoCopiadoTimer);
    this.trailSubscription?.unsubscribe();
    this.requestsService.stopPolling();
    this.pollingSub?.unsubscribe();
    this.pollingSub = null;
    this.queryParamsSub?.unsubscribe();
    this.queryParamsSub = null;
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      window.removeEventListener('focus', this.visibilityListener);
      this.visibilityListener = null;
    }
    this.clearToastTimer();
  }

  reload(): void {
    this.requestsService.load();
  }

  // Filtros
  setTab(tab: RequestTab): void {
    this.currentTab.set(tab);
    this.currentPage.set(1);
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
    this.currentPage.set(1);
  }

  setCategoryFilter(categoria: string): void {
    this.selectedCategory.set(categoria);
    this.currentPage.set(1);
  }

  setCostCenterFilter(centro: string): void {
    this.selectedCostCenter.set(centro);
    this.currentPage.set(1);
  }

  setFluxoFilter(fluxoId: string): void {
    this.selectedFluxoId.set(fluxoId);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.setTab('todas');
    this.setSearchQuery('');
    this.setCategoryFilter('TODAS');
    this.setCostCenterFilter('TODOS');
    this.setFluxoFilter('TODOS');
  }

  setSortBy(sort: RequestSort): void {
    this.sortBy.set(sort);
  }

  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
  }

  // Seleção
  toggleSelectAll(): void {
    const selecionados = new Set(this.selectedIds());
    const itens = this.paginatedRequests();
    const marcar = !this.isAllSelected();
    for (const item of itens) {
      if (marcar) {
        selecionados.add(item.id);
      } else {
        selecionados.delete(item.id);
      }
    }
    this.selectedIds.set(selecionados);
  }

  toggleSelect(id: string): void {
    const selecionados = new Set(this.selectedIds());
    if (!selecionados.delete(id)) {
      selecionados.add(id);
    }
    this.selectedIds.set(selecionados);
  }

  // Criação (Modal e Drawer)
  openCreateModal(): void {
    this.resetCreateForm();
    this.isCreateModalOpen.set(true);
    this.isCreateDrawerOpen.set(true);
    this.limitsService?.loadFromBackend();
    this.requestsService.loadCostCenters().subscribe((ccs) => {
      if (!this.formCentroCustoId() && ccs.length > 0) {
        this.formCentroCustoId.set(ccs[0].id);
      }
    });
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
    this.isCreateDrawerOpen.set(false);
    this.pedidoDeOrigem.set(null);
  }

  /**
   * Abre o formulário com título, centro e categoria do pedido anterior. Valor e justificativa
   * ficam em branco e passam pelas mesmas validações de um pedido novo (CA-02.1, #202).
   */
  pedirNovamente(pedido: RequestItem): void {
    const repetido = montarPedidoRepetido(pedido);
    this.closeDetailDrawer();
    this.openCreateModal();
    this.formTitulo.set(repetido.titulo);
    this.formCentroCustoId.set(repetido.centroCustoId);
    this.formCategoria.set(repetido.categoria);
    this.pedidoDeOrigem.set(repetido);
  }

  openCreateDrawer(): void {
    this.openCreateModal();
  }

  closeCreateDrawer(): void {
    this.closeCreateModal();
  }

  iniciarTourCriarSolicitacao(): void {
    this.tourService.startTour('criar-solicitacao');
  }

  onValorInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const cleanDigits = input.value.replace(/\D/g, '');
    if (!cleanDigits) {
      this.formValor.set(null);
      input.value = '';
      return;
    }
    const numericValue = parseInt(cleanDigits, 10) / 100;
    this.formValor.set(numericValue);
    input.value = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numericValue);
  }

  onEditValorInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const cleanDigits = input.value.replace(/\D/g, '');
    if (!cleanDigits) {
      this.editFormValor.set(null);
      input.value = '';
      return;
    }
    const numericValue = parseInt(cleanDigits, 10) / 100;
    this.editFormValor.set(numericValue);
    input.value = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numericValue);
  }

  submitNewRequest(): void {
    const erros = this.validarFormulario();
    this.formErrors.set(erros);
    if (Object.keys(erros).length > 0) {
      return;
    }

    this.isSubmitting.set(true);
    this.requestsService
      .create({
        titulo: this.formTitulo().trim() || undefined,
        centroCustoId: this.formCentroCustoId(),
        categoria: this.formCategoria(),
        valor: this.formValor() ?? 0,
        justificativa: this.formJustificativa().trim(),
      })
      .subscribe({
        next: (criada) => {
          this.isSubmitting.set(false);
          this.closeCreateModal();
          this.showToast(`Solicitação ${criada.codigo} criada e enviada para aprovação.`, 'success');
          this.openDetailDrawer(criada);
        },
        error: (erro: unknown) => {
          this.isSubmitting.set(false);
          this.formErrors.set({ geral: mensagemDeErroDaApi(erro) });
        },
      });
  }

  // Detalhe e trilha
  openDetailDrawer(request: RequestItem): void {
    this.selectedRequest.set(request);
    this.decisionMotivo.set('');
    this.decisionError.set(null);
    this.abortCancel();
    this.isDetailDrawerOpen.set(true);
    this.loadTrail(request.id);
  }

  closeDetailDrawer(): void {
    this.trailSubscription?.unsubscribe();
    this.isDetailDrawerOpen.set(false);
    this.selectedRequest.set(null);
    this.codigoCopiado.set(null);
    this.abortCancel();
  }

  askCancel(): void {
    this.cancelMotivo.set('');
    this.cancelError.set(null);
    this.isCancelConfirmOpen.set(true);
  }

  abortCancel(): void {
    this.isCancelConfirmOpen.set(false);
    this.cancelMotivo.set('');
    this.cancelError.set(null);
  }

  confirmCancel(): void {
    const solicitacao = this.selectedRequest();
    if (!solicitacao || !this.canCancelSelected()) {
      return;
    }
    this.cancelError.set(null);
    this.isCancelling.set(true);
    this.requestsService.cancel(solicitacao, this.cancelMotivo().trim()).subscribe({
      next: (atualizada) => {
        this.isCancelling.set(false);
        this.isCancelConfirmOpen.set(false);
        this.selectedRequest.set(atualizada);
        this.loadTrail(atualizada.id);
        this.showToast(`Solicitação ${atualizada.codigo} cancelada. O registro continua na trilha de auditoria.`, 'info');
      },
      error: (erro: unknown) => {
        this.isCancelling.set(false);
        this.cancelError.set(mensagemDeErroDaApi(erro));
      },
    });
  }

  /** Copia o código da solicitação e mostra o resultado no próprio botão por 2 s (#120). */
  async copiarCodigo(codigo: string): Promise<void> {
    clearTimeout(this.codigoCopiadoTimer);
    try {
      await navigator.clipboard.writeText(codigo);
      this.codigoCopiado.set('ok');
    } catch {
      this.codigoCopiado.set('erro');
    }
    this.codigoCopiadoTimer = setTimeout(() => this.codigoCopiado.set(null), 2000);
  }

  loadTrail(id: string): void {
    this.trailSubscription?.unsubscribe();
    this.trailSteps.set([]);
    this.trailRawBlocks.set([]);
    this.trailState.set('carregando');
    this.trailSubscription = this.requestsService.loadRawTrail(id).subscribe({
      next: (elos) => {
        this.trailRawBlocks.set(elos);
        this.trailSteps.set(etapasDaTrilha(elos));
        this.trailState.set('pronto');
      },
      error: () => this.trailState.set('erro'),
    });
  }

  // Decisão (T02 a T04)
  decide(acao: DecisionAction): void {
    const solicitacao = this.selectedRequest();
    if (!solicitacao) {
      return;
    }
    const motivo = this.decisionMotivo().trim();
    if (acao !== 'aprovar' && motivo.length < MOTIVO_MINIMO_DA_DECISAO) {
      this.decisionError.set(`Informe um motivo com pelo menos ${MOTIVO_MINIMO_DA_DECISAO} caracteres.`);
      return;
    }

    this.decisionError.set(null);
    this.isDeciding.set(true);
    this.requestsService.decide(solicitacao, acao, acao === 'aprovar' ? undefined : motivo).subscribe({
      next: (atualizada) => {
        this.isDeciding.set(false);
        this.selectedRequest.set(atualizada);
        this.decisionMotivo.set('');
        this.loadTrail(atualizada.id);
        this.showToast(`Solicitação ${atualizada.codigo} ${MENSAGEM_DE_SUCESSO[acao]}.`, 'success');
      },
      error: (erro: unknown) => {
        this.isDeciding.set(false);
        this.decisionError.set(mensagemDeErroDaApi(erro));
      },
    });
  }

  openEditModal(req: RequestItem, event?: Event): void {
    if (event) event.stopPropagation();
    this.editingRequest.set(req);
    this.editFormTitulo.set(req.titulo);
    this.editFormValor.set(req.valor);
    this.editFormCategoria.set(req.categoria);
    this.editFormCentroCustoId.set(req.centroCustoId);
    this.editFormJustificativa.set(req.descricao);
    this.editFormFornecedor.set(req.fornecedor || '');
    this.editFormErrors.set({});
    this.isEditModalOpen.set(true);
  }

  closeEditModal(): void {
    this.isEditModalOpen.set(false);
    this.editingRequest.set(null);
    this.editFormErrors.set({});
  }

  saveEditRequest(): void {
    const req = this.editingRequest();
    if (!req) return;

    const errors: Record<string, string> = {};
    const valor = this.editFormValor();
    const titulo = this.editFormTitulo().trim();
    const justificativa = this.editFormJustificativa().trim();

    if (!titulo) errors['titulo'] = 'Informe o título da solicitação.';
    if (!this.editFormCentroCustoId()) errors['centroCusto'] = 'Selecione o centro de custo.';
    if (!this.editFormCategoria()) errors['categoria'] = 'Selecione a categoria.';
    if (valor === null || !(valor > 0)) errors['valor'] = 'Informe um valor válido maior que zero.';
    if (!justificativa) errors['justificativa'] = 'Informe a justificativa.';

    this.editFormErrors.set(errors);
    if (Object.keys(errors).length > 0) return;

    this.isSavingEdit.set(true);
    this.requestsService
      .resubmit(req.id, {
        titulo,
        descricao: justificativa,
        categoria: this.editFormCategoria(),
        centroCustoId: this.editFormCentroCustoId(),
        valor: valor ?? req.valor,
        fornecedor: this.editFormFornecedor().trim() || undefined,
      })
      .subscribe({
        next: (atualizado) => {
          this.isSavingEdit.set(false);
          this.closeEditModal();
          if (this.selectedRequest()?.id === req.id) {
            this.selectedRequest.set(atualizado);
            this.loadTrail(atualizado.id);
          }
          this.showToast(
            `Solicitação ${atualizado.codigo} atualizada e reenviada com sucesso para a esteira!`,
            'success',
          );
        },
        error: (erro: unknown) => {
          this.isSavingEdit.set(false);
          const mensagem = mensagemDeErroDaApi(erro);
          this.editFormErrors.set({
            geral: mensagem,
            ...(mensagem.toLowerCase().includes('valor') || mensagem.toLowerCase().includes('limite')
              ? { valor: mensagem }
              : {}),
          });
        },
      });
  }

  // Apresentação
  getStatusBadgeClass(status: RequestStatus): string {
    const classes: Record<RequestStatus, string> = {
      APROVADA: 'badge-success',
      PENDENTE: 'badge-warning',
      EM_AJUSTE: 'badge-adjust',
      REJEITADA: 'badge-danger',
    };
    return classes[status];
  }

  getStatusBadgeVariant(status: RequestStatus): 'success' | 'warning' | 'neutral' {
    if (status === 'APROVADA') return 'success';
    return status === 'PENDENTE' ? 'warning' : 'neutral';
  }

  getStepStatusIcon(step: ApprovalStep): string {
    const icones: Record<ApprovalStep['status'], string> = {
      CONCLUIDA: 'check_circle',
      EM_ANALISE: 'hourglass_top',
      AJUSTE: 'edit_note',
      REJEITADA: 'cancel',
      PENDENTE: 'radio_button_unchecked',
    };
    return icones[step.status];
  }

  toggleKpis(): void {
    this.showKpis.update((visivel) => !visivel);
  }

  canAccessAudit(): boolean {
    return this.settingsService.canCurrentUserAccessUrl('/auditoria');
  }

  canOpenWorkflowEditor(req: RequestItem | null): boolean {
    if (!req?.fluxoId) return false;
    if (req.fluxoId.startsWith('tier-') || req.fluxoId === 'wf-padrao') return false;
    return this.settingsService.canCurrentUserAccessUrl('/alcadas/minhas-alcadas');
  }

  goToWorkflowEditor(req: RequestItem): void {
    if (!req.fluxoId) return;
    void this.router.navigate(['/alcadas/editor', req.fluxoId]);
  }

  exportarCsv(): void {
    const itens = this.filteredRequests();
    if (itens.length === 0) {
      this.showToast('Nenhuma solicitação visível para exportar.', 'warning');
      return;
    }

    const cabecalho = [
      'Código',
      'Título',
      'Categoria',
      'Centro de Custo',
      'Valor (BRL)',
      'Status',
      'Fluxo',
      'Data',
    ];

    const linhas = [
      cabecalho.map(escaparCampoCsv).join(';'),
      ...itens.map((item) =>
        [
          item.codigo,
          item.titulo,
          item.categoriaLabel,
          item.centroCustoNome,
          item.valor.toFixed(2).replace('.', ','),
          item.statusLabel,
          item.fluxoDestinado.nome,
          new Date(item.dataCriacao).toLocaleDateString('pt-BR'),
        ]
          .map(escaparCampoCsv)
          .join(';'),
      ),
    ];

    const csv = '\uFEFF' + linhas.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const hoje = new Date().toISOString().slice(0, 10);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `solicitacoes-${hoje}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    this.showToast(
      `${itens.length} ${itens.length === 1 ? 'solicitação exportada' : 'solicitações exportadas'} em CSV.`,
      'success',
    );
  }

  showToast(message: string, type: 'success' | 'warning' | 'info' = 'success'): void {
    this.clearToastTimer();
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 4000);
  }

  closeToast(): void {
    this.clearToastTimer();
    this.toastMessage.set(null);
  }

  private clearToastTimer(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
  }

  private resetCreateForm(): void {
    this.formTitulo.set('');
    const ccs = this.availableCostCenters();
    this.formCentroCustoId.set(ccs[0]?.id ?? '');
    this.formCategoria.set(this.requestsService.categories[0]?.id ?? 'TI');
    this.formValor.set(null);
    this.formJustificativa.set('');
    this.formErrors.set({});
    this.pedidoDeOrigem.set(null);
  }

  private validarFormulario(): Record<string, string> {
    const erros: Record<string, string> = {};
    const valor = this.formValor();
    const justificativa = this.formJustificativa().trim();

    if (!this.formCentroCustoId()) {
      erros['centroCusto'] = 'Selecione o centro de custo.';
    }
    if (!this.formCategoria()) {
      erros['categoria'] = 'Selecione a categoria da despesa.';
    }
    if (valor === null || !(valor > 0) || !temAteDuasCasasDecimais(valor)) {
      erros['valor'] = 'Informe um valor maior que R$ 0,00, com até 2 casas decimais.';
    }
    if (!justificativa) {
      erros['justificativa'] = 'Informe a justificativa da solicitação.';
    } else if (!justificativaSuficiente(this.formCategoria(), valor ?? 0, justificativa)) {
      erros['justificativa'] =
        `Acima do limite da categoria, a justificativa exige ao menos ${JUSTIFICATIVA_MINIMA_ACIMA_DA_BASE} caracteres (atual: ${justificativa.length}).`;
    }
    return erros;
  }
}

function lerModoVisualizacaoSolicitacoes(): RequestViewMode {
  try {
    const salvo = localStorage.getItem('alcadas.pref.requestsView');
    if (salvo === 'kanban' || salvo === 'table') return salvo;
  } catch {
    // ignora se localStorage estiver indisponível
  }
  return 'table';
}

function temAteDuasCasasDecimais(valor: number): boolean {
  return Math.abs(Math.round(valor * 100) - valor * 100) < 1e-6;
}

function escaparCampoCsv(valor: string): string {
  const texto = String(valor ?? '');
  if (texto.includes(';') || texto.includes('"') || texto.includes('\n') || texto.includes('\r')) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

function ordenar(lista: RequestItem[], criterio: RequestSort): RequestItem[] {
  const comparadores: Record<RequestSort, (a: RequestItem, b: RequestItem) => number> = {
    maior_valor: (a, b) => b.valor - a.valor,
    menor_valor: (a, b) => a.valor - b.valor,
    recentes: (a, b) => new Date(b.dataCriacao).getTime() - new Date(a.dataCriacao).getTime(),
  };
  return [...lista].sort(comparadores[criterio]);
}
