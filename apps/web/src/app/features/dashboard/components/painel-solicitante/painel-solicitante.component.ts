import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { RequestsService } from '../../../requests/services/requests.service';
import { montarPainel } from './painel-solicitante';

/**
 * Tela inicial de quem só solicita (#200): o que precisa dele, o que está em análise (com quem e
 * desde quando) e o que terminou há pouco. Não mostra orçamento nem auditoria.
 */
@Component({
  selector: 'app-painel-solicitante',
  standalone: true,
  imports: [CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './painel-solicitante.component.html',
  styleUrl: './painel-solicitante.component.scss',
})
export class PainelSolicitanteComponent {
  protected readonly requestsService = inject(RequestsService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly painel = computed(() => {
    const usuario =
      typeof this.authService.currentUser === 'function' ? this.authService.currentUser() : null;
    return montarPainel(this.requestsService.requests(), usuario?.id);
  });
  readonly vazio = computed(() => {
    const p = this.painel();
    return p.precisaDeVoce.length + p.emAnalise.length + p.concluidos.length === 0;
  });

  abrir(id: string): void {
    void this.router.navigate(['/solicitacoes'], { queryParams: { abrir: id } });
  }

  novaSolicitacao(): void {
    void this.router.navigate(['/solicitacoes'], { queryParams: { nova: 'true' } });
  }

  tentarNovamente(): void {
    this.requestsService.load();
  }
}
