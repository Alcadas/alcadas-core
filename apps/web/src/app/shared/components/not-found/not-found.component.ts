import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="not-found-page" data-testid="not-found-page">
      <div class="not-found-card">
        <span class="material-symbols-rounded icon" aria-hidden="true">explore_off</span>
        <span class="code">Erro 404</span>
        <h1>Página não encontrada</h1>
        <p>O endereço que você tentou acessar não existe ou foi movido.</p>
        <a
          class="btn-back"
          [routerLink]="authService.isAuthenticated() ? '/dashboard' : '/'"
        >
          <span class="material-symbols-rounded" aria-hidden="true">arrow_back</span>
          <span>{{ authService.isAuthenticated() ? 'Voltar ao Dashboard' : 'Ir para o Início' }}</span>
        </a>
      </div>
    </section>
  `,
  styleUrl: './not-found.component.scss',
})
export class NotFoundComponent {
  protected readonly authService = inject(AuthService);
}
