import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { LimitsComponent } from './limits.component';
import { LimitsService } from './services/limits.service';

describe('LimitsComponent', () => {

  it('CA-49.3: apresenta a mensagem de falha com a ação Tentar novamente', async () => {
    limitsService.loadError.set('Falha simulada de carregamento.');
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const retry = element.querySelector('button.tentar-novamente');
    expect(retry?.closest('[role="alert"]')?.textContent).toContain('Falha simulada de carregamento.');
    expect(retry?.textContent?.trim()).toBe('Tentar novamente');
  });

  it('CA-49.4: solicita nova carga ao clicar em Tentar novamente', async () => {
    const recarregar = jest.spyOn(limitsService, 'loadFromBackend')
      .mockImplementation(() => limitsService.loadError.set(null));
    try {
      limitsService.loadError.set('Falha simulada de carregamento.');
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      element.querySelector<HTMLButtonElement>('button.tentar-novamente')?.click();
      await fixture.whenStable();

      expect(recarregar).toHaveBeenCalledTimes(1);
      expect(element.querySelector('button.tentar-novamente')).toBeNull();
    } finally {
      recarregar.mockRestore();
    }
  });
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

  it('CA-48.4: abre no modo Simples quando não há preferência salva', async () => {
    await fixture.whenStable();

    const el: HTMLElement = fixture.nativeElement;
    expect(component.editorMode()).toBe('simple');
    expect(el.querySelector('[data-testid="flow-simple-editor"]')).not.toBeNull();
  });

  it('CA-46.6 exibe o elo e a explicação da aprovação com a terminologia de trilha protegida', async () => {
    component.switchEditorMode('advanced');
    const etapa = jest.spyOn(component, 'selectedPipelineStage').mockReturnValue({
      id: 'decisao-teste',
      title: 'Decisão',
      subtitle: 'Conferência da solicitação',
      roleLabel: 'Diretoria',
      status: 'approved',
      statusLabel: 'Aprovada',
      sequencia: 2,
      shortHash: 'abcd1234',
      relatedSeqs: [2],
      relatedElos: [{ sequencia: 2, shortHash: 'abcd1234' }],
    });

    try {
      fixture.detectChanges();
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const painel = element.querySelector('[aria-label="Detalhes da etapa do fluxo"]');
      expect(painel?.textContent).toContain('Elo da trilha de auditoria protegida');
      expect(painel?.querySelector('code')?.textContent).toContain('abcd1234');
      expect(painel?.querySelector('.stage-explanation')?.textContent).toContain('registro na trilha de auditoria protegida');
      expect(painel?.textContent).not.toMatch(/SHA-256/i);
    } finally {
      etapa.mockRestore();
    }
  });

  it('exibe Fluxo & Auditoria estático ao selecionar o modo Avançado e permite voltar ao simulador', async () => {
    const el: HTMLElement = fixture.nativeElement;
    component.switchEditorMode('advanced');
    await fixture.whenStable();

    expect(el.querySelector('[data-testid="flow-actions-audit-view"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="workflow-actions-pipeline"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="rules-only-library"]')).toBeNull();
    expect(el.querySelector('.btn-insert-rule')).toBeNull();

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

    const saveSpy = jest.spyOn(limitsService, 'saveWorkflowWithFeedback');
    component.saveWorkflow();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(component.saveErrorMessage()).toContain('Outro Fluxo Ativo');
  });

  it('deve salvar o workflow na API/Firestore via LimitsService', () => {
    const saveSpy = jest.spyOn(limitsService, 'saveWorkflowWithFeedback');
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
      component.switchEditorMode('simple');
      fixture.detectChanges();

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
      const saveSpy = jest.spyOn(limitsService, 'saveWorkflowWithFeedback');

      component.saveWorkflow();

      expect(saveSpy).toHaveBeenCalledWith(
        'ALC-TEST',
        expect.objectContaining({ company: 'Todas as Unidades (Global)' }),
      );
    });

    it('sincroniza o nó TRIGGER ao mudar a categoria do fluxo e persiste o novo ID', () => {
      component.onCategoryChange('MATERIAL_ESCRITORIO');

      expect(component.flowCategory()).toBe('MATERIAL_ESCRITORIO');
      const trigger = component.workflowNodes().find((n) => n.type === 'TRIGGER');
      expect(trigger?.config.category).toBe('MATERIAL_ESCRITORIO');
      expect(trigger?.subtitle).toContain('Material de Escritório');

      component.saveWorkflow();

      const saved = limitsService.getRuleById('ALC-TEST');
      expect(saved?.category).toBe('MATERIAL_ESCRITORIO');
      expect(saved?.nodes?.find((n) => n.type === 'TRIGGER')?.config.category).toBe(
        'MATERIAL_ESCRITORIO',
      );
    });

    it('exibe saveErrorMessage no DOM e não exibe sucesso falso quando o servidor rejeita o PUT', () => {
      jest
        .spyOn(limitsService, 'saveWorkflowWithFeedback')
        .mockReturnValue(throwError(() => new Error('Categoria inválida no catálogo.')));

      component.saveWorkflow();
      fixture.detectChanges();

      expect(component.isSaving()).toBe(false);
      expect(component.saveSuccessMessage()).toBeNull();
      expect(component.saveErrorMessage()).toBe('Categoria inválida no catálogo.');

      const toastErro = fixture.nativeElement.querySelector('[data-testid="save-error-toast"]');
      expect(toastErro).not.toBeNull();
      expect(toastErro.textContent).toContain('Categoria inválida no catálogo.');
    });

    it('propaga automaticamente mudança externa de categoria no LimitsService para a tela do fluxo', () => {
      limitsService.updateRule('ALC-TEST', {
        category: 'SERVICOS_TERCEIROS',
        nodes: [
          {
            id: 'n-trig',
            type: 'TRIGGER',
            title: 'Nova Solicitação de Equipamentos',
            subtitle: 'Categoria Equipamentos · Operações & Logística',
            tag: 'Origem',
            tagColor: '#3B82F6',
            icon: 'bolt',
            config: { category: 'EQUIPAMENTOS' },
          },
        ],
      });
      fixture.detectChanges();

      expect(component.flowCategory()).toBe('SERVICOS_TERCEIROS');
      const trigger = component.workflowNodes().find((n) => n.type === 'TRIGGER');
      expect(trigger?.config.category).toBe('SERVICOS_TERCEIROS');
      expect(trigger?.title).toBe('Nova Solicitação de Serviços de Terceiros');
      expect(trigger?.subtitle).toContain('Serviços de Terceiros');
    });

    it('grava regraCatalogoId ao adicionar regra personalizada, preserva no Modo Simples e permite desvincular', () => {
      component.addNode({
        id: 'REG-TI-FAIXAS',
        type: 'CONDITION_VALUE',
        title: 'Teto TI Personalizado',
        description: 'Regra vinculada ao catálogo',
        icon: 'payments',
        badge: 'Até R$ 40.000',
        badgeColor: '#644EF3',
        category: 'CUSTOM',
        defaultConfig: { operator: '<=', valueMin: 0, valueMax: 40000, currency: 'BRL' },
      });

      expect(component.selectedNode()?.config.regraCatalogoId).toBe('REG-TI-FAIXAS');

      // Editar faixa no Modo Simples preserva o vínculo regraCatalogoId
      component.updateSimpleFaixa(0, { valorMaximo: 25000 });
      expect(
        component.workflowNodes().some((n) => n.config?.regraCatalogoId === 'REG-TI-FAIXAS'),
      ).toBe(true);

      // Seleciona o nó vinculado e desvincula
      const vinculado = component
        .workflowNodes()
        .find((n) => n.config?.regraCatalogoId === 'REG-TI-FAIXAS');
      expect(vinculado).toBeDefined();
      if (vinculado) {
        component.selectNode(vinculado.id);
        component.unlinkSelectedNodeFromCatalog();
        expect(component.selectedNode()?.config.regraCatalogoId).toBeUndefined();
      }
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
