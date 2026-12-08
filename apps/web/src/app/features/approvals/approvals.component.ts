import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { EloAuditoriaDto, rotuloDoStatus, varianteDoStatus } from '@alcadas-core/models';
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
import { etapasDaSolicitacao } from '../requests/request-execution';
import { TimelineExecucaoComponent } from '../../shared/components/timeline-execucao/timeline-execucao.component';
import { AuthService } from '../../core/auth/auth.service';
import { SettingsService } from '../settings/services/settings.service';
import { ProgressoAprovacaoComponent } from '../../shared/components/progresso-aprovacao/progresso-aprovacao.component';
import { montarProgresso } from '../../shared/components/progresso-aprovacao/progresso-aprovacao';
import { TableCellDirective, TableColumn, TableComponent } from '../../shared/components/table/table.component';

import { MOTIVO_MINIMO_DA_DECISAO } from '../requests/requests.models';

export type ApprovalsTab = 'pendentes' | 'historico';

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    FilterBarComponent,
    StatusBadgeComponent,
    CommonModule,
    TableComponent,
    TableCellDirective,
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    AuditTrailGraphComponent,
    ProgressoAprovacaoComponent,
    TimelineExecucaoComponent,
    RightDrawerComponent,
    DigitalSignatureModalComponent,
  ],
  templateUrl: './approvals.component.html',
  styleUrl: './approvals.component.scss',
})
export class ApprovalsComponent implements OnInit, OnDestroy {
  protected statusBadge(status: RequestStatus) {
    return { text: rotuloDoStatus(status), variant: varianteDoStatus(status) };
  }

  readonly requestsService = inject(RequestsService);
  protected readonly alertasDeRegra = alertasDeRegra;
  private readonly authService = inject(AuthService);
  private readonly settingsService = inject(SettingsService);

  private pollingSub: Subscription | null = null;
  private detailTrailSub: Subscription | null = null;
  private visibilityListener: (() => void) | null = null;

