import { Component, computed, input, output, signal } from '@angular/core';
import { AlertaRiscoComponent, RiscoEtapa } from '../alerta-risco/alerta-risco.component';

export type EstadoEtapa = 'pendente' | 'em_execucao' | 'sucesso' | 'falha';
export interface LogEtapa {
  timestampUtc: string;
  mensagem: string;
  autor?: string;
  hash?: string;
}
export interface EtapaExecucao {
  id: string;
  ordem: number;
  nome: string;
  responsavel?: string;
  estado: EstadoEtapa;
  inicio?: string;
  fim?: string;
  logs: LogEtapa[];
  risco?: RiscoEtapa;
}

@Component({
  selector: 'app-timeline-execucao',
  standalone: true,
  imports: [AlertaRiscoComponent],
  template: `
    <div data-testid="timeline" [class.compacto]="compacto()">
      @if (!ordenadas().length) {
        <p data-testid="timeline-empty">Este fluxo não possui etapas.</p>
      } @else {
        <ol>
          @for (etapa of ordenadas(); track etapa.id) {
            <li data-testid="timeline-step" [attr.data-estado]="etapa.estado">
              <button type="button" class="step" [attr.aria-expanded]="expandida(etapa)" (click)="toggle(etapa)">
                <span class="material-symbols-rounded step-icon" aria-hidden="true">{{ estados[etapa.estado].icone }}</span>
                <strong>{{ etapa.nome }}</strong>
                <span class="estado">{{ estados[etapa.estado].rotulo }}</span>
                @if (etapa.responsavel) { <span>{{ etapa.responsavel }}</span> }
                @if (duracao(etapa); as tempo) { <span>{{ tempo }}</span> }
              </button>
              @if (etapa.risco) { <app-alerta-risco [risco]="etapa.risco" [etapaNome]="etapa.nome" /> }
              @if (expandida(etapa)) {
                <div class="logs" data-testid="timeline-step-logs">
                  @for (log of etapa.logs; track $index) {
                    <div>{{ log.timestampUtc }} {{ log.autor }} {{ log.mensagem }}
                      @if (log.hash) { <div>SHA-256 {{ log.hash }}</div> }
                    </div>
                  } @empty { Sem registros nesta etapa. }
                </div>
              }
            </li>
          }
        </ol>
      }
    </div>
  `,
  styles: [`
    ol { list-style: none; margin: 0; padding: 0; }
    li { padding: 0 0 var(--space-3) var(--space-3); border-inline-start: var(--border-width) solid var(--color-border); }
    li:last-child { border-color: transparent; padding-bottom: 0; }
    .step { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); width: 100%;
      text-align: start; padding: var(--space-3); border: var(--border-width) solid var(--color-border);
      border-radius: var(--radius-md); color: var(--color-text); background: var(--color-surface); cursor: pointer; }
    .compacto .step { padding: var(--space-2); }
    [data-estado='sucesso'] { --step-color: var(--color-success-text); }
    [data-estado='falha'] { --step-color: var(--color-danger-text); }
    [data-estado='em_execucao'] { --step-color: var(--color-info-text); }
    [data-estado='em_execucao'] .step-icon { animation: spin var(--motion-duration-base) var(--motion-easing) 3; }
    @keyframes spin { to { transform: rotate(360deg); } }
    [data-estado] :is(.estado, .step-icon) { color: var(--step-color, var(--color-text-muted)); }
    .logs { padding: var(--space-3); background: var(--color-surface-muted); font-family: var(--font-mono); overflow-wrap: anywhere; }
  `],
})
export class TimelineExecucaoComponent {
  readonly etapas = input<EtapaExecucao[]>([]);
  readonly expandirFalhas = input(true);
  readonly compacto = input(false);
  readonly etapaToggle = output<{ id: string; expandida: boolean }>();

  protected readonly ordenadas = computed(() => [...this.etapas()].sort((a, b) => a.ordem - b.ordem));
  private readonly expansoes = signal<Record<string, boolean>>({});
  protected readonly estados = {
    pendente: { icone: 'radio_button_unchecked', rotulo: 'Pendente' },
    em_execucao: { icone: 'progress_activity', rotulo: 'Em execução' },
    sucesso: { icone: 'check_circle', rotulo: 'Concluída' },
    falha: { icone: 'cancel', rotulo: 'Falhou' },
  };

  protected expandida(etapa: EtapaExecucao): boolean {
    return this.expansoes()[etapa.id] ?? (etapa.estado === 'falha' && this.expandirFalhas());
  }

  protected toggle(etapa: EtapaExecucao): void {
    const expandida = !this.expandida(etapa);
    this.expansoes.update((valores) => ({ ...valores, [etapa.id]: expandida }));
    this.etapaToggle.emit({ id: etapa.id, expandida });
  }

  protected duracao(etapa: EtapaExecucao): string | null {
    if (!etapa.inicio || !etapa.fim) return null;
    const segundos = Math.floor((Date.parse(etapa.fim) - Date.parse(etapa.inicio)) / 1000);
    return Number.isFinite(segundos) && segundos >= 0 ? `${Math.floor(segundos / 60)} min ${segundos % 60} s` : null;
  }
}
