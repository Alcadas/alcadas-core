import { Component, ElementRef, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TourService } from '../../../core/services/tour.service';
import { RequestsService } from '../../../features/requests/services/requests.service';
import { SettingsService } from '../../../features/settings/services/settings.service';
import { CommandPaletteService } from '../command-palette/command-palette.service';

export interface HeaderNotification {
  id: string;
  icon: string;
  variant: 'warning' | 'primary' | 'adjust';
  title: string;
  subtitle: string;
  route: string;
  queryParams?: Record<string, string>;
}

export interface PageHeaderTab {
  id: string;
  label: string;
  icon?: string;
  badge?: string | number;
  badgeVariant?: 'primary' | 'success' | 'warning' | 'danger' | 'adjust' | 'neutral';
}

@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './page-header.component.html',
  styleUrl: './page-header.component.scss',
})
export class PageHeaderComponent {
  private readonly router = inject(Router);
  private readonly elementRef = inject(ElementRef);
  protected readonly tourService = inject(TourService);
  private readonly requestsService = inject(RequestsService, { optional: true });
  private readonly settingsService = inject(SettingsService, { optional: true });
  private readonly commandPalette = inject(CommandPaletteService, { optional: true });

  openCommandPalette(): void {
    this.commandPalette?.open();
  }

  // Estado dos Dropdowns do Cabeçalho
  readonly isTutorialDropdownOpen = signal<boolean>(false);
  readonly isNotificationsOpen = signal<boolean>(false);

  // Notificações reais derivadas das solicitações carregadas
  readonly notifications = computed<HeaderNotification[]>(() => {
    const lista = this.requestsService?.requests() ?? [];
    if (lista.length === 0) return [];

    const items: HeaderNotification[] = [];
    const podeAprovar = this.settingsService
      ? this.settingsService.canCurrentUserAccessUrl('/aprovacoes')
      : true;

    const emAjuste = lista.filter((r) => r.status === 'EM_AJUSTE');
    for (const req of emAjuste.slice(0, 4)) {
      items.push({
        id: `ajuste-${req.id}`,
        icon: 'edit_note',
        variant: 'adjust',
        title: `${req.codigo} devolvida para ajuste`,
        subtitle: req.titulo,
        route: '/solicitacoes',
        queryParams: { status: 'EM_AJUSTE', q: req.codigo },
      });
    }

    if (podeAprovar) {
      const pendentes = lista.filter((r) => r.status === 'PENDENTE');
      const quorumParcial = pendentes.filter(
        (r) => r.quorumFluxo === 'DUPLO' && (r.aprovacoesEtapaAtual?.length ?? 0) === 1,
      );

      for (const req of quorumParcial.slice(0, 3)) {
        items.push({
          id: `quorum-${req.id}`,
          icon: 'group',
          variant: 'primary',
          title: `${req.codigo} aguarda 2ª assinatura (1/2)`,
          subtitle: req.titulo,
          route: '/aprovacoes',
        });
      }

      const restantes = pendentes.length - quorumParcial.length;
      if (restantes > 0) {
        items.push({
          id: 'pendentes-fila',
          icon: 'pending_actions',
          variant: 'warning',
          title:
            restantes === 1
              ? '1 solicitação pendente na fila'
              : `${restantes} solicitações pendentes na fila`,
          subtitle: 'Acesse Aprovações para revisar e decidir',
          route: '/aprovacoes',
        });
      }
    }

    return items;
  });

  readonly hasEffectiveUnread = computed(
    () => this.hasUnreadAlerts() || this.notifications().length > 0,
  );

  // Tier 1: Breadcrumb & Busca
  readonly breadcrumbRoot = input<string>('Alçadas');
  readonly breadcrumbRootRoute = input<string | null>(null);
  readonly breadcrumbCurrent = input.required<string>();
  readonly searchPlaceholder = input<string>('Buscar...');
  readonly showSearch = input<boolean>(true);
  readonly searchQuery = input<string>('');
  readonly showQuickIcons = input<boolean>(true);
  readonly hasUnreadAlerts = input<boolean>(false);

  // Nome legível da tela atual para o rótulo do dropdown
  readonly currentScreenName = computed(() => this.breadcrumbCurrent() || 'esta tela');

  // Tier 2: Sub-header de Contexto & Abas
  readonly showTier2 = input<boolean>(true);
  readonly contextIcon = input<string | null>(null);
  readonly contextTitle = input<string | null>(null);
  readonly contextSubtitle = input<string | null>(null);
  readonly tabs = input<PageHeaderTab[]>([]);
  readonly activeTab = input<string>('');

  // Eventos de saída
  readonly searchQueryChange = output<string>();
  readonly tabChange = output<string>();
  readonly quickAction = output<string>();

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isTutorialDropdownOpen() && !this.isNotificationsOpen()) return;
    const target = event.target as HTMLElement | null;
    if (target && !this.elementRef.nativeElement.contains(target)) {
      this.closeTutorialDropdown();
      this.closeNotificationsDropdown();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeTutorialDropdown();
    this.closeNotificationsDropdown();
  }

  toggleNotificationsDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.closeTutorialDropdown();
    this.isNotificationsOpen.update((open) => !open);
    this.quickAction.emit('notifications');
  }

  closeNotificationsDropdown(): void {
    this.isNotificationsOpen.set(false);
  }

  openNotification(item: HeaderNotification): void {
    this.closeNotificationsDropdown();
    void this.router.navigate([item.route], {
      queryParams: item.queryParams,
    });
  }

  toggleTutorialDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.closeNotificationsDropdown();
    this.isTutorialDropdownOpen.update((open) => !open);
  }

  closeTutorialDropdown(): void {
    this.isTutorialDropdownOpen.set(false);
  }

  startTourForCurrentScreen(): void {
    this.closeTutorialDropdown();
    this.tourService.startTourForCurrentRoute();
    this.quickAction.emit('tour');
  }

  startCreateRequestTour(): void {
    this.closeTutorialDropdown();
    this.tourService.startTour('criar-solicitacao');
    this.quickAction.emit('tour-create-request');
  }

  startGeneralTour(): void {
    this.closeTutorialDropdown();
    this.tourService.startTour('onboarding');
    this.quickAction.emit('tour-general');
  }

  goToTutorialsGuide(): void {
    this.closeTutorialDropdown();
    void this.router.navigate(['/tutoriais']);
    this.quickAction.emit('tutorials');
  }

  onSearchInput(value: string): void {
    this.searchQueryChange.emit(value);
  }

  clearSearch(): void {
    this.searchQueryChange.emit('');
  }

  selectTab(tabId: string): void {
    this.tabChange.emit(tabId);
  }

  onQuickActionClick(action: string): void {
    if (action === 'tutorials') {
      this.goToTutorialsGuide();
    } else if (action === 'tour') {
      this.startTourForCurrentScreen();
    }
    this.quickAction.emit(action);
  }
}