  // Filtros e Navegação
  readonly currentTab = signal<ApprovalsTab>('pendentes');
  readonly trackRequest = (request: RequestItem) => request.id;
  readonly columns = computed<TableColumn<RequestItem>[]>(() => [
    ...(this.currentTab() === 'pendentes' ? [{ key: 'select', header: '', width: '44px', align: 'center' as const }] : []),
    { key: 'code', header: 'Código', align: 'center' },
    { key: 'request', header: 'Solicitação', align: 'center' },
    { key: 'category', header: 'Categoria', align: 'center' },
    { key: 'requester', header: 'Solicitante', align: 'center' },
    { key: 'value', header: 'Valor', align: 'center' },
    { key: 'workflow', header: 'Fluxo', align: 'center' },
    { key: 'status', header: 'Status', align: 'center' },
    { key: 'date', header: 'Data', align: 'center' },
  ]);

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
      this.selectedPriority() !== 'TODAS' ||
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
    this.requestedPage.set(1);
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
    this.requestedPage.set(1);
  }

  setFluxoFilter(fluxoId: string): void {
    this.selectedFluxoId.set(fluxoId);
    this.requestedPage.set(1);
  }

  // Seleção e Paginação
  readonly selectedIds = signal<Set<string>>(new Set());
  private readonly requestedPage = signal(1);
  readonly currentPage = computed(() => Math.min(this.requestedPage(), this.totalPages()));
  readonly pageSize = signal<number>(10);

  // Inspeção no Drawer
  readonly selectedRequest = signal<RequestItem | null>(null);
  readonly executionSteps = computed(() => {
    const request = this.selectedRequest();
    return request ? etapasDaSolicitacao(request, this.detailTrailBlocks()) : [];
  });
  readonly canAccessAudit = computed(() => this.settingsService.canCurrentUserAccessUrl('/auditoria'));
  readonly isDetailDrawerOpen = signal<boolean>(false);

  // Modal de Assinatura Digital
  readonly signingRequest = signal<RequestItem | null>(null);
  readonly isSignModalOpen = signal<boolean>(false);
  readonly isBatchSignMode = signal<boolean>(false);

  // Modal de Ajuste / Revisão
  readonly adjustingRequest = signal<RequestItem | null>(null);
  readonly motivoMinimo = MOTIVO_MINIMO_DA_DECISAO;
  readonly adjustmentReason = signal<string>('');
  readonly adjustmentReasonTouched = signal(false);
  readonly showAdjustmentError = computed(() =>
    this.adjustmentReasonTouched() && this.adjustmentReason().trim().length < this.motivoMinimo,
  );

  // Modal de Rejeição / Negativa
  readonly rejectingRequest = signal<RequestItem | null>(null);
  readonly rejectionReason = signal<string>('');
  readonly rejectionReasonTouched = signal(false);
  readonly showRejectionError = computed(() =>
    this.rejectionReasonTouched() && this.rejectionReason().trim().length < this.motivoMinimo,
  );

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
  }

  reload(): void {
    this.requestsService.load();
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
    this.detailTrailSub?.unsubscribe();
    this.requestsService.stopPolling();
    this.pollingSub?.unsubscribe();
    this.pollingSub = null;
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  // Abas do PageHeader
  readonly headerTabs = computed<(PageHeaderTab & { id: ApprovalsTab })[]>(() => {
    return [
      {
        id: 'pendentes',
        label: 'Pendentes',
        icon: 'hourglass_top',
        badge: this.pendingCount(),
        badgeVariant: 'warning',
      },
      {
        id: 'historico',
        label: 'Histórico',
        icon: 'history',
        badgeVariant: 'neutral',
      },
    ];
  });

  podeDeliberar(req: RequestItem): boolean {
    return req.status === 'PENDENTE' && this.decisionEligibleIds().has(req.id);
  }

  private readonly decisionEligibleIds = computed(() => {
    const user = this.authService.currentUser();
    if (this.currentTab() !== 'pendentes' || !user || user.role?.toUpperCase() === 'SOLICITANTE') {
      return new Set<string>();
    }
    return new Set(this.approvalEligibleRequests().filter((item) => item.status === 'PENDENTE').map((item) => item.id));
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
    let list = this.approvalEligibleRequests();
    const query = this.searchQuery().trim().toLowerCase();
    const dept = this.selectedDepartment();
    const cat = this.selectedCategory();
    const cc = this.selectedCostCenter();
    const prio = this.selectedPriority();
    const sort = this.sortBy();

    // Filtro por Tab
    if (tab === 'pendentes') {
      list = list.filter((r) => r.status === 'PENDENTE');

    } else {
      list = list.filter((r) => r.status !== 'PENDENTE');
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
    return this.approvalEligibleRequests().filter((r) => ids.has(r.id) && this.podeDeliberar(r));
  });

  readonly selectedTotalValue = computed(() => {
    return this.selectedItems().reduce((sum, r) => sum + r.valor, 0);
  });

  readonly selectableRequests = computed(() => this.paginatedRequests().filter((req) => this.podeDeliberar(req)));

  readonly isAllSelected = computed(() => {
    const currentList = this.selectableRequests();
    if (currentList.length === 0) return false;
    return currentList.every((r) => this.selectedIds().has(r.id));
  });

  // Compatibilidade com activeTab
  activeTab(): ApprovalsTab {
    return this.currentTab();
  }

  // Ações de Aba, Busca e Filtros
  setTab(tab: ApprovalsTab): void {
    this.closeDetailDrawer();
    this.currentTab.set(tab);
    this.requestedPage.set(1);
    this.clearSelection();
  }

  setSearchQuery(query: string): void {
    this.searchQuery.set(query);
    this.requestedPage.set(1);
  }

  setDepartmentFilter(dept: string): void {
    this.selectedDepartment.set(dept);
    this.requestedPage.set(1);
  }

  setCategoryFilter(cat: string): void {
    this.selectedCategory.set(cat);
    this.requestedPage.set(1);
  }

  setCostCenterFilter(cc: string): void {
    this.selectedCostCenter.set(cc);
    this.requestedPage.set(1);
  }

  setPriorityFilter(prio: string): void {
    this.selectedPriority.set(prio);
    this.requestedPage.set(1);
  }

  setSortBy(sort: 'recentes' | 'maior_valor' | 'menor_valor' | 'prioridade'): void {
    this.sortBy.set(sort);
    this.requestedPage.set(1);
  }

  toggleKpis(): void {
    this.showKpis.update((v) => !v);
  }

  // Ações de Paginação
  setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.requestedPage.set(page);
    }
  }

  setPageSize(size: number): void {
    this.pageSize.set(Number(size));
    this.requestedPage.set(1);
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
    const currentList = this.selectableRequests();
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
    this.detailTrailSub?.unsubscribe();
    this.detailTrailBlocks.set([]);
    if (typeof this.requestsService.loadRawTrail !== 'function') {
      this.detailTrailBlocks.set([]);
      this.detailTrailState.set('pronto');
      return;
    }
    this.detailTrailState.set('carregando');
    this.detailTrailSub = this.requestsService.loadRawTrail(id).subscribe({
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
    this.selectedRequest.set(null);
    this.detailTrailSub?.unsubscribe();
  }

  // Fluxo de Assinatura Digital
  openSignModal(req: RequestItem): void {
    if (!this.podeDeliberar(req)) return;
    this.signingRequest.set(req);
    this.isBatchSignMode.set(false);
    this.isSignModalOpen.set(true);
  }

  openBatchSignModal(): void {
    const firstSelected = this.selectedItems()[0];
    if (!firstSelected) return;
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
      const ids = this.selectedItems().map((item) => item.id);
      if (ids.length === 0) {
        this.closeSignModal();
        return;
      }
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
      if (!req || !this.podeDeliberar(req)) {
        this.closeSignModal();
        return;
      }
      this.requestsService.approveRequest(
        req.id,
        confirmation.signatureDataUrl,
        confirmation.comentario
      );
      this.closeSignModal();
      this.triggerToast(
        'Solicitação Aprovada & Assinada',
        `A solicitação ${req.codigo} foi assinada digitalmente e registrada na trilha de auditoria protegida.`,
        'success'
      );
    }
  }

  // Fluxo de Solicitação de Ajuste / Revisão
  openAdjustmentModal(req: RequestItem): void {
    if (!this.podeDeliberar(req)) return;
    this.adjustingRequest.set(req);
    this.adjustmentReason.set('');
    this.adjustmentReasonTouched.set(false);
  }

  closeAdjustmentModal(): void {
    this.adjustingRequest.set(null);
  }

  confirmAdjustment(): void {
    const req = this.adjustingRequest();
    const reason = this.adjustmentReason().trim();
    if (!req || !this.podeDeliberar(req) || reason.length < this.motivoMinimo) return;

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
    if (!this.podeDeliberar(req)) return;
    this.rejectingRequest.set(req);
    this.rejectionReason.set('');
    this.rejectionReasonTouched.set(false);
  }

  closeRejectModal(): void {
    this.rejectingRequest.set(null);
  }

  confirmRejection(): void {
    const req = this.rejectingRequest();
    const reason = this.rejectionReason().trim();
    if (!req || !this.podeDeliberar(req) || reason.length < this.motivoMinimo) return;

    this.requestsService.rejectRequest(req.id, reason, 'Diretoria Executiva');
    this.closeRejectModal();
    this.triggerToast(
      'Solicitação Recusada',
      `A solicitação ${req.codigo} foi encerrada e rejeitada no fluxo de governança.`,
      'error'
    );
  }

  // Helpers visuais idênticos à tela de solicitações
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
