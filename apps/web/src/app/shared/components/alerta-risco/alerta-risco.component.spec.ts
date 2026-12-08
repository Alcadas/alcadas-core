import { TestBed } from '@angular/core/testing';
import { AlertaRiscoComponent } from './alerta-risco.component';

describe('AlertaRiscoComponent', () => {
  it('anuncia a mensagem de risco de duplicidade', async () => {
    await TestBed.configureTestingModule({ imports: [AlertaRiscoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AlertaRiscoComponent);
    fixture.componentRef.setInput('risco', { tipo: 'DUPLICIDADE', severidade: 'danger', mensagem: 'Possível duplicidade' });
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="alerta-risco"] [role="alert"]')?.textContent).toContain('Possível duplicidade');
  });

  it('omite o alerta quando o risco é nulo', async () => {
    await TestBed.configureTestingModule({ imports: [AlertaRiscoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AlertaRiscoComponent);
    fixture.componentRef.setInput('risco', null);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="alerta-risco"]')).toBeNull();
  });
});
