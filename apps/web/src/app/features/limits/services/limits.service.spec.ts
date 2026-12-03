import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MODELOS_REGRAS_ALCADA } from '@alcadas-core/models';
import { LimitsService } from './limits.service';
import { AuthService } from '../../../core/auth/auth.service';
import { SettingsService } from '../../settings/services/settings.service';

describe('LimitsService', () => {
  let service: LimitsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        LimitsService,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => true,
          },
        },
      ],
    });
    service = TestBed.inject(LimitsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('deve instanciar o serviço', () => {
    expect(service).toBeTruthy();
    expect(service.marketModels.length).toBeGreaterThanOrEqual(4);
  });

  it('deve criar regra de alçada a partir de modelo pré-definido', () => {
    const modelo = MODELOS_REGRAS_ALCADA[0];
    const rule = service.createRuleFromModelo(modelo, {
      nome: 'Reembolso Customizado',
    });

    expect(rule.title).toBe('Reembolso Customizado');
    expect(rule.modeloId).toBe(modelo.id);
    expect(rule.nodes?.length).toBeGreaterThan(0);
    expect(service.getRuleById(rule.id)).toBeDefined();
  });

  it('deve atualizar regra existente', () => {
    const created = service.createRule({ title: 'Regra Inicial' });
    const updated = service.updateRule(created.id, { title: 'Regra Atualizada', ceilingAmount: 90000 });

    expect(updated?.title).toBe('Regra Atualizada');
    expect(updated?.ceilingAmount).toBe(90000);
    expect(service.getRuleById(created.id)?.title).toBe('Regra Atualizada');
  });

  it('deve duplicar regra existente com status Rascunho', () => {
    const created = service.createRule({ title: 'Regra Base', department: 'TI' });
    const copy = service.duplicateRule(created.id);

    expect(copy).toBeDefined();
    expect(copy?.id).not.toBe(created.id);
    expect(copy?.title).toBe('Regra Base (Cópia)');
    expect(copy?.status).toBe('DRAFT');
  });

  it('deve excluir regra definitivamente do estado, storage e backend', () => {
    const created = service.createRule({ id: 'DEL-123', title: 'Regra a Deletar' });
    expect(service.getRuleById('DEL-123')).toBeDefined();

    service.deleteRule('DEL-123');

    expect(service.getRuleById('DEL-123')).toBeUndefined();
    const stored = JSON.parse(localStorage.getItem('alcadas.workflows.v1') || '[]');
    expect(stored.find((r: { id: string }) => r.id === 'DEL-123')).toBeUndefined();
  });

  it('deve salvar e atualizar workflow com nós', () => {
    const saved = service.saveWorkflow('FLX-1234', {
      title: 'Fluxo Via Editor',
      department: 'Tecnologia da Informação',
      status: 'ACTIVE',
      nodes: [
        {
          id: 'n1',
          type: 'TRIGGER',
          title: 'Início',
          subtitle: '',
          tag: '',
          tagColor: '',
          icon: '',
          config: {},
        },
        {
          id: 'n2',
          type: 'CONDITION_VALUE',
          title: 'Teto 15k',
          subtitle: '',
          tag: '',
          tagColor: '',
          icon: '',
          config: { valueMax: 15000 },
        },
      ],
    });

    expect(saved.id).toBe('FLX-1234');
    expect(saved.title).toBe('Fluxo Via Editor');
    expect(saved.ceilingAmount).toBe(15000);
    expect(saved.nodes?.length).toBe(2);
  });

  it('propaga edição de regra reutilizável (via regraCatalogoId) para fluxos vinculados e recalcula o teto', () => {
    service.addRuleTemplate({
      id: 'regra-teto-ti',
      type: 'CONDITION_VALUE',
      title: 'Teto TI 25k',
      description: 'Teto inicial',
      icon: 'calculate',
      badge: 'Até R$ 25.000',
      badgeColor: '#644EF3',
      category: 'CUSTOM',
      defaultConfig: { operator: '<=', valueMin: 0, valueMax: 25000, currency: 'BRL' },
    });

    const wf = service.createFlowFromQuestionnaire(
      {
        nome: 'Equipamentos TI Propagado',
        departamento: 'Tecnologia & Infraestrutura',
        categoria: 'EQUIPAMENTOS',
        temTeto: true,
        valorTeto: 25000,
        regraTetoId: 'regra-teto-ti',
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

    expect(service.countFlowsUsingRule('Teto TI 25k', 'regra-teto-ti')).toBe(1);

    const { updatedFlowsCount } = service.updateRuleTemplate('Teto TI 25k', {
      id: 'regra-teto-ti',
      type: 'CONDITION_VALUE',
      title: 'Teto TI 40k',
      description: 'Teto atualizado',
      icon: 'calculate',
      badge: 'Até R$ 40.000',
      badgeColor: '#644EF3',
      category: 'CUSTOM',
      defaultConfig: { operator: '<=', valueMin: 0, valueMax: 40000, currency: 'BRL' },
    });

    expect(updatedFlowsCount).toBe(1);
    const atualizado = service.getRuleById(wf.id);
    expect(atualizado?.ceilingAmount).toBe(40000);
    expect(atualizado?.nodes?.some((n) => n.config.valueMax === 40000)).toBe(true);
  });

  describe('Consulta de departamentos por unidade e isolamento por tenant (Issue #110 / RNF07)', () => {
    it('retorna apenas os departamentos realmente associados à Filial Rio de Janeiro', () => {
      const deptsRio = service.getDepartmentsByUnit('Filial Rio de Janeiro').map((d) => d.name);

      expect(deptsRio).toEqual(['Engenharia & Obras', 'Operações & Logística']);
      expect(deptsRio).not.toContain('Tecnologia & Infraestrutura');
      expect(deptsRio).not.toContain('Controladoria & Finanças');
      expect(deptsRio).not.toContain('Jurídico & Compliance');
      expect(deptsRio).not.toContain('Recursos Humanos');
    });

    it('retorna apenas os departamentos associados à Filial Curitiba (modelagem N:N)', () => {
      const deptsCuritiba = service.getDepartmentsByUnit('Filial Curitiba').map((d) => d.name);

      expect(deptsCuritiba).toEqual([
        'Tecnologia & Infraestrutura',
        'Operações & Logística',
        'Recursos Humanos',
      ]);
      expect(deptsCuritiba).not.toContain('Engenharia & Obras');
      expect(deptsCuritiba).not.toContain('Jurídico & Compliance');
    });

    it('retorna todos os departamentos do tenant ativo para Todas as Unidades (Global)', () => {
      const deptsGlobal = service.getDepartmentsByUnit('Todas as Unidades (Global)');
      expect(deptsGlobal.length).toBe(service.departments().length);
    });

    it('isola estritamente os departamentos por tenant ao consultar por unidade (RNF07)', () => {
      const settingsService = TestBed.inject(SettingsService);
      settingsService.activeTenantId.set('nagoya-corp');

      const deptsRioNagoya = service.getDepartmentsByUnit('Filial Rio de Janeiro').map((d) => d.name);
      expect(deptsRioNagoya).toEqual([]);

      const deptsCuritibaNagoya = service.getDepartmentsByUnit('Filial Curitiba').map((d) => d.name);
      expect(deptsCuritibaNagoya).toEqual(['Engenharia Industrial']);
    });
  });

  describe('Persistência de regras customizadas e isolamento de localStorage', () => {
    it('atribui id estável ao criar regra customizada via addRuleTemplate', () => {
      service.addRuleTemplate({
        type: 'CONDITION_VALUE',
        title: 'Regra Persistida Teste',
        description: 'Teste de persistência',
        icon: 'calculate',
        badge: 'Até R$ 10.000',
        badgeColor: '#644EF3',
        category: 'CUSTOM',
        defaultConfig: { operator: '<=', valueMin: 0, valueMax: 10000, currency: 'BRL' },
      });

      const criada = service.ruleTemplatesState().find((r) => r.title === 'Regra Persistida Teste');
      expect(criada).toBeDefined();
      expect(criada?.id).toMatch(/^rule-/);
    });

    it('saveWorkflowWithFeedback confirma categoria no PUT e reverte estado em erro 400', () => {
      // Descarta o GET inicial disparado no construtor do serviço
      httpMock.match((r) => r.method === 'GET').forEach((r) => r.flush({ workflows: [] }));

      const existente = service.allRules()[0];
      const categoriaOriginal = existente.category;
      let resultadoSucesso: string | undefined;

      service
        .saveWorkflowWithFeedback(existente.id, {
          title: existente.title,
          department: existente.department,
          category: 'MATERIAL_ESCRITORIO',
          status: 'ACTIVE',
          nodes: existente.nodes ?? [],
        })
        .subscribe((saved) => {
          resultadoSucesso = saved.category;
        });

      const putOk = httpMock.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/organizacao/fluxos'));
      putOk.flush({ savedWorkflows: 1, savedRules: 0 });
      expect(resultadoSucesso).toBe('MATERIAL_ESCRITORIO');
      expect(service.getRuleById(existente.id)?.category).toBe('MATERIAL_ESCRITORIO');

      // Agora testa rollback quando o backend retorna 400 Bad Request
      let erroCapturado = '';
      service
        .saveWorkflowWithFeedback(existente.id, {
          title: existente.title,
          department: existente.department,
          category: 'INVALIDA',
          status: 'ACTIVE',
          nodes: existente.nodes ?? [],
        })
        .subscribe({
          error: (err: Error) => {
            erroCapturado = err.message;
          },
        });

      const putErro = httpMock.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/organizacao/fluxos'));
      putErro.flush(
        { message: 'O fluxo ativo precisa ter uma categoria válida do catálogo.' },
        { status: 400, statusText: 'Bad Request' },
      );

      expect(erroCapturado).toContain('categoria válida');
      expect(service.getRuleById(existente.id)?.category).toBe('MATERIAL_ESCRITORIO');
      expect(categoriaOriginal).toBeDefined();
    });

    it('loadFromBackend não sobrescreve categoria enquanto um PUT está em andamento', () => {
      httpMock.match((r) => r.method === 'GET').forEach((r) => r.flush({ workflows: [] }));

      const existente = service.allRules()[0];
      service
        .saveWorkflowWithFeedback(existente.id, {
          title: existente.title,
          department: existente.department,
          category: 'MATERIAL_ESCRITORIO',
          status: 'ACTIVE',
          nodes: existente.nodes ?? [],
        })
        .subscribe();

      // Simula navegação imediata disparando loadFromBackend antes do PUT terminar
      service.loadFromBackend();
      const getStale = httpMock.expectOne((r) => r.method === 'GET' && r.url.endsWith('/organizacao/fluxos'));
      getStale.flush({
        workflows: [{ ...existente, category: 'SERVICOS_TERCEIROS' }],
      });

      // Estado local permanece MATERIAL_ESCRITORIO (não regrediu para SERVICOS_TERCEIROS)
      expect(service.getRuleById(existente.id)?.category).toBe('MATERIAL_ESCRITORIO');

      const putReq = httpMock.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/organizacao/fluxos'));
      putReq.flush({ savedWorkflows: 1, savedRules: 0 });
      expect(service.getRuleById(existente.id)?.category).toBe('MATERIAL_ESCRITORIO');
    });
  });
});
