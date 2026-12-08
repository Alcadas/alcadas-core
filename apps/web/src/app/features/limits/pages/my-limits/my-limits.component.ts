import { Component, computed, inject, signal } from '@angular/core';
import { FilterBarComponent } from '../../../../shared/components/filter-bar/filter-bar.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CATEGORIAS_SOLICITACAO,
  ehDepartamentoTodos,
  normalizarCategoriaFluxo,
} from '@alcadas-core/models';
import {
  PageHeaderComponent,
  PageHeaderTab,
} from '../../../../shared/components/page-header/page-header.component';
import { SidebarService } from '../../../../core/services/sidebar.service';
import { LimitRuleItem } from '../../limits.models';
import { LimitsService } from '../../services/limits.service';
import { FlowQuestionnaireComponent } from '../../components/flow-questionnaire/flow-questionnaire.component';
import { RequestsService } from '../../../requests/services/requests.service';
import { AuditComponent } from '../../../audit/audit.component';
import { SettingsService } from '../../../settings/services/settings.service';

import { TableCellDirective, TableColumn, TableComponent } from '../../../../shared/components/table/table.component';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge.component';

export interface FlowLiveMetrics {
  total: number;
  pendentes: number;
  valorPendente: number;
  emAjuste: number;
  aprovadas: number;
}

