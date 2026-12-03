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
  styles: [
    `
      .not-found-page {
        min-height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 2rem;
        background: #f8fafc;
      }
      .not-found-card {
        max-width: 420px;
        width: 100%;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 2.25rem 2rem;
        text-align: center;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
      }
      .icon {
        font-size: 44px;
        color: #644ef3;
        margin-bottom: 0.5rem;
      }
      .code {
        display: block;
        font-size: 0.75rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #64748b;
      }
      h1 {
        margin: 0.35rem 0 0.5rem;
        font-size: 1.35rem;
        color: #0f172a;
      }
      p {
        margin: 0 0 1.4rem;
        font-size: 0.88rem;
        color: #64748b;
        line-height: 1.5;
      }
      .btn-back {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        padding: 0.6rem 1.1rem;
        border-radius: 10px;
        background: #644ef3;
        color: #ffffff;
        font-size: 0.86rem;
        font-weight: 600;
        text-decoration: none;
      }
      .btn-back .material-symbols-rounded {
        font-size: 18px;
      }
    `,
  ],
})
export class NotFoundComponent {
  protected readonly authService = inject(AuthService);
}
