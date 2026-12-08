import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  PAPEIS_APROVADOR_REGRA,
  PapelAprovadorRegra,
  formatarMoedaBRL,
  rotuloPapelAprovador,
} from '@alcadas-core/models';
import {
  PageHeaderComponent,
  PageHeaderTab,
} from '../../../../shared/components/page-header/page-header.component';
import { NodeType, RuleTemplateItem } from '../../limits.models';
import { LimitsService } from '../../services/limits.service';
import { AlertComponent } from '../../../../shared/components/alert/alert.component';

export type ReusableRuleKind = 'CONDITION_VALUE' | 'APPROVER' | 'SLA_TIMER';
export type CatalogFilterType = 'ALL' | ReusableRuleKind;

@Component({
  selector: 'app-rules-catalog',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, AlertComponent],
  templateUrl: './rules-catalog.component.html',
  styleUrl: './rules-catalog.component.scss',
})
export class RulesCatalogComponent {
  private readonly router = inject(Router);
  protected readonly limitsService = inject(LimitsService);

  readonly approverRoles = PAPEIS_APROVADOR_REGRA;
  readonly slaPresets = [12, 24, 48, 72] as const;

  readonly searchQuery = signal('');
  readonly activeFilter = signal<CatalogFilterType>('ALL');
  readonly onlyCustom = signal(false);

  // Modal enxuto de criação / edição (1 passo)
  readonly isModalOpen = signal(false);
  readonly editingOriginalTitle = signal<string | null>(null);
  readonly formKind = signal<ReusableRuleKind>('CONDITION_VALUE');
  readonly formTitle = signal('');
  readonly formDescription = signal('');
  readonly formValueMax = signal<number>(25000);
  readonly formApproverRole = signal<PapelAprovadorRegra>('DIRETOR');
  readonly formQuorum = signal<'UNICO' | 'DUPLO'>('UNICO');
  readonly formSlaHours = signal<number>(24);
  readonly formError = signal<string | null>(null);

  readonly allRules = this.limitsService.ruleTemplatesState;
  readonly modeloSelecionado = signal<string | null>(null);
  readonly modelosProntos = computed(() => this.allRules().filter(
    (regra) => regra.category !== 'CUSTOM' &&
      (regra.type === 'CONDITION_VALUE' || regra.type === 'APPROVER' || regra.type === 'SLA_TIMER'),
  ));

  readonly filteredRules = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.activeFilter();
    const customOnly = this.onlyCustom();

