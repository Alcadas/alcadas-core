import { TestBed } from '@angular/core/testing';
import type { StatusSolicitacao } from '@alcadas-core/models';
import { StatusBadgeComponent, statusToBadgeVariant } from './status-badge.component';

describe('StatusBadgeComponent', () => {

  it.each([
    [undefined, false],
    [true, true],
  ])('CA-43.5: quebra o rótulo longo somente quando wrap é ativado (%s)', async (wrap, esperado) => {
    await TestBed.configureTestingModule({ imports: [StatusBadgeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    const rotulo = 'Aguardando ajuste pelo solicitante';
    fixture.componentRef.setInput('label', rotulo);
    if (wrap !== undefined) fixture.componentRef.setInput('wrap', wrap);

    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const badge = element.querySelector('[data-testid="status-badge"]');
    expect(badge?.textContent?.trim()).toBe(rotulo);
    expect(badge?.classList.contains('wrap')).toBe(esperado);
  });
  it('exibe status conhecido e usa o rótulo neutro para um código desconhecido', async () => {
    await TestBed.configureTestingModule({ imports: [StatusBadgeComponent] }).compileComponents();
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    const element: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('status', 'APROVADA');
    fixture.detectChanges();
    const badge = element.querySelector('[data-testid="status-badge"]');
    expect(badge?.textContent?.trim()).toBe('Aprovada');
    expect(badge?.classList.contains('success')).toBe(true);

    fixture.componentRef.setInput('status', 'XYZ');
    fixture.detectChanges();
    expect(badge?.textContent?.trim()).toBe('Outro');
    expect(badge?.classList.contains('neutral')).toBe(true);
  });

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
