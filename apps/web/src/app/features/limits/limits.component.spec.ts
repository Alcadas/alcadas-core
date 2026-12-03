import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { LimitsComponent } from './limits.component';
import { LimitsService } from './services/limits.service';

describe('LimitsComponent', () => {
  let component: LimitsComponent;
  let fixture: ComponentFixture<LimitsComponent>;
  let limitsService: LimitsService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LimitsComponent],
      providers: [
        LimitsService,
        provideRouter([
          { path: 'alcadas/minhas-alcadas', component: LimitsComponent },
          { path: 'alcadas/regras', component: LimitsComponent },
        ]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'id' ? 'ALC-TEST' : null),
              },
              queryParamMap: {
                get: () => null,
              },
            },
          },
        },
      ],
    }).compileComponents();

    limitsService = TestBed.inject(LimitsService);
    // Cria alçada prévia para teste de carregamento
    limitsService.createRule({
      id: 'ALC-TEST',
      title: 'Fluxo Existente Teste',
      department: 'Operações & Logística',
      locationOrCenter: 'Filial Curitiba',
      status: 'ACTIVE',
      ceilingAmount: 50000,
    });

    fixture = TestBed.createComponent(LimitsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('deve ser instanciado corretamente', () => {
    expect(component).toBeTruthy();
  });

  it('deve carregar dados da regra existente pelo ID da rota', () => {
    expect(component.currentRuleId()).toBe('ALC-TEST');
    expect(component.currentRuleTitle()).toBe('Fluxo Existente Teste');
    expect(component.flowDepartment()).toBe('Operações & Logística');
  });

  it('inicia no Modo Simples com simulador ao vivo e alterna para Modo Avançado sem Modelos Prontos', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(component.editorMode()).toBe('simple');
    expect(el.querySelector('[data-testid="flow-simple-editor"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="editor-live-simulator"]')).not.toBeNull();

    // Edição no Modo Simples regenera os nós e atualiza o simulador
    component.updateSimpleFaixa(0, { valorMaximo: 10000, papelAprovador: 'GERENTE' });
    component.simulatorAmount.set(12000);
    expect(component.simulationResult().violouTeto).toBe(true);

    component.simulatorAmount.set(8000);
    expect(component.simulationResult().violouTeto).toBe(false);
    expect(component.simulationApproversLabel()).toContain('Gerência');

    // Alterna para Modo Avançado e verifica coluna vertical + biblioteca só com regras
    component.switchEditorMode('advanced');
    component.isLibraryExpanded.set(true);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="rules-only-library"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="flow-vertical-column"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Modelos Prontos');
    expect(component.filteredTemplates().length).toBeGreaterThan(0);
  });

  it('bloqueia salvar como ativo quando há conflito de categoria + departamento', () => {
    limitsService.createRule({
      id: 'ALC-CONFLICT',
      title: 'Outro Fluxo Ativo',
      department: 'Operações & Logística',
      category: 'EQUIPAMENTOS',
      status: 'ACTIVE',
      ceilingAmount: 20000,
    });

    component.flowDepartment.set('Operações & Logística');
    component.flowCategory.set('EQUIPAMENTOS');
    component.flowStatus.set('ATIVO');

    expect(component.activeConflict()?.id).toBe('ALC-CONFLICT');

    const saveSpy = jest.spyOn(limitsService, 'saveWorkflow');
    component.saveWorkflow();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(component.saveErrorMessage()).toContain('Outro Fluxo Ativo');
  });

  it('deve salvar o workflow na API/Firestore via LimitsService', () => {
    const saveSpy = jest.spyOn(limitsService, 'saveWorkflow');
    component.currentRuleTitle.set('Workflow Editado');
    component.saveWorkflow();

    expect(saveSpy).toHaveBeenCalledWith(
      'ALC-TEST',
      expect.objectContaining({
        title: 'Workflow Editado',
        department: component.flowDepartment(),
        nodes: component.workflowNodes(),
      }),
    );
    expect(component.saveSuccessMessage()).toContain('sucesso');
  });

  it('deve atualizar parâmetros no nó selecionado', () => {
    const firstNode = component.workflowNodes()[0];
    component.selectNode(firstNode.id);
    expect(component.selectedNode()?.id).toBe(firstNode.id);

    component.updateNodeField('title', 'Novo Título da Etapa');
    expect(component.selectedNode()?.title).toBe('Novo Título da Etapa');
  });

  it('deve permitir adicionar nó a partir de modelo individual', () => {
    const totalAntes = component.workflowNodes().length;
    const tpl = component.ruleTemplates()[0];
    component.addNode(tpl);

    expect(component.workflowNodes().length).toBe(totalAntes + 1);
    expect(component.selectedNode()?.type).toBe(tpl.type);
  });

  it('deve remover nó do pipeline', () => {
    // Adiciona nó para depois remover
    const tpl = component.ruleTemplates()[0];
    component.addNode(tpl);
    const addedId = component.selectedNodeId()!;
    const total = component.workflowNodes().length;

    component.deleteNode(addedId);
    expect(component.workflowNodes().length).toBe(total - 1);
    expect(component.selectedNodeId()).toBeNull();
    expect(component.workflowNodes().some((n) => n.id === addedId)).toBe(false);
  });

  it('deve excluir o workflow atual e navegar para minhas alçadas', () => {
    const router = TestBed.inject(Router);
    const navSpy = jest.spyOn(router, 'navigate');
    const deleteSpy = jest.spyOn(limitsService, 'deleteRule');

    component.deleteWorkflow();

    expect(deleteSpy).toHaveBeenCalledWith('ALC-TEST');
    expect(navSpy).toHaveBeenCalledWith(['/alcadas/minhas-alcadas']);
  });

  describe('Associação entre departamento e unidade filial (Issue #110)', () => {
    it('ao selecionar Filial Rio de Janeiro, exibe apenas departamentos vinculados a ela e remove departamento não associado', () => {
      component.flowDepartment.set('Tecnologia & Infraestrutura');
      component.onCompanyChange('Filial Rio de Janeiro');
      fixture.detectChanges();

      const disponiveis = component.availableDepartments();
      expect(disponiveis).toEqual(['Engenharia & Obras', 'Operações & Logística']);
      expect(disponiveis).not.toContain('Tecnologia & Infraestrutura');
      expect(disponiveis).not.toContain('Controladoria & Finanças');
      expect(disponiveis).not.toContain('Jurídico & Compliance');
      expect(disponiveis).not.toContain('Recursos Humanos');
      expect(disponiveis).not.toContain('Compras & Suprimentos');

      // O departamento selecionado deve ter sido atualizado para um departamento válido da Filial Rio de Janeiro
      expect(disponiveis).toContain(component.flowDepartment());

      // Confere que o <select id="flowDeptSelect"> no DOM reflete apenas as opções da Filial Rio de Janeiro
      const options = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLOptionElement>(
          '#flowDeptSelect option',
        ),
      ).map((opt) => opt.textContent?.trim());
      expect(options).toEqual([
        'Todos os departamentos',
        'Engenharia & Obras',
        'Operações & Logística',
      ]);
    });
  });
});
