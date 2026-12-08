import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TimelineExecucaoComponent } from './timeline-execucao.component';
import type { EstadoEtapa, EtapaExecucao } from './timeline-execucao.component';

describe('TimelineExecucaoComponent', () => {
  it.each([
    ['CA-51.1', 'ajuste', 'Aguardando ajuste'],
    ['CA-51.4', 'falha', 'Falhou'],
  ] as const)('%s exibe o rótulo de %s como "%s"', async (_ca, estado, rotulo) => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    fixture.componentRef.setInput('etapas', [{ id: 'decisao', ordem: 2, estado, nome: 'Decisão', logs: [] }]);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const step = element.querySelector('[data-testid="timeline-step"]');
    expect(step?.getAttribute('data-estado')).toBe(estado);
    expect(step?.querySelector('.estado')?.textContent?.trim()).toBe(rotulo);
  });

  it('CA-51.3 mostra a mensagem de lista vazia em uma etapa em ajuste sem registros', async () => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    fixture.componentRef.setInput('etapas', [{
      id: 'decisao', ordem: 2, estado: 'ajuste', nome: 'Decisão', logs: [],
    }]);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="timeline-step-logs"]')?.textContent?.trim())
      .toBe('Sem registros nesta etapa.');
  });

  it.each(['28/10/2026 10:15', '08/12/2026 10:15'])(
    'CA-51.2 preserva a data já formatada %s no registro da etapa',
    async (dataHora) => {
      await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
      const fixture = TestBed.createComponent(TimelineExecucaoComponent);
      fixture.componentRef.setInput('etapas', [{
        id: 'decisao', ordem: 1, estado: 'falha', nome: 'Decisão',
        logs: [{ timestampUtc: dataHora, mensagem: 'Motivo da decisão' }],
      }]);
      fixture.detectChanges();
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const logs = element.querySelector('[data-testid="timeline-step-logs"]');
      expect(logs?.textContent).toContain(dataHora);
      expect(logs?.querySelector('time')).toBeNull();
    },
  );

  it('CA-40.1 não reintroduz os tons legados da marca no SCSS da timeline', () => {
    const estilos = readFileSync(join(__dirname, 'timeline-execucao.component.scss'), 'utf8');

    expect(estilos).not.toMatch(/#(?:4f46e5|6366f1|4338ca|3730a3|eef2ff|c7d2fe)\b/i);
  });

  it('renderiza as etapas na ordem de execução', async () => {
    await TestBed.configureTestingModule({ imports: [TimelineExecucaoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TimelineExecucaoComponent);
    const estados: EstadoEtapa[] = ['pendente', 'em_execucao', 'sucesso', 'falha', 'ajuste'];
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
