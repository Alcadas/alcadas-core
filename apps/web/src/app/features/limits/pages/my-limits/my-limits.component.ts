import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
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

@Component({
  selector: 'app-my-limits',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, FlowQuestionnaireComponent],
  templateUrl: './my-limits.component.html',
  styleUrl: './my-limits.component.scss',
})
export class MyLimitsComponent {
  private readonly router = inject(Router);
  protected readonly limitsService = inject(LimitsService);
  private readonly sidebarService = inject(SidebarService);

  readonly isLoading = signal(true);
  readonly openMenuId = signal<string | null>(null);
  readonly isCreateModalOpen = signal(false);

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
    setTimeout(() => {
      this.isLoading.set(false);
    }, 300);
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

  navigateToEditor(ruleId: string): void {
    this.sidebarService.collapse();
    this.router.navigate(['/alcadas/editor', ruleId]);
  }

  goToRulesCatalog(): void {
    this.router.navigate(['/alcadas/regras']);
  }

  openCreateModal(): void {
    this.sidebarService.collapse();
    this.isCreateModalOpen.set(true);
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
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
    this.limitsService.deleteRule(id);
    this.triggerToast('Fluxo Excluído', `O fluxo #${id} foi removido com sucesso.`, 'info');
  }
}
