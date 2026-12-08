import { Component, computed, inject } from '@angular/core';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth/auth.service';
import { SidebarComponent } from './shared/components/sidebar/sidebar.component';
import { NotificacoesComponent } from './shared/components/notificacao/notificacao.component';
import { WelcomeModalComponent } from './shared/components/tour/welcome-modal.component';
import { TourOverlayComponent } from './shared/components/tour/tour-overlay.component';
import { CommandPaletteComponent } from './shared/components/command-palette/command-palette.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterModule,
    SidebarComponent,
    NotificacoesComponent,
    WelcomeModalComponent,
    TourOverlayComponent,
    CommandPaletteComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  private readonly rotasPublicas = [
    '/inicio',
    '/login',
    '/register',
    '/recuperar-senha',
    '/verificarCodigo',
    '/novaSenha',
  ];

  readonly isPublicRoute = computed(() => {
    const url = this.currentUrl().split('?')[0];
    return url === '' || url === '/' || this.rotasPublicas.some((r) => url.startsWith(r));
  });
}
