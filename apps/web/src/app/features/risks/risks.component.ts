import { CommonModule, CurrencyPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { RequestItem } from '../requests/requests.models';
import { RequestsService } from '../requests/services/requests.service';

export type RiskFilterType = 'TODOS' | 'FRACIONAMENTO' | 'DUPLICIDADE';

@Component({
  selector: 'app-risks',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, PageHeaderComponent],
  template: `
    <app-page-header
      breadcrumbRoot="Governança"
      breadcrumbCurrent="Motor de Riscos"
      searchPlaceholder="Buscar regras de risco ou alertas..."
      contextIcon="security"
      contextTitle="Motor de Riscos & Anti-Fraude"
      contextSubtitle="Detecção de fracionamento de despesas (30 dias) e duplicidade de lançamentos (7 dias)"
    ></app-page-header>

    <div class="page-content">
      <div class="status-banner">
        <span
          class="status-pill"
          [class.status-danger]="totalAlertas() > 0"
          [class.status-success]="totalAlertas() === 0"
        >
          <span class="status-dot"></span>
          <span>
            {{ totalAlertas() }} {{ totalAlertas() === 1 ? 'Alerta Crítico' : 'Alertas Críticos' }}
          </span>
        </span>
      </div>
      @if (loadState() === 'carregando') {
        <div class="state-card" role="status">
          <span class="material-symbols-rounded state-icon spin">progress_activity</span>
          <h3>Carregando alertas de risco...</h3>
          <p>Consultando solicitações e sinalizações de fracionamento (30d) e duplicidade (7d).</p>
        </div>
      } @else if (loadState() === 'erro') {
        <div class="state-card state-error" role="alert">
          <span class="material-symbols-rounded state-icon">error</span>
          <h3>Não foi possível carregar o Motor de Riscos</h3>
          <p>{{ loadError() || 'Falha ao consultar a API de solicitações.' }}</p>
          <button type="button" class="btn-retry" (click)="tentarNovamente()">
            Tentar novamente
          </button>
        </div>
      } @else {
        <div class="summary-bar">
          <div class="summary-cards">
            <div class="metric-card">
              <span class="metric-label">Total de Alertas</span>
              <strong class="metric-value">{{ totalAlertas() }}</strong>
            </div>
            <div class="metric-card metric-split">
              <span class="metric-label">Fracionamento (30 dias)</span>
              <strong class="metric-value">{{ totalFracionamento() }}</strong>
            </div>
            <div class="metric-card metric-dup">
              <span class="metric-label">Duplicidade (7 dias)</span>
              <strong class="metric-value">{{ totalDuplicidade() }}</strong>
            </div>
          </div>

          <div class="filter-pills" role="group" aria-label="Filtrar alertas de risco">
            <button
              type="button"
              class="filter-btn"
              [class.active]="filtro() === 'TODOS'"
              (click)="filtro.set('TODOS')"
            >
              Todos ({{ totalAlertas() }})
            </button>
            <button
              type="button"
              class="filter-btn"
              [class.active]="filtro() === 'FRACIONAMENTO'"
              (click)="filtro.set('FRACIONAMENTO')"
            >
              Fracionamento ({{ totalFracionamento() }})
            </button>
            <button
              type="button"
              class="filter-btn"
              [class.active]="filtro() === 'DUPLICIDADE'"
              (click)="filtro.set('DUPLICIDADE')"
            >
              Duplicidade ({{ totalDuplicidade() }})
            </button>
          </div>
        </div>

        @if (alertasFiltrados().length === 0) {
          <div class="state-card">
            <span class="material-symbols-rounded state-icon ok-icon">verified_user</span>
            <h3>Monitoramento Ativo de Conformidade</h3>
            <p>
              Nenhum alerta encontrado para o filtro selecionado. O motor monitora automaticamente
              fracionamento em janela móvel de 30 dias (RF05) e duplicidade em 7 dias (RF06).
            </p>
          </div>
        } @else {
          <div class="alerts-grid">
            @for (item of alertasFiltrados(); track item.id) {
              <article class="risk-card" [class.risk-critical]="item.splitSuspected">
                <div class="risk-card-header">
                  <div class="risk-badges">
                    <span class="code-badge">{{ item.codigo }}</span>
                    @if (item.splitSuspected) {
                      <span class="badge badge-split">Fracionamento (30d)</span>
                    }
                    @if (item.suspiciousDuplicate) {
                      <span class="badge badge-dup">Duplicidade (7d)</span>
                    }
                    @if (!item.splitSuspected && !item.suspiciousDuplicate && item.alertaRisco) {
                      <span class="badge badge-warn">Alerta de Alçada</span>
                    }
                  </div>
                  <strong class="risk-amount">
                    {{ item.valor | currency: 'BRL' : 'symbol' : '1.2-2' }}
                  </strong>
                </div>

                <h4 class="risk-title">{{ item.titulo }}</h4>

                @if (item.alertaRisco) {
                  <p class="risk-message">{{ item.alertaRisco }}</p>
                }

                <div class="risk-meta">
                  <span>Centro de custo: <strong>{{ item.centroCustoNome }}</strong></span>
                  <span>Status: <strong>{{ item.statusLabel }}</strong></span>
                  @if (item.splitSuspected && item.somaJanela30Dias) {
                    <span>
                      Acumulado 30d:
                      <strong>{{ item.somaJanela30Dias | currency: 'BRL' : 'symbol' : '1.2-2' }}</strong>
                    </span>
                  }
                </div>

                <div class="risk-actions">
                  <button
                    type="button"
                    class="btn-inspect-secondary"
                    data-testid="btn-risk-trilha"
                    (click)="abrirTrilha(item)"
                  >
                    Ver trilha SHA-256
                  </button>
                  <button
                    type="button"
                    class="btn-inspect"
                    data-testid="btn-risk-solicitacao"
                    (click)="abrirSolicitacoes(item)"
                  >
                    Inspecionar solicitação
                  </button>
                </div>
              </article>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100%; width: 100%; min-width: 0; overflow: hidden; }
    .status-banner { display: flex; align-items: center; justify-content: flex-end; }
    .status-pill {
      display: inline-flex; align-items: center; gap: 0.45rem;
      padding: 0.35rem 0.85rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600;
    }
    .status-success { background: #ecfdf5; color: #047857; }
    .status-danger { background: #fef2f2; color: #b91c1c; }
    .status-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }

    .page-content { flex: 1; padding: 1.5rem 2rem; overflow-y: auto; display: flex; flex-direction: column; gap: 1.25rem; }

    .summary-bar { display: flex; flex-direction: column; gap: 1rem; }
    .summary-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }
    .metric-card {
      background: #ffffff; border: 1px solid #eef2f6; border-radius: 12px; padding: 1rem 1.25rem;
      display: flex; flex-direction: column; gap: 0.25rem;
    }
    .metric-label { font-size: 0.78rem; color: #64748b; font-weight: 500; }
    .metric-value { font-size: 1.5rem; color: #0f172a; }
    .metric-split .metric-value { color: #b91c1c; }
    .metric-dup .metric-value { color: #b45309; }

    .filter-pills { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .filter-btn {
      background: #ffffff; border: 1px solid #e2e8f0; color: #475569; border-radius: 999px;
      padding: 0.4rem 0.9rem; font-size: 0.82rem; font-weight: 600; cursor: pointer;
    }
    .filter-btn.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }

    .alerts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 1rem; }
    .risk-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-left: 4px solid #f59e0b;
      border-radius: 12px; padding: 1.15rem 1.25rem; display: flex; flex-direction: column; gap: 0.65rem;
    }
    .risk-card.risk-critical { border-left-color: #dc2626; }
    .risk-card-header { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .risk-badges { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
    .code-badge { font-size: 0.75rem; font-weight: 700; color: #475569; background: #f1f5f9; padding: 0.2rem 0.5rem; border-radius: 6px; }
    .badge { font-size: 0.72rem; font-weight: 700; padding: 0.2rem 0.55rem; border-radius: 999px; }
    .badge-split { background: #fef2f2; color: #b91c1c; }
    .badge-dup { background: #fffbeb; color: #b45309; }
    .badge-warn { background: #eff6ff; color: #1d4ed8; }
    .risk-amount { font-size: 1rem; color: #0f172a; }
    .risk-title { margin: 0; font-size: 0.95rem; color: #0f172a; font-weight: 600; }
    .risk-message { margin: 0; font-size: 0.82rem; color: #475569; line-height: 1.45; }
    .risk-meta { display: flex; flex-wrap: wrap; gap: 0.75rem; font-size: 0.78rem; color: #64748b; }
    .risk-actions { display: flex; justify-content: flex-end; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.25rem; }
    .btn-inspect, .btn-retry {
      background: #4f46e5; color: #ffffff; border: none; border-radius: 8px;
      padding: 0.45rem 0.85rem; font-size: 0.8rem; font-weight: 600; cursor: pointer;
    }
    .btn-inspect-secondary {
      background: #ffffff; color: #475569; border: 1px solid #cbd5e1; border-radius: 8px;
      padding: 0.45rem 0.85rem; font-size: 0.8rem; font-weight: 600; cursor: pointer;
    }

    .state-card {
      background: #ffffff; border: 1px solid #eef2f6; border-radius: 16px; padding: 3rem 2rem;
      text-align: center; max-width: 600px; margin: 2rem auto; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.02);
    }
    .state-icon { font-size: 48px; color: #64748b; margin-bottom: 1rem; display: inline-block; }
    .ok-icon { color: #10b981; }
    .state-error .state-icon { color: #dc2626; }
    .spin { animation: spin 1s linear infinite; }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    h3 { margin: 0 0 0.5rem; color: #0f172a; font-size: 1.15rem; font-weight: 700; }
    p { margin: 0 0 1rem; color: #64748b; font-size: 0.85rem; }
  `],
})
export class RisksComponent implements OnInit {
  private readonly requestsService = inject(RequestsService);
  private readonly router = inject(Router);

