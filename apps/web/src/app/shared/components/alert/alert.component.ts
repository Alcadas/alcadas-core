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
  styleUrl: './alert.component.scss',
})
export class AlertComponent {
  readonly severity = input<'info' | 'success' | 'warning' | 'danger'>('info');
  readonly title = input<string>();
  readonly dismissible = input(false);
  readonly dismissed = output<void>();
  protected readonly icons = { info: 'info', success: 'check_circle', warning: 'warning', danger: 'error' };
}
