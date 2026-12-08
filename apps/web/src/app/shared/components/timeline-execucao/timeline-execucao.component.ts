import { Component, computed, input, output, signal } from '@angular/core';
import { formatarDataHora } from '../../formatar-data-hora';
import { AlertaRiscoComponent, RiscoEtapa } from '../alerta-risco/alerta-risco.component';

export type EstadoEtapa = 'pendente' | 'em_execucao' | 'sucesso' | 'falha' | 'ajuste';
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
                  @if (etapa.logs.length) {
                    <strong>{{ etapa.logs.length }} {{ etapa.logs.length === 1 ? 'registro' : 'registros' }} nesta etapa</strong>
                  }
                  @for (log of etapa.logs; track $index) {
                    <div>
                      @if (formatarDataHora(log.timestampUtc); as dataHora) {
                        <time [attr.datetime]="log.timestampUtc">{{ dataHora }}</time>
                      } @else if (log.timestampUtc) {
                        <span>{{ log.timestampUtc }}</span>
                      }
                      {{ log.autor }} {{ log.mensagem }}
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
  styleUrl: './timeline-execucao.component.scss',
})
export class TimelineExecucaoComponent {
  readonly etapas = input<EtapaExecucao[]>([]);
  readonly expandirFalhas = input(true);
  readonly compacto = input(false);
  readonly etapaToggle = output<{ id: string; expandida: boolean }>();

  protected readonly ordenadas = computed(() => [...this.etapas()].sort((a, b) => a.ordem - b.ordem));
  protected readonly formatarDataHora = formatarDataHora;
  private readonly expansoes = signal<Record<string, boolean>>({});
  protected readonly estados = {
    pendente: { icone: 'radio_button_unchecked', rotulo: 'Pendente' },
    em_execucao: { icone: 'progress_activity', rotulo: 'Em execução' },
    sucesso: { icone: 'check_circle', rotulo: 'Concluída' },
    falha: { icone: 'cancel', rotulo: 'Falhou' },
    ajuste: { icone: 'edit_note', rotulo: 'Aguardando ajuste' },
  };

  protected expandida(etapa: EtapaExecucao): boolean {
    return this.expansoes()[etapa.id]
      ?? (etapa.estado === 'ajuste' || (etapa.estado === 'falha' && this.expandirFalhas()));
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
