import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { EloAuditoriaDto } from '@alcadas-core/models';
import {
  PageHeaderComponent,
  PageHeaderTab,
} from '../../shared/components/page-header/page-header.component';
import { AuditTrailGraphComponent } from '../../shared/components/audit-trail-graph/audit-trail-graph.component';
import { RightDrawerComponent } from '../../shared/components/right-drawer/right-drawer.component';
import {
  DigitalSignatureModalComponent,
  SignatureConfirmation,
} from './components/digital-signature-modal/digital-signature-modal.component';
import { RequestsService } from '../requests/services/requests.service';
import { RequestItem, RequestPriority, RequestStatus } from '../requests/requests.models';
import { alertasDeRegra } from '../requests/requests.mapper';
import { AuthService } from '../../core/auth/auth.service';
import { SettingsService } from '../settings/services/settings.service';
import { montarProgresso } from '../../shared/components/progresso-aprovacao/progresso-aprovacao';

function lerModoVisualizacaoAprovacoes(): 'kanban' | 'list' {
  try {
    const salvo = localStorage.getItem('alcadas.pref.approvalsView');
    if (salvo === 'kanban' || salvo === 'list') return salvo;
  } catch {
    // ignora se localStorage estiver indisponível
  }
  return 'kanban';
}

import { MOTIVO_MINIMO_DA_DECISAO } from '../requests/requests.models';

export type ApprovalsTab = 'pendentes' | 'ajustes' | 'aprovadas' | 'todas';

export interface ApprovalStatusGroupConfig {
  status: RequestStatus;
  title: string;
  dotColor: string;
  headerBg: string;
  titleColor: string;
}

export const APPROVAL_STATUS_GROUPS: ApprovalStatusGroupConfig[] = [
  {
    status: 'PENDENTE',
    title: 'Para Deliberar',
    dotColor: '#64748b',
    headerBg: '#f1f5f9',
    titleColor: '#334155',
  },
  {
    status: 'EM_AJUSTE',
    title: 'Em Revisão',
    dotColor: '#8b5cf6',
    headerBg: '#f5f3ff',
    titleColor: '#5b21b6',
  },
  {
    status: 'APROVADA',
    title: 'Aprovadas',
    dotColor: '#10b981',
    headerBg: '#ecfdf5',
    titleColor: '#065f46',
  },
  {
    status: 'REJEITADA',
    title: 'Recusadas',
    dotColor: '#f59e0b',
    headerBg: '#fffbeb',
    titleColor: '#92400e',
  },
];

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PageHeaderComponent,
    AuditTrailGraphComponent,
    RightDrawerComponent,
    DigitalSignatureModalComponent,
  ],
  templateUrl: './approvals.component.html',
  styleUrl: './approvals.component.scss',
})
export class ApprovalsComponent implements OnInit, OnDestroy {
  readonly requestsService = inject(RequestsService);
  protected readonly alertasDeRegra = alertasDeRegra;
  private readonly authService = inject(AuthService);
  private readonly settingsService = inject(SettingsService);

  private pollingSub: Subscription | null = null;
  private visibilityListener: (() => void) | null = null;

  // Filtros e Navegação
  readonly viewMode = signal<'kanban' | 'list'>(lerModoVisualizacaoAprovacoes());
  readonly currentTab = signal<ApprovalsTab>('todas');
  readonly statusGroups = APPROVAL_STATUS_GROUPS;
  readonly collapsedGroups = signal<Set<RequestStatus>>(new Set());

  // Drag & Drop no Kanban de Aprovações
  readonly draggedRequestId = signal<string | null>(null);
  readonly dragOverColumn = signal<RequestStatus | null>(null);
  readonly searchQuery = signal<string>('');
  readonly selectedDepartment = signal<string>('TODOS');
  readonly selectedCategory = signal<string>('TODAS');
  readonly selectedCostCenter = signal<string>('TODOS');
  readonly selectedFluxoId = signal<string>('TODOS');
  readonly selectedPriority = signal<string>('TODAS');
  readonly sortBy = signal<'recentes' | 'maior_valor' | 'menor_valor' | 'prioridade'>('recentes');
  readonly showKpis = signal<boolean>(true);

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

