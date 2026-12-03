import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DashboardComponent } from './dashboard.component';
import { AuthService } from '../../core/auth/auth.service';
import { RequestsService } from '../requests/services/requests.service';
import { SettingsService } from '../settings/services/settings.service';

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;

  beforeEach(async () => {
    jest.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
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
    jest.advanceTimersByTime(700);
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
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