@Component({
  selector: 'app-my-limits',
  standalone: true,
  imports: [CommonModule, FormsModule, FilterBarComponent, PageHeaderComponent, FlowQuestionnaireComponent, AuditComponent, TableComponent, TableCellDirective, StatusBadgeComponent],
  templateUrl: './my-limits.component.html',
  styleUrl: './my-limits.component.scss',
})
export class MyLimitsComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly limitsService = inject(LimitsService);
  private readonly requestsService = inject(RequestsService, { optional: true });
  private readonly settingsService = inject(SettingsService, { optional: true });
  private readonly sidebarService = inject(SidebarService);

  readonly canManageFlows = computed<boolean>(() => {
    const permitidas = this.settingsService?.currentUserAllowedFeatures?.();
    if (!permitidas || permitidas.length === 0) return true;
    return permitidas.includes('meus_fluxos');
  });

  readonly canViewAudit = computed<boolean>(() => {
    const permitidas = this.settingsService?.currentUserAllowedFeatures?.();
    if (!permitidas || permitidas.length === 0) return true;
    return permitidas.includes('trilha') || permitidas.includes('meus_fluxos');
  });

  readonly showFlowTable = signal(true);
  readonly currentPage = signal(1);
  readonly pageSize = signal(10);
  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.limitsService.filteredRules().length / this.pageSize())),
  );
  readonly paginatedRules = computed(() => {
    const all = this.limitsService.filteredRules();
    const safePage = Math.min(this.currentPage(), this.totalPages());
    const start = (safePage - 1) * this.pageSize();
    return all.slice(start, start + this.pageSize());
  });
  private readonly dateFormatter = new Intl.DateTimeFormat('pt-BR');
  readonly ruleId = (rule: LimitRuleItem): string => rule.id;
  readonly columns: TableColumn<LimitRuleItem>[] = [
    { key: 'code', header: 'Código', align: 'center' },
    { key: 'title', header: 'Nome do Fluxo', align: 'center' },
    { key: 'category', header: 'Categoria', align: 'center' },
    { key: 'department', header: 'Departamento', align: 'center' },
    { key: 'ceiling', header: 'Teto Máximo', align: 'center' },
    { key: 'steps', header: 'Faixas / Etapas', align: 'center' },
    { key: 'status', header: 'Status', align: 'center' },
    { key: 'actions', header: 'Ações', align: 'center' },
  ];

  goToPage(page: number): void {
    const clamped = Math.max(1, Math.min(page, this.totalPages()));
    this.currentPage.set(clamped);
  }

  setPageSize(size: number | string): void {
    const parsed = Number(size);
    if (Number.isFinite(parsed) && parsed > 0) {
      this.pageSize.set(parsed);
      this.currentPage.set(1);
    }
  }

  private updatedDate(rule: LimitRuleItem): string {
    return rule.updatedAt && Number.isFinite(Date.parse(rule.updatedAt))
      ? this.dateFormatter.format(new Date(rule.updatedAt))
      : '—';
  }

  readonly moduleView = signal<'flows' | 'audit'>('flows');

  readonly flowMetricsById = computed<Record<string, FlowLiveMetrics>>(() => {
    const mapa: Record<string, FlowLiveMetrics> = {};
    const pedidos = this.requestsService?.requests() ?? [];
    for (const req of pedidos) {
      const fid = req.fluxoId;
      if (!fid) continue;
      const atual = mapa[fid] ?? {
        total: 0,
        pendentes: 0,
        valorPendente: 0,
        emAjuste: 0,
        aprovadas: 0,
      };
      atual.total += 1;
      if (req.status === 'PENDENTE') {
        atual.pendentes += 1;
        atual.valorPendente += Number(req.valor || 0);
      } else if (req.status === 'EM_AJUSTE') {
        atual.emAjuste += 1;
      } else if (req.status === 'APROVADA') {
        atual.aprovadas += 1;
      }
      mapa[fid] = atual;
    }
    return mapa;
  });

  metricsFor(ruleId: string): FlowLiveMetrics {
    return (
      this.flowMetricsById()[ruleId] ?? {
        total: 0,
        pendentes: 0,
        valorPendente: 0,
        emAjuste: 0,
        aprovadas: 0,
      }
    );
  }

  readonly isLoading = signal(true);
  readonly openMenuId = signal<string | null>(null);
  readonly isCreateModalOpen = signal(false);
  readonly preselectedCategory = signal<string | null>(null);

  readonly categoryCoverage = computed(() => {
    const activeRules = this.limitsService.allRules().filter((r) => r.status === 'ACTIVE');
    return CATEGORIAS_SOLICITACAO.map((cat) => {
      const matching = activeRules.filter(
        (r) => normalizarCategoriaFluxo(r.category) === cat.id,
      );
      return {
        id: cat.id,
        label: cat.label,
        icon: matching.length > 0 ? 'check_circle' : 'category',
        activeCount: matching.length,
        hasActive: matching.length > 0,
      };
    });
  });

  readonly coveredCategoriesCount = computed(
    () => this.categoryCoverage().filter((c) => c.hasActive).length,
  );

  readonly toast = signal<{
    title: string;
    message: string;
    type: 'success' | 'warning' | 'info';
  } | null>(null);

  readonly pageHeaderTabs = computed<PageHeaderTab[]>(() => {
    const all = this.limitsService.allRules();
    const activeCount = all.filter((r) => r.status === 'ACTIVE').length;
    const draftCount = all.filter((r) => r.status === 'DRAFT').length;
    return [
      { id: 'all', label: 'Todas', icon: 'shield', badge: all.length },
      {
        id: 'active',
        label: 'Ativas',
        icon: 'check_circle',
        badge: activeCount,
        badgeVariant: 'success',
      },
      {
        id: 'draft',
        label: 'Rascunhos',
        icon: 'edit_note',
        badge: draftCount,
        badgeVariant: 'warning',
      },
      { id: 'completed', label: 'Homologadas', icon: 'task_alt' },
    ];
  });

  constructor() {
    this.limitsService.loadFromBackend();
    this.requestsService?.ensureLoaded?.();

    const abaParam = this.route.snapshot?.queryParamMap?.get('aba');
    const defaultView = this.route.snapshot?.data?.['defaultModuleView'];
    if (
      abaParam === 'auditoria' ||
      defaultView === 'audit' ||
      (!this.canManageFlows() && this.canViewAudit())
    ) {
      this.moduleView.set('audit');
    }

    setTimeout(() => {
      this.isLoading.set(false);
    }, 300);
  }

  setModuleView(view: 'flows' | 'audit'): void {
    this.moduleView.set(view);
  }

  categoryLabel(category?: string): string {
    const id = normalizarCategoriaFluxo(category);
    if (!id) return category || 'Geral';
    return CATEGORIAS_SOLICITACAO.find((c) => c.id === id)?.label ?? id;
  }

  departmentLabel(department?: string): string {
    if (!department || ehDepartamentoTodos(department)) {
      return 'Todos os Departamentos';
    }
    return department;
  }

  triggerToast(
    title: string,
    message: string,
    type: 'success' | 'warning' | 'info' = 'info',
  ): void {
    this.toast.set({ title, message, type });
    setTimeout(() => {
      if (this.toast()?.title === title) {
        this.toast.set(null);
      }
    }, 4000);
  }

  selectTab(tabId: string): void {
    this.limitsService.activeTab.set(tabId);
  }

  onSearchChange(val: string): void {
    this.limitsService.searchQuery.set(val);
  }

  toggleActionsMenu(id: string, event: Event): void {
    event.stopPropagation();
    this.openMenuId.update((current) => (current === id ? null : id));
  }

  closeActionsMenu(): void {
    this.openMenuId.set(null);
  }

  navigateToEditor(ruleId: string, aba?: 'pedidos'): void {
    this.sidebarService.collapse();
    this.router.navigate(
      ['/alcadas/editor', ruleId],
      aba ? { queryParams: { aba } } : undefined,
    );
  }

  goToRulesCatalog(): void {
    this.router.navigate(['/alcadas/regras']);
  }

  openCreateModal(categoryId?: string): void {
    this.sidebarService.collapse();
    this.preselectedCategory.set(categoryId ?? null);
    this.isCreateModalOpen.set(true);
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
    this.preselectedCategory.set(null);
  }

  toggleFlowStatus(rule: LimitRuleItem, event?: Event): void {
    event?.stopPropagation?.();
    const telemetria = this.metricsFor(rule.id);
    const emAndamento = telemetria.pendentes + telemetria.emAjuste;

    const res = this.limitsService.toggleRuleStatus(rule.id);
    if (!res.ok) {
      this.triggerToast('Não foi possível ativar', res.error ?? 'Conflito de fluxo ativo.', 'warning');
      return;
    }
    const ativo = res.rule?.status === 'ACTIVE';
    if (!ativo && emAndamento > 0) {
      this.triggerToast(
        'Fluxo Pausado com Pedidos em Andamento',
        `O fluxo "${rule.title}" voltou para rascunho. ${emAndamento} pedido(s) em andamento mantêm as etapas gravadas na abertura; novos pedidos seguirão a esteira padrão.`,
        'warning',
      );
      return;
    }
    this.triggerToast(
      ativo ? 'Fluxo Ativado' : 'Fluxo Pausado',
      ativo
        ? `O fluxo "${rule.title}" agora está ativo para novas solicitações.`
        : `O fluxo "${rule.title}" voltou para rascunho.`,
      'success',
    );
  }

  onFlowCreated(event: { rule: LimitRuleItem; activated: boolean }): void {
    this.closeCreateModal();
    this.triggerToast(
      event.activated ? 'Fluxo Criado e Ativado' : 'Rascunho Criado',
      `O fluxo "${event.rule.title}" (#${event.rule.id}) foi salvo com sucesso.`,
      'success',
    );
    this.router.navigate(['/alcadas/editor', event.rule.id]);
  }

  duplicateRule(id: string, event?: Event): void {
    event?.stopPropagation?.();
    this.closeActionsMenu();
    this.limitsService.duplicateRule(id);
    this.triggerToast('Fluxo Duplicado', `O fluxo #${id} foi duplicado com sucesso.`, 'success');
  }

  deleteRule(id: string, event?: Event): void {
    event?.stopPropagation?.();
    this.closeActionsMenu();
    const telemetria = this.metricsFor(id);
    const emAndamento = telemetria.pendentes + telemetria.emAjuste;
    this.limitsService.deleteRule(id);
    if (emAndamento > 0) {
      this.triggerToast(
        'Fluxo Excluído (Pedidos Preservados)',
        `O fluxo #${id} foi removido. ${emAndamento} pedido(s) em andamento preservam o histórico e etapas originais.`,
        'warning',
      );
      return;
    }
    this.triggerToast('Fluxo Excluído', `O fluxo #${id} foi removido com sucesso.`, 'info');
  }
}
