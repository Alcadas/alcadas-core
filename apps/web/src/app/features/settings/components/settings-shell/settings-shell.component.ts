import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SettingsService } from '../../services/settings.service';

export interface SettingsNavItem {
  path: string;
  label: string;
  icon: string;
  badge?: string;
  externalHint?: boolean;
}

@Component({
  selector: 'app-settings-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './settings-shell.component.html',
  styleUrl: './settings-shell.component.scss',
})
export class SettingsShellComponent {
  readonly settingsService = inject(SettingsService);
  readonly isNavCollapsed = signal(false);

  readonly personalItems: SettingsNavItem[] = [
    { path: 'perfil', label: 'Meus dados', icon: 'account_circle' },
    { path: 'minha-alcada', label: 'Minha alçada', icon: 'verified' },
    { path: 'seguranca', label: 'Segurança', icon: 'lock' },
    { path: 'notificacoes', label: 'Notificações', icon: 'notifications' },
  ];

  readonly workspaceItems = computed<SettingsNavItem[]>(() => {
    const allowed = this.settingsService.currentUserAllowedFeatures();
    const isSuper = this.settingsService.isPlatformSuperAdmin();
    if (!isSuper && !allowed.includes('organizacao') && !allowed.includes('delegacoes')) {
      return [];
    }
    return [
      { path: 'empresa', label: 'Empresa', icon: 'domain' },
      { path: 'departamentos', label: 'Departamentos', icon: 'account_tree' },
      { path: 'funcionarios', label: 'Funcionários', icon: 'badge' },
      { path: 'delegacoes', label: 'Acessos e delegações', icon: 'admin_panel_settings' },
      { path: 'politicas', label: 'Políticas de alçada', icon: 'policy' },
    ];
  });

  readonly platformSaasItems = computed<SettingsNavItem[]>(() => {
    if (!this.settingsService.isPlatformSuperAdmin()) {
      return [];
    }
    return [
      {
        path: 'clientes',
        label: 'Empresas & Clientes',
        icon: 'apartment',
        badge: 'SaaS',
      },
    ];
  });

  toggleSubnav(): void {
    this.isNavCollapsed.update((v) => !v);
  }

  constructor() {
    this.settingsService.carregarOuSincronizarTenantsComBackend();
  }
}
