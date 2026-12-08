import { Component, input } from '@angular/core';

@Component({
  selector: 'app-card',
  standalone: true,
  template: `
    <section data-testid="card" [class]="variant()" [attr.data-padding]="padding()">
      @if (title()) { <h2 data-testid="card-title">{{ title() }}</h2> }
      @if (subtitle()) { <p>{{ subtitle() }}</p> }
      <ng-content select="[card-actions]" />
      <ng-content />
      <ng-content select="[card-footer]" />
    </section>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    section { background: var(--color-surface); border: var(--border-width) solid var(--color-border);
      border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); }
    .muted { background: var(--color-surface-muted); }
    .outlined { box-shadow: none; }
    [data-padding='sm'] { padding: var(--space-3); }
    [data-padding='md'] { padding: var(--space-4); }
    [data-padding='lg'] { padding: var(--space-6); }
    h2, p { margin: 0 0 var(--space-3); }
  `],
})
export class CardComponent {
  readonly title = input<string>();
  readonly subtitle = input<string>();
  readonly padding = input<'none' | 'sm' | 'md' | 'lg'>('md');
  readonly variant = input<'default' | 'muted' | 'outlined'>('default');
}
