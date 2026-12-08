import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-alert',
  standalone: true,
  template: `
    <div data-testid="alert" [class]="severity()" [attr.role]="severity() === 'warning' || severity() === 'danger' ? 'alert' : 'status'">
      <span class="material-symbols-rounded" aria-hidden="true">{{ icons[severity()] }}</span>
      <div>
        @if (title()) { <strong>{{ title() }}</strong> }
        <ng-content />
      </div>
      @if (dismissible()) {
        <button type="button" aria-label="Fechar alerta" (click)="dismissed.emit()">×</button>
      }
    </div>
  `,
  styles: [`
    [data-testid='alert'] { display: flex; align-items: flex-start; gap: var(--space-2);
      padding: var(--space-3); border-radius: var(--radius-md); }
    strong { display: block; }
    button { margin-inline-start: auto; }
    .info { background: var(--color-info-bg); color: var(--color-info-text); }
    .success { background: var(--color-success-bg); color: var(--color-success-text); }
    .warning { background: var(--color-warning-bg); color: var(--color-warning-text); }
    .danger { background: var(--color-danger-bg); color: var(--color-danger-text); }
  `],
})
export class AlertComponent {
  readonly severity = input<'info' | 'success' | 'warning' | 'danger'>('info');
  readonly title = input<string>();
  readonly dismissible = input(false);
  readonly dismissed = output<void>();
  protected readonly icons = { info: 'info', success: 'check_circle', warning: 'warning', danger: 'error' };
}