    return this.allRules().filter((rule) => {
      if (customOnly && rule.category !== 'CUSTOM') return false;
      if (filter !== 'ALL' && rule.type !== filter) return false;
      if (q) {
        const match =
          rule.title.toLowerCase().includes(q) ||
          rule.description.toLowerCase().includes(q) ||
          rule.badge.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  });

  readonly headerTabs = computed<PageHeaderTab[]>(() => {
    const all = this.allRules();
    return [
      { id: 'ALL', label: 'Todas', icon: 'rule', badge: all.length, badgeVariant: 'primary' },
      {
        id: 'CONDITION_VALUE',
        label: 'Teto de Valor',
        icon: 'calculate',
        badge: all.filter((r) => r.type === 'CONDITION_VALUE').length,
      },
      {
        id: 'APPROVER',
        label: 'Aprovação Extra',
        icon: 'person_check',
        badge: all.filter((r) => r.type === 'APPROVER').length,
      },
      {
        id: 'SLA_TIMER',
        label: 'Prazo / SLA',
        icon: 'schedule',
        badge: all.filter((r) => r.type === 'SLA_TIMER').length,
      },
    ];
  });

  constructor() {
    this.limitsService.loadFromBackend();
  }

  goBackToFlows(): void {
    this.router.navigate(['/alcadas/minhas-alcadas']);
  }

  ruleTypeLabel(type: NodeType): string {
    switch (type) {
      case 'CONDITION_VALUE':
        return 'Teto de Valor';
      case 'APPROVER':
        return 'Aprovação Extra';
      case 'SLA_TIMER':
        return 'Prazo / SLA';
      case 'RISK_CHECK':
        return 'Motor de Risco';
      case 'TRIGGER':
        return 'Gatilho';
      default:
        return 'Regra';
    }
  }

  ruleSummary(rule: RuleTemplateItem): string {
    if (rule.type === 'CONDITION_VALUE' && rule.defaultConfig.valueMax) {
      return `Até ${formatarMoedaBRL(rule.defaultConfig.valueMax)}`;
    }
    if (rule.type === 'APPROVER' && rule.defaultConfig.approverRole) {
      const papel = rotuloPapelAprovador(rule.defaultConfig.approverRole);
      const quorum = rule.defaultConfig.quorum === 'DUPLO' ? 'Quórum duplo' : '1 assinatura';
      return `${papel} · ${quorum}`;
    }
    if (rule.type === 'SLA_TIMER' && rule.defaultConfig.slaHours) {
      return `Prazo de ${rule.defaultConfig.slaHours}h`;
    }
    if (rule.type === 'RISK_CHECK') {
      return `Janela móvel ${rule.defaultConfig.riskWindowDays ?? 30} dias`;
    }
    return rule.badge;
  }

  flowsUsingCount(rule: RuleTemplateItem): number {
    return this.limitsService.countFlowsUsingRule(rule.title, rule.id);
  }

  usarModelo(modelo: RuleTemplateItem): void {
    const tipo = modelo.type;
    if (tipo !== 'CONDITION_VALUE' && tipo !== 'APPROVER' && tipo !== 'SLA_TIMER') return;
    this.openCreateModal(tipo);
    this.modeloSelecionado.set(modelo.title);
    this.formDescription.set(modelo.description);
    this.formValueMax.set(modelo.defaultConfig.valueMax ?? 25000);
    this.formApproverRole.set(modelo.defaultConfig.approverRole ?? 'DIRETOR');
    this.formQuorum.set(modelo.defaultConfig.quorum === 'DUPLO' ? 'DUPLO' : 'UNICO');
    this.formSlaHours.set(modelo.defaultConfig.slaHours ?? 24);
  }

  openCreateModal(kind: ReusableRuleKind = 'CONDITION_VALUE'): void {
    this.editingOriginalTitle.set(null);
    this.formKind.set(kind);
    this.formTitle.set('');
    this.formDescription.set('');
    this.formValueMax.set(25000);
    this.formApproverRole.set('DIRETOR');
    this.formQuorum.set('UNICO');
    this.formSlaHours.set(24);
    this.formError.set(null);
    this.isModalOpen.set(true);
  }

  openEditModal(rule: RuleTemplateItem): void {
    if (rule.category !== 'CUSTOM') return;
    if (rule.type !== 'CONDITION_VALUE' && rule.type !== 'APPROVER' && rule.type !== 'SLA_TIMER') {
      return;
    }
    this.editingOriginalTitle.set(rule.title);
    this.formKind.set(rule.type);
    this.formTitle.set(rule.title);
    this.formDescription.set(rule.description);
    this.formValueMax.set(rule.defaultConfig.valueMax ?? 25000);
    this.formApproverRole.set(rule.defaultConfig.approverRole ?? 'DIRETOR');
    this.formQuorum.set(rule.defaultConfig.quorum === 'DUPLO' ? 'DUPLO' : 'UNICO');
    this.formSlaHours.set(rule.defaultConfig.slaHours ?? 24);
    this.formError.set(null);
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.modeloSelecionado.set(null);
    this.isModalOpen.set(false);
    this.formError.set(null);
  }

  saveRule(): void {
    const title = this.formTitle().trim();
    if (!title) {
      this.formError.set('Informe um nome claro para a regra.');
      return;
    }

    const kind = this.formKind();
    let template: RuleTemplateItem;

    if (kind === 'CONDITION_VALUE') {
      const val = Number(this.formValueMax());
      if (!Number.isFinite(val) || val <= 0) {
        this.formError.set('O valor de teto deve ser maior que zero.');
        return;
      }
      template = {
        id: `rule-${Date.now()}`,
        type: 'CONDITION_VALUE',
        title,
        description:
          this.formDescription().trim() || `Teto personalizado de até ${formatarMoedaBRL(val)}.`,
        icon: 'calculate',
        badge: `Até ${formatarMoedaBRL(val)}`,
        badgeColor: '#644EF3',
        category: 'CUSTOM',
        creationMethod: 'MANUAL',
        createdBy: 'Personalizada',
        createdAt: 'Hoje',
        defaultConfig: { operator: '<=', valueMin: 0, valueMax: val, currency: 'BRL' },
      };
    } else if (kind === 'APPROVER') {
      const role = this.formApproverRole();
      const quorum = this.formQuorum();
      template = {
        id: `rule-${Date.now()}`,
        type: 'APPROVER',
        title,
        description:
          this.formDescription().trim() ||
          `Exige aprovação adicional de ${rotuloPapelAprovador(role)}.`,
        icon: quorum === 'DUPLO' ? 'group' : 'verified_user',
        badge: rotuloPapelAprovador(role),
        badgeColor: '#10B981',
        category: 'CUSTOM',
        creationMethod: 'MANUAL',
        createdBy: 'Personalizada',
        createdAt: 'Hoje',
        defaultConfig: { approverRole: role, quorum, enforceSod: true },
      };
    } else {
      const hours = Number(this.formSlaHours());
      if (!Number.isFinite(hours) || hours <= 0) {
        this.formError.set('O prazo de SLA deve ser maior que zero.');
        return;
      }
      template = {
        id: `rule-${Date.now()}`,
        type: 'SLA_TIMER',
        title,
        description:
          this.formDescription().trim() ||
          `Prazo máximo de resposta de ${hours} horas com escalonamento automático.`,
        icon: 'schedule',
        badge: `SLA ${hours}h`,
        badgeColor: '#F59E0B',
        category: 'CUSTOM',
        creationMethod: 'MANUAL',
        createdBy: 'Personalizada',
        createdAt: 'Hoje',
        defaultConfig: { slaHours: hours, escalateTo: 'SUPERIOR_DIRETO' },
      };
    }

    const original = this.editingOriginalTitle();
    if (original) {
      const { updatedFlowsCount } = this.limitsService.updateRuleTemplate(original, template);
      const msg =
        updatedFlowsCount > 0
          ? `Regra "${template.title}" atualizada e propagada automaticamente para ${updatedFlowsCount} fluxo(s).`
          : `Regra "${template.title}" atualizada no catálogo.`;
      this.saveFeedbackMessage.set(msg);
      setTimeout(() => {
        if (this.saveFeedbackMessage() === msg) {
          this.saveFeedbackMessage.set(null);
        }
      }, 4500);
    } else {
      this.limitsService.addRuleTemplate(template);
    }
    this.closeModal();
  }

  readonly deleteWarningMessage = signal<string | null>(null);
  readonly saveFeedbackMessage = signal<string | null>(null);

  flowsUsing(rule: RuleTemplateItem): Array<{ id: string; title: string; status: string }> {
    return this.limitsService.getFlowsUsingRule(rule.title, rule.id);
  }

  openFlowInEditor(flowId: string): void {
    this.router.navigate(['/alcadas/editor', flowId]);
  }

  deleteRule(rule: RuleTemplateItem): void {
    if (rule.category !== 'CUSTOM') return;
    const emUso = this.flowsUsingCount(rule);
    if (emUso > 0) {
      this.deleteWarningMessage.set(
        `Não é possível excluir "${rule.title}": em uso em ${emUso} fluxo(s). Remova o vínculo nos fluxos antes de excluir.`,
      );
      setTimeout(() => {
        if (this.deleteWarningMessage()?.includes(rule.title)) {
          this.deleteWarningMessage.set(null);
        }
      }, 4500);
      return;
    }
    this.deleteWarningMessage.set(null);
    this.limitsService.deleteRuleTemplate(rule.title);
  }
}
