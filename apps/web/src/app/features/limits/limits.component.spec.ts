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

  it('inicia no Modo Fluxograma (advanced) e alterna para Formulário (simple) com simulador ao vivo', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(component.editorMode()).toBe('advanced');
    component.isLibraryExpanded.set(true);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="rules-only-library"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="flow-vertical-column"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Modelos Prontos');
    expect(component.filteredTemplates().length).toBeGreaterThan(0);

    // Alterna para Formulário (simple) e verifica simulador ao vivo
    component.switchEditorMode('simple');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="flow-simple-editor"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="editor-live-simulator"]')).not.toBeNull();

    // Edição no Modo Formulário regenera os nós e atualiza o simulador
    component.updateSimpleFaixa(0, { valorMaximo: 10000, papelAprovador: 'GERENTE' });
    component.simulatorAmount.set(12000);
    expect(component.simulationResult().violouTeto).toBe(true);

    component.simulatorAmount.set(8000);
    expect(component.simulationResult().violouTeto).toBe(false);
    expect(component.simulationApproversLabel()).toContain('Gerência');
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

  describe('Editor sem "Unidade" e lembrando o modo (#196)', () => {
    it('CA-01.1: não mostra o campo "Unidade" e lista todos os departamentos do tenant', () => {
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('#flowCompSelect')).toBeNull();
      const rotulos = Array.from(el.querySelectorAll('.meta-field-label')).map((l) =>
        l.textContent?.trim(),
      );
      expect(rotulos).toEqual(['Departamento', 'Categoria', 'Status', 'Teto calculado']);

      const todos = limitsService
        .getDepartmentsByUnit('Todas as Unidades (Global)')
        .map((d) => d.name);
      expect(component.availableDepartments()).toEqual(Array.from(new Set(todos)));
      // A regra de teste foi gravada na "Filial Curitiba" e continua abrindo com o departamento dela
      expect(component.flowDepartment()).toBe('Operações & Logística');
    });

    it('CA-01.1: salva o fluxo valendo para todas as unidades', () => {
      const saveSpy = jest.spyOn(limitsService, 'saveWorkflow');

      component.saveWorkflow();

      expect(saveSpy).toHaveBeenCalledWith(
        'ALC-TEST',
        expect.objectContaining({ company: 'Todas as Unidades (Global)' }),
      );
    });

    it('CA-01.1: depois de escolher "Avançado", o editor reabre no "Avançado"', () => {
      component.switchEditorMode('advanced');

      const reaberto = TestBed.createComponent(LimitsComponent);
      reaberto.detectChanges();

      expect(reaberto.componentInstance.editorMode()).toBe('advanced');
    });
  });

  describe('Torre de Controle — Aba Pedidos no Fluxo e Simulador de Impacto', () => {
    it('alterna para a aba Pedidos no Fluxo e exibe estado vazio quando não há pedidos', () => {
      component.openRequestsView();
      fixture.detectChanges();

      expect(component.activeView()).toBe('requests');
      expect(fixture.nativeElement.querySelector('[data-testid="flow-requests-monitor"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="flow-requests-empty"]')).toBeTruthy();
    });

    it('navega para /solicitacoes?fluxoId=... ao clicar em Filtrar em Solicitações', () => {
      const router = TestBed.inject(Router);
      const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

      component.openAllFlowRequests();
      expect(navSpy).toHaveBeenCalledWith(['/solicitacoes'], {
        queryParams: { fluxoId: 'ALC-TEST' },
      });
    });
  });
});
