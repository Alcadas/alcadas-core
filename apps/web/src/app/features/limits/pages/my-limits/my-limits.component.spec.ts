import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MyLimitsComponent } from './my-limits.component';
import { LimitsService } from '../../services/limits.service';

describe('MyLimitsComponent', () => {
  let fixture: ComponentFixture<MyLimitsComponent>;
  let component: MyLimitsComponent;
  let limitsService: LimitsService;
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

  it('exibe chips de Categoria e Departamento nos cards de fluxo', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="card-category-chip"]').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('[data-testid="card-department-chip"]').length).toBeGreaterThan(0);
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
});
