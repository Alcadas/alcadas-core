import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { PageHeaderComponent } from './page-header.component';
import { RequestsService } from '../../../features/requests/services/requests.service';
import { SettingsService } from '../../../features/settings/services/settings.service';
import { RequestItem } from '../../../features/requests/requests.models';

describe('PageHeaderComponent', () => {
  let component: PageHeaderComponent;
  let fixture: ComponentFixture<PageHeaderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageHeaderComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(PageHeaderComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('breadcrumbCurrent', 'Minhas Solicitações');
    fixture.detectChanges();
  });

  it('should create the page header component', () => {
    expect(component).toBeTruthy();
  });

  it('should emit search query change', () => {
    jest.spyOn(component.searchQueryChange, 'emit');
    component.onSearchInput('teste');
    expect(component.searchQueryChange.emit).toHaveBeenCalledWith('teste');
  });

  it('should clear search query on clearSearch', () => {
    jest.spyOn(component.searchQueryChange, 'emit');
    component.clearSearch();
    expect(component.searchQueryChange.emit).toHaveBeenCalledWith('');
  });

  it('should emit tab change on selectTab', () => {
    jest.spyOn(component.tabChange, 'emit');
    component.selectTab('aprovadas');
    expect(component.tabChange.emit).toHaveBeenCalledWith('aprovadas');
  });

  it('should emit quick action on quick action click and trigger contextual tour', () => {
    jest.spyOn(component.quickAction, 'emit');
    component.onQuickActionClick('tour');
    expect(component.quickAction.emit).toHaveBeenCalledWith('tour');
  });

  it('should toggle and close tutorial dropdown', () => {
    expect(component.isTutorialDropdownOpen()).toBe(false);
    component.toggleTutorialDropdown();
    expect(component.isTutorialDropdownOpen()).toBe(true);
    component.closeTutorialDropdown();
    expect(component.isTutorialDropdownOpen()).toBe(false);
  });

  it('should trigger assisted request creation tour', () => {
    jest.spyOn(component.quickAction, 'emit');
    component.startCreateRequestTour();
    expect(component.isTutorialDropdownOpen()).toBe(false);
    expect(component.quickAction.emit).toHaveBeenCalledWith('tour-create-request');
  });

  it('should trigger general onboarding tour', () => {
    jest.spyOn(component.quickAction, 'emit');
    component.startGeneralTour();
    expect(component.isTutorialDropdownOpen()).toBe(false);
    expect(component.quickAction.emit).toHaveBeenCalledWith('tour-general');
  });

  it('should close tutorial dropdown on document click outside', () => {
    component.isTutorialDropdownOpen.set(true);
    const outsideElement = document.createElement('div');
    document.body.appendChild(outsideElement);

    component.onDocumentClick({
      target: outsideElement,
    } as unknown as MouseEvent);

    expect(component.isTutorialDropdownOpen()).toBe(false);
    document.body.removeChild(outsideElement);
  });

  it('exibe estado vazio no popover de notificações quando não há alertas', () => {
    const btn = fixture.nativeElement.querySelector('[data-testid="btn-notifications"]') as HTMLButtonElement;
    btn.click();
    fixture.detectChanges();

    expect(component.isNotificationsOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="notifications-empty"]')).toBeTruthy();

    component.onEscapeKey();
    expect(component.isNotificationsOpen()).toBe(false);
  });
});

describe('PageHeaderComponent — Popover de Notificações com dados', () => {
  it('lista alertas de ajuste, quórum duplo 1/2 e pendências e navega ao clicar', async () => {
    const requestsSig = signal<Partial<RequestItem>[]>([
      { id: 'r1', codigo: '#SOL-10', titulo: 'Ajustar orçamento', status: 'EM_AJUSTE' },
      {
        id: 'r2',
        codigo: '#SOL-20',
        titulo: 'Compra crítica',
        status: 'PENDENTE',
        quorumFluxo: 'DUPLO',
        aprovacoesEtapaAtual: [{ usuarioId: 'u1', papel: 'APROVADOR_N2', em: '2026-11-01T10:00:00Z' }],
      },
      { id: 'r3', codigo: '#SOL-30', titulo: 'Pendente simples', status: 'PENDENTE' },
    ]);

    await TestBed.configureTestingModule({
      imports: [PageHeaderComponent],
      providers: [
        provideRouter([]),
        { provide: RequestsService, useValue: { requests: requestsSig } },
        { provide: SettingsService, useValue: { canCurrentUserAccessUrl: () => true } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(PageHeaderComponent);
    const component = fixture.componentInstance;
    const router = TestBed.inject(Router);
    const navSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.componentRef.setInput('breadcrumbCurrent', 'Dashboard');
    fixture.detectChanges();

    expect(component.hasEffectiveUnread()).toBe(true);
    expect(component.notifications().length).toBe(3);
    expect(component.notifications()[0].title).toContain('#SOL-10');
    expect(component.notifications()[1].title).toContain('1/2');
    expect(component.notifications()[2].title).toContain('1 solicitação pendente');

    component.toggleNotificationsDropdown();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="notifications-popover"]')).toBeTruthy();

    component.openNotification(component.notifications()[0]);
    expect(component.isNotificationsOpen()).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/solicitacoes'], {
      queryParams: { status: 'EM_AJUSTE', q: '#SOL-10' },
    });
  });
});
