import { ComponentFixture, TestBed } from '@angular/core/testing';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { LOCALE_ID } from '@angular/core';
import { DashboardComponent } from './dashboard.component';
import { AuthService } from '../../core/auth/auth.service';
import { RequestsService } from '../requests/services/requests.service';
import { SettingsService } from '../settings/services/settings.service';

describe('DashboardComponent', () => {

  it('CA-41.1: exibe o orçamento utilizado em reais arredondados no KPI', async () => {
    const requests = TestBed.inject(RequestsService);
    const request = requests.requests()[0];
    const dados = jest.spyOn(requests, 'requests')
      .mockReturnValue([{ ...request, status: 'PENDENTE', valor: 1234.5 }]);
    const settings = TestBed.inject(SettingsService);
    const acessoAprovacoes = jest.spyOn(settings, 'canCurrentUserAccessUrl').mockReturnValue(true);
    try {
      const budgetFixture = TestBed.createComponent(DashboardComponent);
      budgetFixture.detectChanges();
      await budgetFixture.whenStable();

      const element: HTMLElement = budgetFixture.nativeElement;
      expect(element.querySelector('.dashboard-kpis-grid .kpi-value')?.textContent
        ?.replace(/\s+/g, ' ').trim()).toBe('R$ 1.235');
    } finally {
      acessoAprovacoes.mockRestore();
      dados.mockRestore();
    }
  });
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;

  beforeEach(async () => {
    registerLocaleData(localePt, 'pt-BR');
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: LOCALE_ID, useValue: 'pt-BR' },
        {
          provide: AuthService,
          useValue: {
            user: () => ({ name: 'Admin Teste', role: 'ADMIN' }),
            isAuthenticated: () => true,
          },
        },
      ],
    }).compileComponents();

    const requestsService = TestBed.inject(RequestsService);
    requestsService.seedForTesting();
    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('should create dashboard component', () => {
    expect(component).toBeTruthy();
  });

  it('should have initial chart data and budget segments', () => {
    expect(component.chartRequests().length).toBeGreaterThan(0);
    expect(component.budgetSegments().length).toBeGreaterThan(0);
  });

  it('adapta o subtítulo do banner para SOLICITANTE sem mencionar fila de aprovação', () => {
    TestBed.inject(SettingsService).syncSessionContext({
      email: 'sol@startop.test',
      tenantId: 'startop',
      name: 'Solicitante',
      role: 'SOLICITANTE',
    });
    fixture.detectChanges();

    expect(component.welcomeSubtitle()).not.toContain('aguardando aprovação');
  });

  describe('#167: atalhos do banner respeitam o papel (ADR-007)', () => {
    const botoes = () =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '.welcome-actions button',
        ),
      ).map((b) => b.textContent?.replace(/\s+/g, ' ').trim() ?? '');

    const entrarComo = (role: string) => {
      TestBed.inject(SettingsService).syncSessionContext({
        email: `${role.toLowerCase()}@startop.test`,
        tenantId: 'startop',
        name: role,
        role,
      });
      fixture.detectChanges();
    };

    it('solicitante não vê "Ir para Aprovações", só "Nova Solicitação"', () => {
      entrarComo('SOLICITANTE');
      expect(botoes().some((t) => t.includes('Ir para Aprovações'))).toBe(false);
      expect(botoes().some((t) => t.includes('Nova Solicitação'))).toBe(true);
    });

    it('gerente vê "Ir para Aprovações" e não vê "Nova Solicitação" (SoD)', () => {
      entrarComo('APROVADOR_N2');
      expect(botoes().some((t) => t.includes('Ir para Aprovações'))).toBe(true);
      expect(botoes().some((t) => t.includes('Nova Solicitação'))).toBe(false);
    });

    it('auditor não vê nenhum dos dois atalhos', () => {
      entrarComo('AUDITOR');
      expect(botoes()).toEqual([]);
    });

    const el = () => fixture.nativeElement as HTMLElement;

    it('CA-02.4 (#200): solicitante vê o painel dos próprios pedidos, sem orçamento nem auditoria', () => {
      entrarComo('SOLICITANTE');
      expect(el().querySelector('[data-testid="painel-solicitante"]')).not.toBeNull();
      expect(el().querySelector('.dashboard-kpis-grid')).toBeNull();
      expect(el().textContent).not.toContain('Orçamento');
    });

    it('#200: quem aprova (e o auditor) continua no painel de gestão', () => {
      for (const papel of ['APROVADOR_N2', 'AUDITOR']) {
        entrarComo(papel);
        expect(el().querySelector('[data-testid="painel-solicitante"]')).toBeNull();
        expect(el().querySelector('.dashboard-kpis-grid')).not.toBeNull();
      }
    });

    it('exibe alerta de pendências de assinatura para diretor/gerência quando há pedidos pendentes', () => {
      entrarComo('DIRETOR_CFO');
      if (component.pendingForSignature().length > 0) {
        expect(el().querySelector('[data-testid="pending-signature-banner"]')).not.toBeNull();
      }
      entrarComo('SOLICITANTE');
      expect(el().querySelector('[data-testid="pending-signature-banner"]')).toBeNull();
    });
  });

  it('should toggle period filter', () => {
    component.setPeriod('dia');
    expect(component.selectedPeriod()).toBe('dia');

    component.setPeriod('semana');
    expect(component.selectedPeriod()).toBe('semana');
  });

  it('aciona requestsService.ensureLoaded() ao inicializar o Dashboard', () => {
    const requestsService = TestBed.inject(RequestsService);
    const spy = jest.spyOn(requestsService, 'ensureLoaded');
    const novaFixture = TestBed.createComponent(DashboardComponent);
    novaFixture.detectChanges();
    expect(spy).toHaveBeenCalled();
  });
});
