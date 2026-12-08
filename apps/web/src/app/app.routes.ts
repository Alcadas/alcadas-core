import { Route } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Alçadas · Governança Financeira e Aprovações',
    loadComponent: () =>
      import('./features/landing/landing.component').then(
        (m) => m.LandingComponent,
      ),
  },
  {
    path: 'inicio',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'login',
    title: 'Entrar · Alçadas',
    loadComponent: () =>
      import('./features/auth/pages/login/login.component').then(
        (m) => m.LoginComponent,
      ),
  },
  {
    path: 'register',
    title: 'Criar Conta · Alçadas',
    loadComponent: () =>
      import('./features/register/register.component').then(
        (m) => m.RegisterComponent,
      ),
  },
  {
    path: 'recuperar-senha',
    title: 'Recuperar Senha · Alçadas',
    loadComponent: () =>
      import('./features/auth/pages/recuperar-senha/recuperar-senha').then(
        (m) => m.RecuperarSenha,
      ),
  },
  {
    path: 'verificarCodigo',
    title: 'Verificar Código · Alçadas',
    loadComponent: () =>
      import('./features/auth/pages/verificar-codigo/verificar-codigo').then(
        (m) => m.VerificarCodigo,
      ),
  },
  {
    path: 'novaSenha',
    title: 'Nova Senha · Alçadas',
    loadComponent: () =>
      import('./features/auth/pages/nova-senha/nova-senha').then(
        (m) => m.NovaSenha,
      ),
  },
  {
    // Rotas internas: protegidas pela sessão do Firebase Auth (CA-09.2)
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: 'dashboard',
        title: 'Dashboard · Alçadas',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        path: 'aprovacoes',
        title: 'Aprovações · Alçadas',
        loadComponent: () =>
          import('./features/approvals/approvals.component').then(
            (m) => m.ApprovalsComponent,
          ),
      },
      {
        path: 'solicitacoes',
        title: 'Solicitações · Alçadas',
        loadComponent: () =>
          import('./features/requests/requests.component').then(
            (m) => m.RequestsComponent,
          ),
      },
      {
        path: 'solicitacoes/nova',
        title: 'Nova Solicitação · Alçadas',
        data: { openCreateModal: true },
        loadComponent: () =>
          import('./features/requests/requests.component').then(
            (m) => m.RequestsComponent,
          ),
      },
      {
        path: 'alcadas',
        children: [
          {
            path: '',
            pathMatch: 'full',
            redirectTo: 'minhas-alcadas',
          },
          {
            path: 'minhas-alcadas',
            title: 'Fluxos de Alçada · Alçadas',
            loadComponent: () =>
              import(
                './features/limits/pages/my-limits/my-limits.component'
              ).then((m) => m.MyLimitsComponent),
          },
          {
            path: 'regras',
            title: 'Regras Reutilizáveis · Alçadas',
            loadComponent: () =>
              import(
                './features/limits/pages/rules-catalog/rules-catalog.component'
              ).then((m) => m.RulesCatalogComponent),
          },
          {
            path: 'editor/:id',
            title: 'Editor de Fluxo · Alçadas',
            loadComponent: () =>
              import('./features/limits/limits.component').then(
                (m) => m.LimitsComponent,
              ),
          },
          {
            path: 'novo',
            title: 'Novo Fluxo · Alçadas',
            loadComponent: () =>
              import('./features/limits/limits.component').then(
                (m) => m.LimitsComponent,
              ),
          },
        ],
      },
      {
        path: 'auditoria',
        title: 'Fluxos & Auditoria · Alçadas',
        data: { defaultModuleView: 'audit' },
        loadComponent: () =>
          import('./features/limits/pages/my-limits/my-limits.component').then(
            (m) => m.MyLimitsComponent,
          ),
      },
      {
        path: 'riscos',
        title: 'Motor de Riscos · Alçadas',
        loadComponent: () =>
          import('./features/risks/risks.component').then(
            (m) => m.RisksComponent,
          ),
      },
      {
        path: 'delegacoes',
        pathMatch: 'full',
        redirectTo: 'configuracoes/delegacoes',
      },
      {
        path: 'tutoriais',
        title: 'Tutoriais & Guia de Uso · Alçadas',
        loadComponent: () =>
          import('./features/tutorials/tutorials.component').then(
            (m) => m.TutorialsComponent,
          ),
      },
      {
        path: 'configuracoes',
        title: 'Configurações · Alçadas',
        loadChildren: () =>
          import('./features/settings/settings.routes').then(
            (m) => m.SETTINGS_ROUTES,
          ),
      },
    ],
  },
  {
    path: '**',
    title: 'Página não encontrada · Alçadas',
    loadComponent: () =>
      import('./shared/components/not-found/not-found.component').then(
        (m) => m.NotFoundComponent,
      ),
  },
];
