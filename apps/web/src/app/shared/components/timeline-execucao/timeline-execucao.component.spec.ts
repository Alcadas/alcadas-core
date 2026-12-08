import { TestBed } from '@angular/core/testing';
import { TimelineExecucaoComponent } from './timeline-execucao.component';
import type { EstadoEtapa, EtapaExecucao } from './timeline-execucao.component';

describe('TimelineExecucaoComponent', () => {
  it('renderiza as etapas na ordem de execução', async () => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    const estados: EstadoEtapa[] = ['pendente', 'em_execucao', 'sucesso', 'falha'];
    const etapas = estados.map<EtapaExecucao>((estado, ordem) => ({
      id: estado, ordem, estado, nome: estado, logs: [],
    })).reverse();
    fixture.componentRef.setInput('etapas', etapas);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const steps = [...element.querySelectorAll('[data-testid="timeline-step"]')];
    expect(steps.map((step) => step.getAttribute('data-estado'))).toEqual(estados);
    expect(steps[3].querySelector('[data-testid="timeline-step-logs"]')).not.toBeNull();
  });

  it('CA-15 exibe a mensagem de fluxo vazio quando não há etapas', async () => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    fixture.componentRef.setInput('etapas', []);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="timeline-empty"]')?.textContent?.trim())
      .toBe('Este fluxo não possui etapas.');
  });

  it('CA-15 não renderiza etapas quando o fluxo está vazio', async () => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    fixture.componentRef.setInput('etapas', []);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('[data-testid="timeline-step"]')).toHaveLength(0);
  });
});