  readonly onlySlaCritical = signal<boolean>(false);
  readonly filtersExpanded = signal<boolean>(false);

  readonly activeFiltersCount = computed(
    () =>
      (this.selectedDepartment() !== 'TODOS' ? 1 : 0) +
      (this.selectedCategory() !== 'TODAS' ? 1 : 0) +
      (this.selectedCostCenter() !== 'TODOS' ? 1 : 0) +
      (this.selectedFluxoId() !== 'TODOS' ? 1 : 0) +
      (this.onlySlaCritical() ? 1 : 0) +
      (this.sortBy() !== 'recentes' ? 1 : 0),
  );

  toggleFilters(): void {
    this.filtersExpanded.update((v) => !v);
  }

  readonly slaCriticalCount = computed(
    () => this.approvalEligibleRequests().filter((r) => this.isSlaCritical(r)).length,
  );

  readonly hasActiveFilters = computed(
    () =>
      Boolean(this.searchQuery().trim()) ||
      this.selectedDepartment() !== 'TODOS' ||
      this.selectedCategory() !== 'TODAS' ||
      this.selectedCostCenter() !== 'TODOS' ||
      this.selectedFluxoId() !== 'TODOS' ||
      this.onlySlaCritical() ||
      this.sortBy() !== 'recentes',
  );

  isSlaCritical(req: RequestItem): boolean {
    if (req.status !== 'PENDENTE' || !req.slaExpiraEm) return false;
    const expiraMs = Date.parse(req.slaExpiraEm);
    if (!Number.isFinite(expiraMs)) return false;
    return expiraMs <= Date.now() + 4 * 3600_000;
  }

  toggleSlaCriticalFilter(): void {
    this.onlySlaCritical.update((v) => !v);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.selectedDepartment.set('TODOS');
    this.selectedCategory.set('TODAS');
    this.selectedCostCenter.set('TODOS');
    this.selectedFluxoId.set('TODOS');
    this.selectedPriority.set('TODAS');
    this.onlySlaCritical.set(false);
    this.sortBy.set('recentes');
    this.currentPage.set(1);
  }

  setFluxoFilter(fluxoId: string): void {
    this.selectedFluxoId.set(fluxoId);
    this.currentPage.set(1);
  }

  // Seleção e Paginação
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly currentPage = signal<number>(1);
  readonly pageSize = signal<number>(10);

  // Inspeção no Drawer
  readonly selectedRequest = signal<RequestItem | null>(null);
  readonly isDetailDrawerOpen = signal<boolean>(false);

  // Menu de Ações por Linha
  readonly openMenuId = signal<string | null>(null);

  toggleActionsMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.openMenuId.update((current) => (current === id ? null : id));
  }

  closeActionsMenu(): void {
    this.openMenuId.set(null);
  }

  onActionSelect(req: RequestItem, selectEl: HTMLSelectElement): void {
    const action = selectEl.value;
    selectEl.value = '';
    if (!action) return;

    switch (action) {
      case 'aprovar':
      case 'assinar':
        this.openSignModal(req);
        break;
      case 'validar':
        this.openValidateModal(req);
        break;
      case 'revisar':
        this.openAdjustmentModal(req);
        break;
      case 'rejeitar':
        this.openRejectModal(req);
        break;
      case 'trilha':
        this.openDetailDrawer(req);
        break;
    }
  }

  // Modal de Assinatura Digital
  readonly signingRequest = signal<RequestItem | null>(null);
  readonly isSignModalOpen = signal<boolean>(false);
  readonly isBatchSignMode = signal<boolean>(false);

  // Modal de Validação Técnica
  readonly validatingRequest = signal<RequestItem | null>(null);
  readonly validationNote = signal<string>(
    'Conformidade técnica e orçamentária atestada em conformidade com o regimento interno de governança.'
  );

  // Modal de Ajuste / Revisão
  readonly adjustingRequest = signal<RequestItem | null>(null);
  readonly motivoMinimo = MOTIVO_MINIMO_DA_DECISAO;
  readonly adjustmentReason = signal<string>('');

  // Modal de Rejeição / Negativa
  readonly rejectingRequest = signal<RequestItem | null>(null);
  readonly rejectionReason = signal<string>('');

  // Notificações Toast
  readonly toast = signal<{
    title: string;
    message: string;
    type: 'success' | 'warning' | 'error' | 'info';
  } | null>(null);

  // Alçada do gestor autenticado
  readonly authorizedLimit = 50000;

  constructor() {
    this.requestsService.ensureLoaded();
    effect(() => {
      const mode = this.viewMode();
      try {
        localStorage.setItem('alcadas.pref.approvalsView', mode);
      } catch {
        // ignora se localStorage estiver indisponível
      }
    });
  }

  ngOnInit(): void {
    this.requestsService.startPolling(8000);

    this.pollingSub = this.requestsService.statusEvents$.subscribe((event) => {
      if (event.type === 'NOVA' && event.request.status === 'PENDENTE') {
        this.triggerToast(
          'Nova Demanda',
          `Solicitação ${event.request.codigo} aguardando sua revisão.`,
          'info'
        );
      }
    });

    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        if (document.visibilityState === 'visible') {
          this.requestsService.loadSilent().subscribe();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }
  }

  ngOnDestroy(): void {
    this.requestsService.stopPolling();
    this.pollingSub?.unsubscribe();
    this.pollingSub = null;
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  // Abas do PageHeader
  readonly headerTabs = computed<PageHeaderTab[]>(() => {
    return [
      {
        id: 'pendentes',
        label: 'Para Deliberar',
        icon: 'hourglass_top',
        badge: this.pendingCount(),
        badgeVariant: 'warning',
      },
      {
        id: 'ajustes',
        label: 'Em Revisão',
        icon: 'edit_note',
        badge: this.adjustmentCount(),
        badgeVariant: this.adjustmentCount() > 0 ? 'warning' : 'neutral',
      },
      {
        id: 'aprovadas',
        label: 'Aprovadas',
        icon: 'verified',
        badge: this.approvedCount(),
        badgeVariant: 'success',
      },
      {
        id: 'todas',
        label: 'Todas',
        icon: 'list_alt',
        badge: this.requestsService.requests().length,
        badgeVariant: 'neutral',
      },
    ];
  });

  /**
   * Lista de solicitações elegíveis para aprovação.
   * Por regra de Segregação de Funções (SoD) e governança:
   * - O usuário não pode aprovar suas próprias solicitações (SoD).
   * - Somente chegam para aprovação solicitações cujo valor e departamento estejam na alçada do usuário
   *   (ou todas para o Desenvolvedor / Super Admin).
   */
  readonly approvalEligibleRequests = computed<RequestItem[]>(() => {
    const all = this.requestsService.requests();
    const user = this.authService.currentUser();
    const myId = user?.id;
    const myName = (user?.name || '').trim().toLowerCase();
    const myEmail = (user?.email || '').trim().toLowerCase();

    // Limite de alçada do usuário atual (baseado no perfil ou nas delegações)
    const userAccount = myEmail ? this.settingsService.findAccountByEmail(myEmail) : null;
    const approvalLimit = userAccount?.employee?.approvalLimit ?? this.authorizedLimit;

    // Identificação de departamento e centro de custo do usuário
    const userDeptId = (user?.departmentId ?? userAccount?.employee?.departmentId ?? '').toLowerCase();
    const userDeptName = (user?.departmentName ?? userAccount?.employee?.departmentName ?? '').trim().toLowerCase();

    const deptObj = this.settingsService.organization().departments.find(
      (d) => d.id.toLowerCase() === userDeptId || d.name.toLowerCase() === userDeptName,
    );
    const userCostCenter = (deptObj?.costCenter || deptObj?.id || user?.costCenterId || '').toLowerCase();

    // Papéis de escopo corporativo transversal
    const userRole = (user?.role || '').toUpperCase();
    const userRoles = (user?.roles || []).map((r: string) => r.toUpperCase());
    const isDirectorOrAbove =
      userRole === 'DIRETOR' ||
      userRole === 'DIRETOR_CFO' ||
      userRole === 'DIRETORIA' ||
      userRole === 'CFO' ||
      userRole === 'ADMIN' ||
      userRole === 'ADMINISTRADOR' ||
      userRole === 'SUPER_USER' ||
      userRoles.includes('DIRETOR') ||
      userRoles.includes('DIRETOR_CFO') ||
      userRoles.includes('ADMIN') ||
      userRoles.includes('SUPER_USER') ||
      Boolean(userAccount?.employee?.isCompanyAdmin) ||
      this.settingsService.isPlatformSuperAdmin();

    const isGlobalApprover = isDirectorOrAbove;

    return all.filter((r) => {
      // 1. SoD: Bloqueia solicitações de autoria do próprio usuário logado (Segregação de Funções)
      const isAuthor =
        (myId && r.solicitante.id === myId) ||
        (myEmail && (r.solicitante.id?.toLowerCase() === myEmail || r.solicitante.nome?.toLowerCase() === myEmail)) ||
        (myName && myName !== 'desenvolvedor' && myName !== 'você' && r.solicitante.nome?.trim().toLowerCase() === myName) ||
        (myName === 'você' && r.solicitante.nome === 'Você' && myId === r.solicitante.id);
      if (isAuthor) return false;

      // 2. Isolamento de Departamento / Centro de Custo:
      // Aprovadores setoriais só deliberam sobre solicitações do seu próprio departamento/centro de custo.
      // Diretores, CFO e Admins têm competência executiva transversal em toda a empresa.
      if (!isGlobalApprover && (userDeptName || userCostCenter || userDeptId)) {
        const reqDept = (r.departamento || '').toLowerCase();
        const reqCc = (r.centroCustoId || '').toLowerCase();

        const bateDepartamento =
          (userDeptName && (reqDept === userDeptName || reqDept.includes(userDeptName) || userDeptName.includes(reqDept))) ||
          (userDeptId && reqDept === userDeptId);
        const bateCentroCusto =
          userCostCenter && (reqCc === userCostCenter || reqDept === userCostCenter);

        if (!bateDepartamento && !bateCentroCusto) {
          return false;
        }
      }

      // 3. Checagem de alçada: limite de valor para aprovadores com teto fixo.
      //    Quando o pedido veio de um fluxo customizado ou está em etapa intermediária
      //    destinada ao papel do usuário, respeita a competência definida no fluxo.
      const papelEsperado = r.aprovadorEsperadoPapel;
      const batePapelEtapa = papelEsperado
        ? userRole === papelEsperado || userRoles.includes(papelEsperado)
        : false;
      const ehEtapaIntermediaria =
        (r.fluxoDestinado?.etapaAtualNumero ?? 1) < (r.fluxoDestinado?.totalEtapas ?? 1);
      const ehFluxoCustomizado = r.fluxoDestinado?.origem === 'CATEGORIA';
      if (
        !isGlobalApprover &&
        !(batePapelEtapa && (ehFluxoCustomizado || ehEtapaIntermediaria)) &&
        approvalLimit > 0 &&
        r.valor > approvalLimit
      ) {
        return false;
      }

      // 4. Regra de Etapa Corrente:
      // Diretores e Admins possuem competência executiva para deliberar.
      // Para aprovadores setoriais, confere se o papel bate com a etapa esperada.
      if (
        !isDirectorOrAbove &&
        r.aprovadorEsperadoPapel &&
        userRole !== r.aprovadorEsperadoPapel &&
        !userRoles.includes(r.aprovadorEsperadoPapel)
      ) {
        return false;
      }

      return true;
    });
  });

  // Departamentos disponíveis para filtro
  readonly departments = computed(() => {
    const depts = new Set<string>();
    this.requestsService.requests().forEach((req) => {
      if (req.departamento) depts.add(req.departamento);
    });
    this.settingsService.organization().departments.forEach((d) => {
      if (d.name) depts.add(d.name);
    });
    return Array.from(depts).sort();
  });

  // Métricas para os quick-cards
  readonly pendingCount = computed(() => {
    return this.approvalEligibleRequests().filter((r) => r.status === 'PENDENTE').length;
  });

  readonly pendingTotalValue = computed(() => {
    return this.approvalEligibleRequests()
      .filter((r) => r.status === 'PENDENTE')
      .reduce((sum, r) => sum + r.valor, 0);
  });

  readonly adjustmentCount = computed(() => {
    return this.approvalEligibleRequests().filter((r) => r.status === 'EM_AJUSTE').length;
  });

  readonly approvedCount = computed(() => {
    return this.approvalEligibleRequests().filter((r) => r.status === 'APROVADA').length;
  });

  readonly totalDeliberationsCount = computed(() => {
    return this.approvalEligibleRequests()
      .filter((r) => r.status === 'APROVADA' || r.status === 'REJEITADA').length;
  });

  readonly approvalRate = computed(() => {
    const totalDone = this.totalDeliberationsCount();
    if (totalDone === 0) return 0;
    return Math.round((this.approvedCount() / totalDone) * 100);
  });

  readonly pendingPercent = computed(() => {
    const total = this.approvalEligibleRequests().length;
    if (total === 0) return 0;
    return Math.round((this.pendingCount() / total) * 100);
  });

  // Lista filtrada e ordenada de aprovações
  readonly filteredRequests = computed<RequestItem[]>(() => {
    const tab = this.currentTab();
    let list: RequestItem[];
    if (tab === 'todas') {
      list = [...this.requestsService.requests()];
    } else {
      list = [...this.approvalEligibleRequests()];
    }
    const query = this.searchQuery().trim().toLowerCase();
    const dept = this.selectedDepartment();
    const cat = this.selectedCategory();
    const cc = this.selectedCostCenter();
    const prio = this.selectedPriority();
    const sort = this.sortBy();

    // Filtro por Tab
    if (tab === 'pendentes') {
      list = list.filter((r) => r.status === 'PENDENTE');
    } else if (tab === 'ajustes') {
      list = list.filter((r) => r.status === 'EM_AJUSTE');
    } else if (tab === 'aprovadas') {
      list = list.filter((r) => r.status === 'APROVADA');
    }

    // Filtro por Departamento
    if (dept !== 'TODOS') {
      list = list.filter((r) => r.departamento === dept);
    }

    // Filtro por Categoria
    if (cat !== 'TODAS') {
      list = list.filter((r) => r.categoria === cat);
    }

    // Filtro por Centro de Custo
    if (cc !== 'TODOS') {
      list = list.filter((r) => r.centroCustoId === cc);
    }

    // Filtro por Fluxo
    const fluxoId = this.selectedFluxoId();
    if (fluxoId !== 'TODOS') {
      list = list.filter((r) => r.fluxoId === fluxoId);
    }

    // Filtro por Prioridade
    if (prio !== 'TODAS') {
      list = list.filter((r) => r.prioridade === prio);
    }

    // Filtro por SLA crítico (vencido ou vencendo em < 4h)
    if (this.onlySlaCritical()) {
      list = list.filter((r) => this.isSlaCritical(r));
    }

    // Filtro por Busca Textual
    if (query) {
      list = list.filter(
        (r) =>
          r.codigo.toLowerCase().includes(query) ||
          r.titulo.toLowerCase().includes(query) ||
          r.solicitante.nome.toLowerCase().includes(query) ||
          r.solicitante.cargo.toLowerCase().includes(query) ||
          r.departamento.toLowerCase().includes(query) ||
          r.centroCustoNome.toLowerCase().includes(query)
      );
    }

    // Ordenação
    if (sort === 'maior_valor') {
      list.sort((a, b) => b.valor - a.valor);
    } else if (sort === 'menor_valor') {
      list.sort((a, b) => a.valor - b.valor);
    } else if (sort === 'prioridade') {
      const pWeights: Record<RequestPriority, number> = {
        CRITICA: 4,
        ALTA: 3,
        MEDIA: 2,
        BAIXA: 1,
      };
      list.sort((a, b) => pWeights[b.prioridade] - pWeights[a.prioridade]);
    } else {
      // Recentes (dataCriacao decrescente)
      list.sort((a, b) => new Date(b.dataCriacao).getTime() - new Date(a.dataCriacao).getTime());
    }

    return list;
  });

  readonly groupedRequests = computed<Record<RequestStatus, RequestItem[]>>(() => {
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

  toggleGroup(status: RequestStatus): void {
    this.collapsedGroups.update((set) => {
      const next = new Set(set);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  }

  isGroupCollapsed(status: RequestStatus): boolean {
    return this.collapsedGroups().has(status);
  }

  getPriorityFlagInfo(priority?: RequestPriority): { label: string; className: string } {
    switch (priority) {
      case 'CRITICA':
        return { label: 'Crítica', className: 'flag-critica' };
      case 'ALTA':
        return { label: 'Alta', className: 'flag-alta' };
      case 'BAIXA':
        return { label: 'Baixa', className: 'flag-baixa' };
      default:
        return { label: 'Normal', className: 'flag-normal' };
    }
  }

  setViewMode(mode: 'kanban' | 'list'): void {
    this.viewMode.set(mode);
  }

  onDragStart(event: DragEvent, req: RequestItem): void {
    if (req.status !== 'PENDENTE') {
      event.preventDefault();
      return;
    }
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

    if (req.status !== 'PENDENTE') {
      this.triggerToast(
        'Movimentação não permitida',
        'Apenas solicitações pendentes ("Para Deliberar") podem ser movidas para deliberação.',
        'warning'
      );
      return;
    }

    if (targetStatus === 'EM_AJUSTE') {
      this.openAdjustmentModal(req);
    } else if (targetStatus === 'REJEITADA') {
      this.openRejectModal(req);
    } else if (targetStatus === 'APROVADA') {
      this.openSignModal(req);
    }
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

  getSignerName(req: RequestItem): string | null {
    if (req.status !== 'APROVADA') return null;
    const etapas = req.fluxoDestinado?.etapas ?? [];
    for (let i = etapas.length - 1; i >= 0; i--) {
      if (etapas[i].assinatura?.signatario) return etapas[i].assinatura!.signatario;
      if (etapas[i].status === 'CONCLUIDA' && etapas[i].responsavelNome) {
        return etapas[i].responsavelNome!;
      }
    }
    return req.aprovadoPorNome || null;
  }

  /** "Aprovação 1 de 3", sem contar a Submissão como etapa (#198). */
  resumoDoAndamento(req: RequestItem): string {
    return montarProgresso(req.fluxoDestinado, req.status).resumo;
  }

  getWorkflowProgress(req: RequestItem): number {
    if (req.status === 'APROVADA') return 100;
    const total = Math.max(1, req.fluxoDestinado?.totalEtapas || 1);
    const atual = Math.min(total, req.fluxoDestinado?.etapaAtualNumero || 1);
    return Math.round((atual / total) * 100);
  }

  // Lista paginada
  readonly paginatedRequests = computed<RequestItem[]>(() => {
    const list = this.filteredRequests();
    const page = this.currentPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  readonly totalPages = computed<number>(() => {
    const total = this.filteredRequests().length;
    const size = this.pageSize();
    return Math.max(1, Math.ceil(total / size));
  });

  // Seleção em lote
  readonly selectedItems = computed(() => {
    const ids = this.selectedIds();
    return this.requestsService.requests().filter((r) => ids.has(r.id));
  });

  readonly selectedTotalValue = computed(() => {
    return this.selectedItems().reduce((sum, r) => sum + r.valor, 0);
  });

  readonly isAllSelected = computed(() => {
    const currentList = this.paginatedRequests();
    if (currentList.length === 0) return false;
    return currentList.every((r) => this.selectedIds().has(r.id));
  });

  // Compatibilidade com activeTab
  activeTab(): ApprovalsTab {
    return this.currentTab();
  }

  // Ações de Aba, Busca e Filtros
  setTab(tab: ApprovalsTab): void {
    this.currentTab.set(tab);
    this.currentPage.set(1);
    this.clearSelection();
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
    this.currentPage.set(1);
  }

  setDepartmentFilter(dept: string): void {
    this.selectedDepartment.set(dept);
    this.currentPage.set(1);
  }

  setCategoryFilter(cat: string): void {
    this.selectedCategory.set(cat);
    this.currentPage.set(1);
  }

  setCostCenterFilter(cc: string): void {
    this.selectedCostCenter.set(cc);
    this.currentPage.set(1);
  }

  setPriorityFilter(prio: string): void {
    this.selectedPriority.set(prio);
    this.currentPage.set(1);
  }

  setSortBy(sort: 'recentes' | 'maior_valor' | 'menor_valor' | 'prioridade'): void {
    this.sortBy.set(sort);
  }

  toggleKpis(): void {
    this.showKpis.update((v) => !v);
  }

  // Ações de Paginação
  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  setPageSize(size: number): void {
    this.pageSize.set(Number(size));
    this.currentPage.set(1);
  }

  // Ações de Seleção
  toggleSelect(id: string): void {
    this.selectedIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  toggleSelectAll(): void {
    const currentList = this.paginatedRequests();
    if (this.isAllSelected()) {
      this.clearSelection();
    } else {
      const next = new Set(this.selectedIds());
      currentList.forEach((r) => next.add(r.id));
      this.selectedIds.set(next);
    }
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  // Visualização no Drawer
  readonly detailTrailBlocks = signal<EloAuditoriaDto[]>([]);
  readonly detailTrailState = signal<'carregando' | 'pronto' | 'erro'>('pronto');

  openDetailDrawer(req: RequestItem): void {
    this.selectedRequest.set(req);
    this.isDetailDrawerOpen.set(true);
    this.loadDetailTrail(req.id);
  }

  loadDetailTrail(id: string): void {
    if (typeof this.requestsService.loadRawTrail !== 'function') {
      this.detailTrailBlocks.set([]);
      this.detailTrailState.set('pronto');
      return;
    }
    this.detailTrailState.set('carregando');
    this.requestsService.loadRawTrail(id).subscribe({
      next: (elos) => {
        this.detailTrailBlocks.set(elos);
        this.detailTrailState.set('pronto');
      },
      error: () => {
        this.detailTrailBlocks.set([]);
        this.detailTrailState.set('erro');
      },
    });
  }

  closeDetailDrawer(): void {
    this.isDetailDrawerOpen.set(false);
  }

  // Fluxo de Assinatura Digital
  openSignModal(req: RequestItem): void {
    this.signingRequest.set(req);
    this.isBatchSignMode.set(false);
    this.isSignModalOpen.set(true);
  }

  openBatchSignModal(): void {
    if (this.selectedIds().size === 0) return;
    const firstSelected = this.selectedItems()[0] || null;
    this.signingRequest.set(firstSelected);
    this.isBatchSignMode.set(true);
    this.isSignModalOpen.set(true);
  }

  closeSignModal(): void {
    this.isSignModalOpen.set(false);
    this.signingRequest.set(null);
    this.isBatchSignMode.set(false);
  }

  onSignatureConfirmed(confirmation: SignatureConfirmation): void {
    if (this.isBatchSignMode()) {
      const ids = Array.from(this.selectedIds());
      const approvedCount = this.requestsService.approveBatch(ids, confirmation.signatureDataUrl);
      this.closeSignModal();
      this.clearSelection();
      this.triggerToast(
        'Aprovação em Lote Concluída',
        `${approvedCount} solicitações foram assinadas digitalmente e deliberadas com sucesso.`,
        'success'
      );
    } else {
      const req = this.signingRequest();
      if (!req) return;
      this.requestsService.approveRequest(
        req.id,
        confirmation.signatureDataUrl,
        confirmation.comentario
      );
      this.closeSignModal();
      this.triggerToast(
        'Solicitação Aprovada & Assinada',
        `A solicitação ${req.codigo} foi assinada digitalmente com certificação SHA-256.`,
        'success'
      );
    }
  }

  // Fluxo de Validação Técnica
  openValidateModal(req: RequestItem): void {
    this.validatingRequest.set(req);
    this.validationNote.set(
      'Conformidade técnica e orçamentária atestada em conformidade com o regimento interno de governança.'
    );
  }

  closeValidateModal(): void {
    this.validatingRequest.set(null);
  }

  confirmValidation(): void {
    const req = this.validatingRequest();
    if (!req) return;
    this.requestsService.validateRequest(req.id, this.validationNote().trim());
    this.closeValidateModal();
    this.triggerToast(
      'Validação Técnica Registrada',
      `O parecer de conformidade foi registrado na trilha de auditoria de ${req.codigo}.`,
      'info'
    );
  }

  // Fluxo de Solicitação de Ajuste / Revisão
  openAdjustmentModal(req: RequestItem): void {
    this.adjustingRequest.set(req);
    this.adjustmentReason.set('');
  }

  closeAdjustmentModal(): void {
    this.adjustingRequest.set(null);
  }

  confirmAdjustment(): void {
    const req = this.adjustingRequest();
    const reason = this.adjustmentReason().trim();
    if (!req || reason.length < this.motivoMinimo) return;

    this.requestsService.requestAdjustment(req.id, reason, 'Comitê de Alçadas / Aprovador');
    this.closeAdjustmentModal();
    this.triggerToast(
      'Revisão Solicitada',
      `A solicitação ${req.codigo} foi devolvida ao solicitante para complementação das informações.`,
      'warning'
    );
  }

  // Fluxo de Rejeição / Recusa
  openRejectModal(req: RequestItem): void {
    this.rejectingRequest.set(req);
    this.rejectionReason.set('');
  }

  closeRejectModal(): void {
    this.rejectingRequest.set(null);
  }

  confirmRejection(): void {
    const req = this.rejectingRequest();
    const reason = this.rejectionReason().trim();
    if (!req || reason.length < this.motivoMinimo) return;

    this.requestsService.rejectRequest(req.id, reason, 'Diretoria Executiva');
    this.closeRejectModal();
    this.triggerToast(
      'Solicitação Recusada',
      `A solicitação ${req.codigo} foi encerrada e rejeitada no fluxo de governança.`,
      'error'
    );
  }

  // Helpers visuais idênticos à tela de solicitações
  getStatusBadgeClass(status: RequestStatus): string {
    switch (status) {
      case 'APROVADA':
        return 'status-success';
      case 'PENDENTE':
        return 'status-warning';
      case 'EM_AJUSTE':
        return 'status-adjust';
      case 'REJEITADA':
        return 'status-danger';
      default:
        return 'status-neutral';
    }
  }

  getPriorityBadgeClass(priority: RequestPriority): string {
    switch (priority) {
      case 'CRITICA':
        return 'priority-critical';
      case 'ALTA':
        return 'priority-high';
      case 'MEDIA':
        return 'priority-medium';
      case 'BAIXA':
        return 'priority-low';
    }
  }

  triggerToast(
    title: string,
    message: string,
    type: 'success' | 'warning' | 'error' | 'info'
  ): void {
    this.toast.set({ title, message, type });
    setTimeout(() => {
      this.toast.set(null);
    }, 4500);
  }
}
