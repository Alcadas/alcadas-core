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
  styleUrl: './card.component.scss',
})
export class CardComponent {
  readonly title = input<string>();
  readonly subtitle = input<string>();
  readonly padding = input<'none' | 'sm' | 'md' | 'lg'>('md');
  readonly variant = input<'default' | 'muted' | 'outlined'>('default');
}
