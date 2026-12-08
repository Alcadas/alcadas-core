import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { TableCellDirective, TableColumn, TableComponent } from '../../shared/components/table/table.component';
import { RequestItem } from '../requests/requests.models';
import { RequestsService } from '../requests/services/requests.service';

export type RiskFilterType = 'TODOS' | 'FRACIONAMENTO' | 'DUPLICIDADE';

@Component({
  selector: 'app-risks',
  standalone: true,
  imports: [CommonModule, FormsModule, CurrencyPipe, FilterBarComponent, PageHeaderComponent, TableComponent, TableCellDirective, StatusBadgeComponent],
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
        <section class="crud-shell">
          <div class="crud-tabs-bar" role="tablist" aria-label="Filtrar alertas de risco">
            <button
              type="button"
              role="tab"
              class="crud-tab-btn"
              [class.is-active]="filtro() === 'TODOS'"
              (click)="filtro.set('TODOS')"
            >
              <span>Todos</span>
              <span class="pill-count">{{ totalAlertas() }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="crud-tab-btn"
              [class.is-active]="filtro() === 'FRACIONAMENTO'"
              (click)="filtro.set('FRACIONAMENTO')"
            >
              <span>Fracionamento (30 dias)</span>
              <span class="pill-count">{{ totalFracionamento() }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="crud-tab-btn"
              [class.is-active]="filtro() === 'DUPLICIDADE'"
              (click)="filtro.set('DUPLICIDADE')"
            >
              <span>Duplicidade (7 dias)</span>
              <span class="pill-count">{{ totalDuplicidade() }}</span>
            </button>
          </div>

          <app-filter-bar
            class="crud-toolbar-bar"
            (limpar)="limparFiltros()"
            [temFiltroAtivo]="!!busca() || filtro() !== 'TODOS'"
          >
            <div class="crud-search-box">
              <span class="material-symbols-rounded" aria-hidden="true">search</span>
              <input
                type="text"
                class="crud-search-input"
                aria-label="Buscar alertas de risco"
                placeholder="Buscar por código, título, solicitante ou risco..."
                [ngModel]="busca()"
                (ngModelChange)="busca.set($event)"
              />
            </div>
          </app-filter-bar>

          @if (alertasFiltrados().length === 0) {
            <div class="table-container-card state-card-standalone">
              <div class="state-card">
                <span class="material-symbols-rounded state-icon ok-icon">verified_user</span>
                <h3>Nenhum alerta encontrado</h3>
                <p>
                  Nenhum alerta encontrado para o filtro selecionado. O motor monitora automaticamente
                  fracionamento em janela móvel de 30 dias (RF05) e duplicidade em 7 dias (RF06).
                </p>
              </div>
            </div>
          } @else {
            <app-table
              [columns]="columns"
              [rows]="alertasFiltrados()"
              [trackBy]="trackRisk"
              emptyMessage="Nenhum alerta encontrado."
              (rowClick)="abrirSolicitacoes($event)"
            >
              <ng-template appTableCell="code" let-item>
                <span class="tag-pill">{{ item.codigo }}</span>
              </ng-template>
              <ng-template appTableCell="title" let-item>
                <div style="display: flex; flex-direction: column; align-items: center; gap: 0.2rem">
                  <strong style="color: #0f172a">{{ item.titulo }}</strong>
                  @if (item.alertaRisco) {
                    <small style="color: #64748b">{{ item.alertaRisco }}</small>
                  }
                </div>
              </ng-template>
              <ng-template appTableCell="risk" let-item>
                <div style="display: inline-flex; gap: 0.3rem; flex-wrap: wrap; justify-content: center">
                  @if (item.splitSuspected) {
                    <span class="badge badge-split">Fracionamento (30d)</span>
                  }
                  @if (item.suspiciousDuplicate) {
                    <span class="badge badge-dup">Duplicidade (7d)</span>
                  }
                  @if (!item.splitSuspected && !item.suspiciousDuplicate) {
                    <span class="badge badge-warn">Alerta de Alçada</span>
                  }
                </div>
              </ng-template>
              <ng-template appTableCell="costCenter" let-item>
                <span class="tag-pill">{{ item.centroCustoNome }}</span>
              </ng-template>
              <ng-template appTableCell="value" let-item>
                <span class="money-pill">
                  <span class="material-symbols-rounded" aria-hidden="true">attach_money</span>
                  <span>{{ item.valor | currency: 'BRL' : 'symbol' : '1.2-2' }}</span>
                </span>
              </ng-template>
              <ng-template appTableCell="status" let-item>
                <app-status-badge [status]="item.status" />
              </ng-template>
              <ng-template appTableCell="actions" let-item>
                <div style="display: inline-flex; gap: 0.35rem; justify-content: center">
                  <button
                    type="button"
                    class="btn-header-outline"
                    data-testid="btn-risk-trilha"
                    (click)="$event.stopPropagation(); abrirTrilha(item)"
                  >
                    Trilha
                  </button>
                  <button
                    type="button"
                    class="btn-header-primary"
                    data-testid="btn-risk-solicitacao"
                    (click)="$event.stopPropagation(); abrirSolicitacoes(item)"
                  >
                    Inspecionar
                  </button>
                </div>
              </ng-template>
            </app-table>
          }
        </section>
      }
    </div>
  `,
  styleUrl: './risks.component.scss',
})
export class RisksComponent implements OnInit {
  private readonly requestsService = inject(RequestsService);
  private readonly router = inject(Router);

  readonly trackRisk = (item: RequestItem) => item.id;
  readonly columns: TableColumn<RequestItem>[] = [
    { key: 'code', header: 'Código', align: 'center' },
    { key: 'title', header: 'Solicitação e Alerta', align: 'center' },
    { key: 'risk', header: 'Possível Risco', align: 'center' },
    { key: 'costCenter', header: 'Centro de Custo', align: 'center' },
    { key: 'value', header: 'Valor', align: 'center' },
    { key: 'status', header: 'Status', align: 'center' },
    { key: 'actions', header: 'Ações', align: 'center' },
  ];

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

  limparFiltros(): void {
    this.busca.set('');
    this.filtro.set('TODOS');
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
