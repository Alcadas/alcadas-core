import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { RequestStatus, WorkflowDestination } from '../../../features/requests/requests.models';
import { rotuloDoPapel } from '../../../core/auth/roles';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';
import type { DrawerBadgeVariant } from '../status-badge/status-badge.component';
import { montarProgresso, tempoParado } from './progresso-aprovacao';
import type { EstadoDaEtapa } from './progresso-aprovacao';

/**
 * Progresso das aprovações de um pedido (#198), igual nas telas do solicitante e do aprovador:
 * a Submissão como ponto de partida, as aprovações numeradas, a etapa atual em destaque e há
 * quanto tempo o pedido está parado nela. Na horizontal; em telas estreitas, na vertical.
 */
@Component({
  selector: 'app-progresso-aprovacao',
  standalone: true,
  imports: [StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progresso-aprovacao.component.html',
  styleUrl: './progresso-aprovacao.component.scss',
})
export class ProgressoAprovacaoComponent {
  protected readonly rotuloDoPapel = rotuloDoPapel;
  protected readonly variantes: Record<EstadoDaEtapa, DrawerBadgeVariant> = {
    concluida: 'success',
    atual: 'primary',
    ajuste: 'warning',
    rejeitada: 'danger',
    pendente: 'neutral',
  };

  readonly fluxo = input.required<WorkflowDestination>();
  readonly fluxoId = input<string | null | undefined>(null);
  readonly fluxoNome = input<string | null | undefined>(null);
  readonly status = input.required<RequestStatus>();
  /** Desde quando o pedido está na situação atual (ISO 8601), em geral o `updatedAt`. */
  readonly desde = input<string | null | undefined>(null);

  readonly nomeDoFluxoAtrelado = computed(
    () => this.fluxoNome() || this.fluxo().nome || 'Fluxo padrão',
  );
  readonly progresso = computed(() => montarProgresso(this.fluxo(), this.status()));
  readonly parado = computed(() => (this.progresso().encerrado ? null : tempoParado(this.desde())));
  readonly registros = computed(() =>
    this.progresso().etapas.filter((e) => e.comentario || e.assinatura || e.responsavelNome),
  );
}
