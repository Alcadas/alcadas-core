import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { CommandPaletteComponent } from './command-palette.component';
import { CommandPaletteService } from './command-palette.service';
import { AuthService } from '../../../core/auth/auth.service';
import { RequestsService } from '../../../features/requests/services/requests.service';
import { SettingsService } from '../../../features/settings/services/settings.service';
import { RequestItem } from '../../../features/requests/requests.models';

describe('CommandPaletteComponent (Ctrl+K)', () => {
  let fixture: ComponentFixture<CommandPaletteComponent>;
  let component: CommandPaletteComponent;
  let palette: CommandPaletteService;
  let router: Router;

  beforeEach(async () => {
    const reqs = signal<Partial<RequestItem>[]>([
      {
        id: 'sol-1',
        codigo: '#SOL-999',
        titulo: 'Compra de notebooks de engenharia',
        statusLabel: 'Em análise',
        categoriaLabel: 'Equipamentos',
        centroCustoNome: 'TI',
      },
    ]);

    await TestBed.configureTestingModule({
      imports: [CommandPaletteComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: () => true } },
        { provide: RequestsService, useValue: { requests: reqs } },
        {
          provide: SettingsService,
          useValue: {
            canCurrentUserAccessUrl: (url: string) => !url.includes('/auditoria'),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CommandPaletteComponent);
    component = fixture.componentInstance;
    palette = TestBed.inject(CommandPaletteService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('abre e fecha com Ctrl+K e respeita RBAC na listagem', () => {
    expect(palette.isOpen()).toBe(false);
    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    fixture.detectChanges();

    expect(palette.isOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="command-palette-dialog"]')).toBeTruthy();
    expect(component.allItems().some((i) => i.route === '/auditoria')).toBe(false);
    expect(component.allItems().some((i) => i.route === '/solicitacoes')).toBe(true);

    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(palette.isOpen()).toBe(false);
  });

  it('filtra solicitações por código e navega ao pressionar Enter', () => {
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    palette.open();
    fixture.detectChanges();
    component.onQueryChange('#SOL-999');
    fixture.detectChanges();

    expect(component.filteredItems().length).toBe(1);
    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(palette.isOpen()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/solicitacoes'], { queryParams: { q: '#SOL-999' } });
  });

  it('navega diretamente via atalhos Alt+<tecla> quando fora de inputs', () => {
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 's', altKey: true }));
    expect(navSpy).toHaveBeenCalledWith(['/solicitacoes'], { queryParams: undefined });

    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'n', altKey: true }));
    expect(navSpy).toHaveBeenCalledWith(['/solicitacoes/nova'], { queryParams: undefined });
  });
});
