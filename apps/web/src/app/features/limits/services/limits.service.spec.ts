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
});
