import { TestBed } from '@angular/core/testing';
import { CardComponent } from './card.component';

describe('CardComponent', () => {
  it('exibe o título do cartão', async () => {
    await TestBed.configureTestingModule({ imports: [CardComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CardComponent);
    fixture.componentRef.setInput('title', 'Resumo');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="card-title"]')?.textContent).toContain('Resumo');
  });

  it('renderiza o cartão sem cabeçalho quando o título está vazio', async () => {
    await TestBed.configureTestingModule({ imports: [CardComponent] }).compileComponents();
    const fixture = TestBed.createComponent(CardComponent);
    fixture.componentRef.setInput('title', '');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const card = element.querySelector('[data-testid="card"]');
    expect(card).not.toBeNull();
    expect(card?.querySelector('[data-testid="card-title"]')).toBeNull();
  });
});
