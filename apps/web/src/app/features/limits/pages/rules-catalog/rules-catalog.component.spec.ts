import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RulesCatalogComponent } from './rules-catalog.component';
import { LimitsService } from '../../services/limits.service';

describe('RulesCatalogComponent (Regras Reutilizáveis Reais)', () => {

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
  let fixture: ComponentFixture<RulesCatalogComponent>;
  let component: RulesCatalogComponent;
  let limitsService: LimitsService;

  it('CA-48.6: informa por aria-pressed qual modelo foi selecionado', async () => {
    const element: HTMLElement = fixture.nativeElement;
    const card = element.querySelector<HTMLButtonElement>('button.rc-model-card');
    expect(card?.getAttribute('aria-pressed')).toBe('false');

    card?.click();
    await fixture.whenStable();

    expect(card?.getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelectorAll('button.rc-model-card[aria-pressed="true"]')).toHaveLength(1);
  });

  it.each([
    ['SLA_TIMER', '#rc-sla', '#rc-val', 'Prazo em horas'],
    ['CONDITION_VALUE', '#rc-val', '#rc-sla', 'Valor máximo permitido (R$)'],
  ])('CA-48.7: o modelo %s abre somente o campo correspondente ao seu tipo', async (
    tipo, campoEsperado, campoAusente, rotulo,
  ) => {
    const modelo = component.modelosProntos().find((regra) => regra.type === tipo);
    expect(modelo).toBeDefined();
    const element: HTMLElement = fixture.nativeElement;
    const card = Array.from(element.querySelectorAll<HTMLButtonElement>('button.rc-model-card'))
      .find((botao) => botao.querySelector('strong')?.textContent?.trim() === modelo?.title);

    card?.click();
    await fixture.whenStable();

    expect(element.querySelector(campoEsperado)).not.toBeNull();
    expect(element.querySelector(`label[for="${campoEsperado.slice(1)}"]`)?.textContent)
      .toContain(rotulo);
    expect(element.querySelector(campoAusente)).toBeNull();
  });

  it('CA-48.7: informa que zero não é um prazo válido para um modelo SLA', async () => {
    component.openCreateModal('SLA_TIMER');
    component.formTitle.set('Prazo de aprovação');
    component.formSlaHours.set(0);
    component.saveRule();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('app-alert[severity="danger"]')?.textContent)
      .toContain('O prazo de SLA deve ser maior que zero.');
  });

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [RulesCatalogComponent],
      providers: [LimitsService, provideRouter([])],
    }).compileComponents();

    limitsService = TestBed.inject(LimitsService);
    fixture = TestBed.createComponent(RulesCatalogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('lista as regras reais do LimitsService e filtra por tipo e busca', () => {
    expect(component.allRules().length).toBeGreaterThan(0);

    component.activeFilter.set('CONDITION_VALUE');
    expect(component.filteredRules().every((r) => r.type === 'CONDITION_VALUE')).toBe(true);

    component.activeFilter.set('ALL');
    component.onlyCustom.set(true);
    expect(component.filteredRules().every((r) => r.category === 'CUSTOM')).toBe(true);
  });

  it('cria regra personalizada real que fica imediatamente disponível no LimitsService', () => {
    const antes = limitsService.ruleTemplatesState().length;

    component.openCreateModal('CONDITION_VALUE');
    component.formTitle.set('Teto Emergencial R$ 25k');
    component.formValueMax.set(25000);
    component.saveRule();

    expect(component.isModalOpen()).toBe(false);
    expect(limitsService.ruleTemplatesState().length).toBe(antes + 1);
    const criada = limitsService
      .ruleTemplatesState()
      .find((r) => r.title === 'Teto Emergencial R$ 25k');
    expect(criada?.defaultConfig.valueMax).toBe(25000);
  });

  it('valida nome vazio e valor <= 0 ao criar regra', () => {
    component.openCreateModal('CONDITION_VALUE');
    component.formTitle.set('   ');
    component.saveRule();
    expect(component.formError()).toContain('nome');

    component.formTitle.set('Regra Inválida');
    component.formValueMax.set(0);
    component.saveRule();
    expect(component.formError()).toContain('maior que zero');
  });

  it('permite editar e excluir regras personalizadas, mas protege regras padrão do sistema', () => {
    const padrao = component.allRules().find((r) => r.category === 'STANDARD')!;
    const totalAntes = component.allRules().length;
    component.deleteRule(padrao);
    expect(component.allRules().length).toBe(totalAntes);

    const custom = component.allRules().find((r) => r.category === 'CUSTOM')!;
    component.deleteRule(custom);
    expect(component.allRules().some((r) => r.title === custom.title)).toBe(false);
  });

  it('bloqueia exclusão de regra personalizada quando está vinculada a um fluxo e exibe alerta', () => {
    component.openCreateModal('CONDITION_VALUE');
    component.formTitle.set('Regra Vinculada Teste');
    component.formValueMax.set(20000);
    component.saveRule();

    const criada = component.allRules().find((r) => r.title === 'Regra Vinculada Teste')!;
    jest.spyOn(component, 'flowsUsingCount').mockReturnValue(2);

    component.deleteRule(criada);

    expect(component.allRules().some((r) => r.title === 'Regra Vinculada Teste')).toBe(true);
    expect(component.deleteWarningMessage()).toContain('em uso em 2 fluxo(s)');
  });

  it('exibe feedback de propagação ao editar uma regra usada em fluxos', () => {
    const custom = component.allRules().find((r) => r.category === 'CUSTOM');
    expect(custom).toBeDefined();
    if (!custom) return;

    jest
      .spyOn(component['limitsService'], 'updateRuleTemplate')
      .mockReturnValue({ updatedFlowsCount: 2 });

    component.openEditModal(custom);
    component.formTitle.set('Regra Editada Propagada');
    component.saveRule();
    fixture.detectChanges();

    expect(component.saveFeedbackMessage()).toContain('propagada automaticamente para 2 fluxo(s)');
    const banner = fixture.nativeElement.querySelector('[data-testid="rule-propagation-feedback"]');
    expect(banner).not.toBeNull();
  });
});
