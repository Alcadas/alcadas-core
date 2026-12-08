import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SettingsService } from '../../services/settings.service';
import { ClientsComponent } from './clients.component';

describe('ClientsComponent', () => {

  it('CA-49.3 e CA-49.4: Tentar novamente solicita nova carga após uma falha', async () => {
    await TestBed.configureTestingModule({
      imports: [ClientsComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    const settings = TestBed.inject(SettingsService);
    const fixture = TestBed.createComponent(ClientsComponent);
    const recarregar = jest.spyOn(settings, 'carregarOuSincronizarTenantsComBackend').mockImplementation(() => undefined);
    try {
      settings.erroCarregarTenants.set('Falha simulada de carregamento.');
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
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it.each([
    ['ATIVO', 'Ativo'],
    ['SUSPENSO', 'Suspenso'],
  ] as const)('CA-46.2: apresenta o status %s do cliente como %s', async (status, rotulo) => {
    await TestBed.configureTestingModule({
      imports: [ClientsComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    const settings = TestBed.inject(SettingsService);
    settings.tenants.set([{ ...settings.activeTenant(), status }]);
    const fixture = TestBed.createComponent(ClientsComponent);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const badges = Array.from(element.querySelectorAll('.status-cell [data-testid="status-badge"]'),
      (badge) => badge.textContent?.trim(),
    );
    expect(badges).toContain(rotulo);
    expect(badges).not.toContain(status);
  });
});