  readonly loadState = this.requestsService.loadState;
  readonly loadError = this.requestsService.loadError;
  readonly filtro = signal<RiskFilterType>('TODOS');

  readonly solicitacoesComRisco = computed<RequestItem[]>(() =>
    this.requestsService
      .requests()
      .filter((r) => Boolean(r.splitSuspected || r.suspiciousDuplicate || r.alertaRisco)),
  );

  readonly totalAlertas = computed(() => this.solicitacoesComRisco().length);
  readonly totalFracionamento = computed(
    () => this.solicitacoesComRisco().filter((r) => Boolean(r.splitSuspected)).length,
  );
  readonly totalDuplicidade = computed(
    () => this.solicitacoesComRisco().filter((r) => Boolean(r.suspiciousDuplicate)).length,
  );

  readonly alertasFiltrados = computed<RequestItem[]>(() => {
    const tipo = this.filtro();
    const lista = this.solicitacoesComRisco();
    if (tipo === 'FRACIONAMENTO') {
      return lista.filter((r) => Boolean(r.splitSuspected));
    }
    if (tipo === 'DUPLICIDADE') {
      return lista.filter((r) => Boolean(r.suspiciousDuplicate));
    }
    return lista;
  });

  ngOnInit(): void {
    if (this.requestsService.requests().length === 0) {
      this.requestsService.load();
    }
  }

  tentarNovamente(): void {
    this.requestsService.load();
  }

  abrirSolicitacoes(item?: RequestItem): void {
    void this.router.navigate(['/solicitacoes'], {
      queryParams: item?.codigo ? { q: item.codigo } : undefined,
    });
  }

  abrirTrilha(item: RequestItem): void {
    void this.router.navigate(['/auditoria'], {
      queryParams: { solicitacaoId: item.id },
    });
  }
}
