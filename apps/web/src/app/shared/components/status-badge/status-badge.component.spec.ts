import { TestBed } from '@angular/core/testing';
import type { StatusSolicitacao } from '@alcadas-core/models';
import { StatusBadgeComponent, statusToBadgeVariant } from './status-badge.component';

describe('StatusBadgeComponent', () => {
  it('mapeia os estados para as variantes semânticas', () => {
    expect(statusToBadgeVariant('PENDENTE')).toBe('warning');
    expect(statusToBadgeVariant('APROVADA')).toBe('success');
    expect(statusToBadgeVariant('EM_AJUSTE')).toBe('info');
    expect(statusToBadgeVariant('REJEITADA')).toBe('danger');
  });

  it('CA-15 usa a variante neutral para um status desconhecido', () => {
    expect(statusToBadgeVariant('STATUS_DESCONHECIDO' as StatusSolicitacao)).toBe('neutral');
  });

  it('exibe o rótulo do status', async () => {
    await TestBed.configureTestingModule({ imports: [StatusBadgeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', 'Pendente');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="status-badge"]')?.textContent).toContain('Pendente');
  });

  it('renderiza o badge sem texto quando o rótulo está vazio', async () => {
    await TestBed.configureTestingModule({ imports: [StatusBadgeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', '');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="status-badge"]')?.textContent?.trim()).toBe('');
  });
});
