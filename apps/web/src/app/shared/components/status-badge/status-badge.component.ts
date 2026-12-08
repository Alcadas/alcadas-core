import { Component, computed, input } from '@angular/core';
import { rotuloDoStatus, varianteDoStatus } from '@alcadas-core/models';
import type { StatusSolicitacao, VarianteStatus } from '@alcadas-core/models';

export type DrawerBadgeVariant = VarianteStatus;

export function statusToBadgeVariant(status: StatusSolicitacao): DrawerBadgeVariant {
  return varianteDoStatus(status);
}

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `
    <span data-testid="status-badge" [class]="varianteExibida()" [class.wrap]="wrap()">
      @if (icon()) { <span class="material-symbols-rounded" aria-hidden="true">{{ icon() }}</span> }
      {{ rotuloExibido() }}
    </span>
  `,
  styleUrl: './status-badge.component.scss',
})
export class StatusBadgeComponent {
  readonly variant = input<DrawerBadgeVariant>('neutral');
  readonly label = input<string>();
  readonly icon = input<string>();
  readonly status = input<string | null>();
  readonly wrap = input(false);
  readonly rotuloExibido = computed(() => {
    const status = this.status();
    return status == null ? this.label() : rotuloDoStatus(status);
  });
  readonly varianteExibida = computed(() => {
    const status = this.status();
    return status == null ? this.variant() : varianteDoStatus(status);
  });
}
