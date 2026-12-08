import { CommonModule, CurrencyPipe } from '@angular/common';
import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { RequestItem } from '../requests/requests.models';
import { RequestsService } from '../requests/services/requests.service';

export type RiskFilterType = 'TODOS' | 'FRACIONAMENTO' | 'DUPLICIDADE';

@Component({
  selector: 'app-risks',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, PageHeaderComponent, FilterBarComponent],
  template: `
    <app-page-header
      breadcrumbRoot="Governança"
      breadcrumbCurrent="Motor de Riscos"
      searchPlaceholder="Buscar alertas de risco..."
      [searchQuery]="busca()"
      (searchQueryChange)="busca.set($event)"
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

          <app-filter-bar
            rotulo="Filtrar alertas de risco"
            [temFiltroAtivo]="filtro() !== 'TODOS' || !!busca()"
            (limpar)="filtro.set('TODOS'); busca.set('')"
          >
          <div class="filter-pills">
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
          </app-filter-bar>
        </div>

        @if (alertasFiltrados().length === 0) {
          <div class="state-card">
            <span class="material-symbols-rounded state-icon ok-icon">verified_user</span>
            <h3>Nenhum alerta encontrado</h3>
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
                    Ver trilha de auditoria protegida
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
  styleUrl: './risks.component.scss',
})
export class RisksComponent implements OnInit {
  private readonly requestsService = inject(RequestsService);
  private readonly router = inject(Router);

  readonly loadState = this.requestsService.loadState;
  readonly loadError = this.requestsService.loadError;
  readonly filtro = signal<RiskFilterType>('TODOS');
  readonly busca = signal('');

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
    const termo = this.busca().trim().toLocaleLowerCase('pt-BR');
    const lista = this.solicitacoesComRisco().filter((item) =>
      [item.codigo, item.titulo].some((valor) => valor.toLocaleLowerCase('pt-BR').includes(termo)),
    );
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
