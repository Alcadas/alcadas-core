import { Routes } from '@angular/router';
import { SettingsShellComponent } from './components/settings-shell/settings-shell.component';

const loadProfile = () =>
  import('./pages/profile/profile.component').then((m) => m.ProfileComponent);

const loadOrganization = () =>
  import('./pages/organization/organization.component').then(
    (m) => m.OrganizationComponent,
  );

/**
 * Cada item do submenu de Configurações aponta para uma rota própria (#116).
 * Páginas que antes tinham abas recebem em `data.sections` quais blocos exibir.
 */
export const SETTINGS_ROUTES: Routes = [
  {
    path: '',
    component: SettingsShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'perfil' },

      // --- Conta pessoal ---
      {
        path: 'perfil',
        title: 'Meus dados · Alçadas',
        data: { sections: ['details', 'contacts'] },
        loadComponent: loadProfile,
      },
      {
        path: 'minha-alcada',
        title: 'Minha alçada · Alçadas',
        data: { sections: ['authority', 'history'] },
        loadComponent: loadProfile,
      },
      {
        path: 'seguranca',
        title: 'Segurança · Alçadas',
        loadComponent: () =>
          import('./pages/security/security.component').then(
            (m) => m.SecurityComponent,
          ),
      },
      {
        path: 'notificacoes',
        title: 'Notificações · Alçadas',
        loadComponent: () =>
          import('./pages/notifications/notifications.component').then(
            (m) => m.NotificationsComponent,
          ),
      },

      // --- Gestão corporativa ---
      {
        path: 'empresa',
        title: 'Empresa · Alçadas',
        data: { sections: ['company'] },
        loadComponent: loadOrganization,
      },
      {
        path: 'departamentos',
        title: 'Departamentos · Alçadas',
        data: { sections: ['departments'] },
        loadComponent: loadOrganization,
      },
      {
        path: 'funcionarios',
        title: 'Funcionários · Alçadas',
        data: { sections: ['employees'] },
        loadComponent: loadOrganization,
      },
      {
        path: 'delegacoes',
        title: 'Acessos e delegações · Alçadas',
        loadComponent: () =>
          import('../delegations/delegations.component').then(
            (m) => m.DelegationsComponent,
          ),
      },
      {
        path: 'politicas',
        title: 'Políticas de alçada · Alçadas',
        data: { sections: ['policies'] },
        loadComponent: loadOrganization,
      },
      // Endereço antigo da tela única de organização.
      { path: 'organizacao', pathMatch: 'full', redirectTo: 'empresa' },

      // --- Plataforma SaaS ---
      {
        path: 'clientes',
        title: 'Empresas & Clientes (SaaS) · Alçadas',
        loadComponent: () =>
          import('./pages/clients/clients.component').then(
            (m) => m.ClientsComponent,
          ),
      },
    ],
  },
];
