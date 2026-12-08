import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MyLimitsComponent } from './my-limits.component';
import { LimitsService } from '../../services/limits.service';

describe('MyLimitsComponent', () => {
  let fixture: ComponentFixture<MyLimitsComponent>;
  let component: MyLimitsComponent;
  let limitsService: LimitsService;

  it('CA-49.3 e CA-49.4: Tentar novamente solicita nova carga após uma falha', async () => {
    const recarregar = jest.spyOn(limitsService, 'loadFromBackend').mockImplementation(() => undefined);
    try {
      limitsService.loadError.set('Falha simulada de carregamento.');
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const retry = element.querySelector<HTMLButtonElement>('[role="alert"] button.tentar-novamente');
      expect(retry?.textContent?.trim()).toBe('Tentar novamente');
      retry?.click();

      expect(recarregar).toHaveBeenCalledTimes(1);
    } finally {
      recarregar.mockRestore();
    }
  });
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [MyLimitsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    limitsService = TestBed.inject(LimitsService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(MyLimitsComponent);
    component = fixture.componentInstance;
    component.isLoading.set(false);
    fixture.detectChanges();
  });

  it('não exibe mais a aba Modelos no header', () => {
    const tabIds = component.pageHeaderTabs().map((t) => t.id);
    expect(tabIds).toEqual(['all', 'active', 'draft', 'completed']);
    expect(tabIds).not.toContain('templates');
  });

  it('exibe chips de Categoria, Departamento, ID e número de passos nos cards de fluxo simplificados', () => {
    component.showFlowTable.set(false);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="card-category-chip"]').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('[data-testid="card-department-chip"]').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('[data-testid="card-flow-id"]').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('[data-testid="card-steps-count"]').length).toBeGreaterThan(0);
    expect(el.querySelector('[data-testid="flow-live-telemetry"]')).toBeNull();
  });

  it('abre o modal de questionário ao clicar em Nova Alçada e navega ao criar fluxo', () => {
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.openCreateModal();
    fixture.detectChanges();
    expect(component.isCreateModalOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('app-flow-questionnaire')).not.toBeNull();

    const created = limitsService.createFlowFromQuestionnaire(
      {
        nome: 'Fluxo Teste Questionário',
        departamento: 'TODOS',
        categoria: 'EQUIPAMENTOS',
        temTeto: true,
        valorTeto: 12000,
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

    component.onFlowCreated({ rule: created, activated: true });
    expect(component.isCreateModalOpen()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/alcadas/editor', created.id]);
  });

  it('exibe faixa de cobertura por categoria e pré-seleciona categoria ao clicar', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="category-coverage-strip"]')).not.toBeNull();

    component.openCreateModal('SERVICOS_TERCEIROS');
    expect(component.preselectedCategory()).toBe('SERVICOS_TERCEIROS');
    expect(component.isCreateModalOpen()).toBe(true);
  });

  it('alterna status Ativo/Rascunho diretamente no card e bloqueia conflito de categoria+departamento', () => {
    const f1 = limitsService.createFlowFromQuestionnaire(
      {
        nome: 'Fluxo Ativo A',
        departamento: 'Financeiro',
        categoria: 'SERVICOS_TERCEIROS',
        temTeto: true,
        valorTeto: 10000,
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
    const f2 = limitsService.createFlowFromQuestionnaire(
      {
        nome: 'Fluxo Rascunho B',
        departamento: 'Financeiro',
        categoria: 'SERVICOS_TERCEIROS',
        temTeto: true,
        valorTeto: 20000,
        aprovadorAteTeto: 'DIRETOR',
        temFaixaAcima: false,
        duplaAprovacao: false,
        parecerTecnico: false,
        temSla: true,
        slaHoras: 24,
        antiFracionamento: true,
        regrasExtrasIds: [],
      },
      false,
    );

    // Tentar ativar f2 enquanto f1 está ativo deve ser bloqueado
    component.toggleFlowStatus(f2);
    expect(limitsService.getRuleById(f2.id)?.status).toBe('DRAFT');

    // Pausar f1 e então ativar f2 funciona
    component.toggleFlowStatus(f1);
    expect(limitsService.getRuleById(f1.id)?.status).toBe('DRAFT');
    component.toggleFlowStatus(f2);
    expect(limitsService.getRuleById(f2.id)?.status).toBe('ACTIVE');
  });

  it('navega para a aba de pedidos do fluxo ao acionar navigateToEditor com aba=pedidos', () => {
    const router = TestBed.inject(Router);
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.navigateToEditor('ALC-101', 'pedidos');
    expect(navSpy).toHaveBeenCalledWith(['/alcadas/editor', 'ALC-101'], {
      queryParams: { aba: 'pedidos' },
    });
  });
});
