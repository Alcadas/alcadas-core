import { Component, input } from '@angular/core';
import type { StatusSolicitacao } from '@alcadas-core/models';

export type DrawerBadgeVariant = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export function statusToBadgeVariant(status: StatusSolicitacao): DrawerBadgeVariant {
  switch (status) {
    case 'PENDENTE': return 'warning';
    case 'APROVADA': return 'success';
    case 'REJEITADA': return 'danger';
    case 'EM_AJUSTE': return 'info';
    default: return 'neutral';
  }
}

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `
    <span data-testid="status-badge" [class]="variant()">
      @if (icon()) { <span class="material-symbols-rounded" aria-hidden="true">{{ icon() }}</span> }
      {{ label() }}
    </span>
  `,
  styles: [`
    [data-testid='status-badge'] { display: inline-flex; align-items: center; gap: var(--space-1);
      padding: var(--space-1) var(--space-2); border-radius: var(--radius-full);
      font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); white-space: nowrap; }
    .primary { background: var(--color-primary-subtle); color: var(--color-primary-dark); }
    .success { background: var(--color-success-bg); color: var(--color-success-text); }
    .warning { background: var(--color-warning-bg); color: var(--color-warning-text); }
    .danger { background: var(--color-danger-bg); color: var(--color-danger-text); }
    .info { background: var(--color-info-bg); color: var(--color-info-text); }
    .neutral { background: var(--color-surface-muted); color: var(--color-text-muted); }
  `],
})
export class StatusBadgeComponent {
  readonly variant = input<DrawerBadgeVariant>('neutral');
  readonly label = input.required<string>();
  readonly icon = input<string>();
}
