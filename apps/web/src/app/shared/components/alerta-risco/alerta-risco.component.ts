import { Component, input } from '@angular/core';
import { AlertComponent } from '../alert/alert.component';

export interface RiscoEtapa {
  tipo: 'FRACIONAMENTO' | 'DUPLICIDADE' | 'ACIMA_DO_LIMITE' | 'OUTRO';
  severidade: 'warning' | 'danger';
  mensagem: string;
  detalhe?: string;
}

@Component({
  selector: 'app-alerta-risco',
  standalone: true,
  imports: [AlertComponent],
  template: `
    @if (risco(); as alerta) {
      <div data-testid="alerta-risco">
        <app-alert [severity]="alerta.severidade" [title]="etapaNome() ? 'Risco em ' + etapaNome() : 'Risco identificado'">
          <div>{{ alerta.mensagem }}</div>
          @if (alerta.detalhe) { <div>{{ alerta.detalhe }}</div> }
        </app-alert>
      </div>
    }
  `,
})
export class AlertaRiscoComponent {
  readonly risco = input<RiscoEtapa | null>();
  readonly etapaNome = input<string>();
}
