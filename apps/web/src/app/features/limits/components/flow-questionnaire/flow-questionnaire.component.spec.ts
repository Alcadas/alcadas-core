import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FlowQuestionnaireComponent } from './flow-questionnaire.component';
import { LimitsService } from '../../services/limits.service';

describe('FlowQuestionnaireComponent', () => {
  let fixture: ComponentFixture<FlowQuestionnaireComponent>;
  let component: FlowQuestionnaireComponent;
  let limitsService: LimitsService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [FlowQuestionnaireComponent],
    }).compileComponents();

    limitsService = TestBed.inject(LimitsService);
    fixture = TestBed.createComponent(FlowQuestionnaireComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('gera nós e simula valor corretamente a partir das respostas do questionário', () => {
    component.nome.set('Equipamentos de TI');
    component.departamento.set('Tecnologia & Infraestrutura');
    component.categoria.set('EQUIPAMENTOS');
    component.temTeto.set(true);
    component.valorTeto.set(10000);
    component.aprovadorAteTeto.set('GERENTE');
    component.simulatorAmount.set(12000);

    expect(component.validationErrors()).toEqual([]);
    expect(component.previewNodes().some((n) => n.type === 'CONDITION_VALUE')).toBe(true);
    expect(component.simulationResult().violouTeto).toBe(true);

    component.simulatorAmount.set(8000);
    expect(component.simulationResult().violouTeto).toBe(false);
    expect(component.simulationApproversLabel()).toContain('Gerência');
  });

  it('cria fluxo ativo e emite evento created', () => {
    const spy = jest.fn();
    component.created.subscribe(spy);

    component.nome.set('Serviços Jurídicos');
    component.departamento.set('Jurídico & Compliance');
    component.categoria.set('SERVICOS_TERCEIROS');
    component.valorTeto.set(20000);

    component.submit(true);

    expect(spy).toHaveBeenCalledTimes(1);
    const { rule, activated } = spy.mock.calls[0][0];
    expect(activated).toBe(true);
    expect(rule.status).toBe('ACTIVE');
    expect(rule.category).toBe('SERVICOS_TERCEIROS');
    expect(rule.department).toBe('Jurídico & Compliance');
  });

  it('detecta conflito ativo para mesma categoria + departamento e permite apenas rascunho', () => {
    limitsService.createFlowFromQuestionnaire(
      {
        nome: 'Fluxo Existente',
        departamento: 'Financeiro',
        categoria: 'SERVICOS_TERCEIROS',
        temTeto: true,
        valorTeto: 5000,
        aprovadorAteTeto: 'GERENTE',
        temFaixaAcima: false,
        duplaAprovacao: false,
        parecerTecnico: false,
        temSla: true,
        slaHoras: 24,
        antiFracionamento: true,
        regrasExtrasIds: [],
      },
      true,
    );

    component.nome.set('Fluxo Conflitante');
    component.departamento.set('Financeiro');
    component.categoria.set('SERVICOS_TERCEIROS');

    expect(component.conflictRule()).not.toBeNull();

    const spy = jest.fn();
    component.created.subscribe(spy);
    component.submit(true);
    expect(spy).not.toHaveBeenCalled();

    component.submit(false);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].rule.status).toBe('DRAFT');
  });
});
