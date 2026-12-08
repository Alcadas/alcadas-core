import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EloAuditoriaDto } from '@alcadas-core/models';
import { rotuloDoPapel } from '../../core/auth/roles';
import { mensagemDeErroDaApi } from '../../core/http/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { AuditTrailGraphComponent } from '../../shared/components/audit-trail-graph/audit-trail-graph.component';
import {
  ActionsPipelineStage,
  WorkflowActionsPipelineComponent,
  montarEtapasPipelineActions,
} from '../../shared/components/workflow-actions-pipeline/workflow-actions-pipeline.component';
import { LimitsService } from '../limits/services/limits.service';
import { WorkflowNode } from '../limits/limits.models';
import { RequestItem } from '../requests/requests.models';
import { RequestsService } from '../requests/services/requests.service';

export interface VerificacaoUiResultado {
  status: 'INTEGRA' | 'INCONSISTENTE';
  totalElos: number;
  tempoProcessamentoMs: number;
  eloInconsistente: number | null;
  mensagem: string;
}

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [
    FilterBarComponent,
    CommonModule,
    FormsModule,
    PageHeaderComponent,
    AuditTrailGraphComponent,
    WorkflowActionsPipelineComponent,
  ],
  template: `
    @if (!embedded()) {
      <app-page-header
        breadcrumbRoot="Início"
        breadcrumbRootRoute="/dashboard"
        breadcrumbCurrent="Auditoria"
        searchPlaceholder="Buscar solicitação por código ou descrição..."
        [searchQuery]="searchQuery()"
        (searchQueryChange)="searchQuery.set($event)"
        [showTier2]="false"
      />
    }

    <div class="audit-page" [class.is-embedded]="embedded()">
      <!-- Coluna Esquerda: Lista de Solicitações -->
      <aside class="audit-list-pane" aria-label="Solicitações auditáveis">
        <div class="pane-header">
          <app-filter-bar
            [temFiltroAtivo]="!!searchQuery() || selectedFluxoFilter() !== 'TODOS'"
            (limpar)="searchQuery.set(''); selectedFluxoFilter.set('TODOS')"
          >
          <div class="search-box">
            <span class="material-symbols-rounded">search</span>
            <input
              type="text"
              placeholder="Filtrar por código ou título..."
              [ngModel]="searchQuery()"
              (ngModelChange)="searchQuery.set($event)"
            />
          </div>
          @if (availableFluxos().length > 0) {
            <select
              aria-label="Filtrar por fluxo"
              [ngModel]="selectedFluxoFilter()"
              (ngModelChange)="selectedFluxoFilter.set($event)"
              class="audit-flow-select"
            >
              <option value="TODOS">Todos os fluxos</option>
              @for (fl of availableFluxos(); track fl.id) {
                <option [value]="fl.id">{{ fl.nome }}</option>
              }
            </select>
          }
          </app-filter-bar>
          <span class="pane-count">{{ filteredRequests().length }} registro(s)</span>
        </div>

        @if (requestsService.loadState() === 'carregando') {
          <div class="pane-state" data-testid="audit-loading">Carregando solicitações…</div>
        } @else if (requestsService.loadState() === 'erro') {
          <div class="pane-state error" data-testid="audit-error">
            <p>Não foi possível carregar as solicitações.</p>
            <button type="button" class="btn-outline" (click)="retryLoad()">Tentar novamente</button>
          </div>
        } @else if (filteredRequests().length === 0) {
          <div class="pane-state" data-testid="audit-empty">
            Nenhuma solicitação encontrada para auditar.
          </div>
        } @else {
          <div class="req-list">
            @for (req of filteredRequests(); track req.id) {
              <button
                type="button"
                class="req-item"
                data-testid="audit-req-item"
                [class.selected]="selectedId() === req.id"
                (click)="selectRequest(req)"
              >
                <div class="req-item-top">
                  <strong>{{ req.codigo }}</strong>
                  <span class="req-status">{{ req.statusLabel }}</span>
                </div>
                <span class="req-title">{{ req.titulo }}</span>
                <span class="req-meta">{{ req.valor | currency: 'BRL' }} · {{ req.categoriaLabel }}</span>
              </button>
            }
          </div>
        }
      </aside>

      <!-- Coluna Direita: Elos, Verificação e Exportação -->
      <main class="audit-detail-pane">
        @if (!selectedRequest(); as _) {
          <div class="empty-detail">
            <span class="material-symbols-rounded empty-icon">verified_user</span>
            <h3>Selecione uma solicitação</h3>
            <p>Escolha um pedido à esquerda para inspecionar a trilha imutável, verificar integridade e exportar em JSON ou CSV.</p>
          </div>
        } @else {
          @if (selectedRequest(); as req) {
            <header class="detail-header">
              <div>
                <span class="detail-code">{{ req.codigo }} · {{ req.statusLabel }}</span>
                <h2>{{ req.titulo }}</h2>
                <p>
                  {{ req.solicitante.nome }} · {{ req.categoriaLabel }} · {{ req.valor | currency: 'BRL' }}
                  @if (req.fluxoNome) {
                    · <button
                        type="button"
                        (click)="openFlowInEditor(req.fluxoId)"
                        class="audit-flow-link"
                      >
                        {{ req.fluxoNome }}
                      </button>
                  }
                </p>
              </div>

              <div class="detail-actions">
                <button
                  type="button"
                  class="btn-primary"
                  data-testid="btn-verify-trail"
                  [disabled]="verifying()"
                  (click)="verifyCurrentTrail()"
                >
                  <span class="material-symbols-rounded">verified_user</span>
                  <span>{{ verifying() ? 'Verificando…' : 'Verificar integridade' }}</span>
                </button>
                <button
                  type="button"
                  class="btn-outline"
                  data-testid="btn-export-json"
                  (click)="exportCurrentTrail('json')"
                >
                  <span class="material-symbols-rounded">data_object</span>
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  class="btn-outline"
                  data-testid="btn-export-csv"
                  (click)="exportCurrentTrail('csv')"
                >
                  <span class="material-symbols-rounded">table_view</span>
                  <span>CSV</span>
                </button>
              </div>
            </header>

            @if (verification(); as v) {
              <div
                class="verification-banner"
                data-testid="verification-result"
                [class.is-ok]="v.status === 'INTEGRA'"
                [class.is-bad]="v.status === 'INCONSISTENTE'"
                role="status"
              >
                <span class="material-symbols-rounded">
                  {{ v.status === 'INTEGRA' ? 'check_circle' : 'gpp_bad' }}
                </span>
                <div>
                  <strong>
                    {{ v.status === 'INTEGRA' ? 'Trilha íntegra' : 'Inconsistência detectada' }}
                  </strong>
                  <span>
                    · {{ v.totalElos }} elo(s) validados em {{ v.tempoProcessamentoMs }} ms — {{ v.mensagem }}
                  </span>
                </div>
              </div>
            }

            @if (trailError(); as err) {
              <div class="pane-state error" role="alert">
                <p>{{ err }}</p>
                <button type="button" class="btn-outline" (click)="loadTrailFor(req.id)">
                  Tentar novamente
                </button>
              </div>
            } @else if (loadingTrail()) {
              <div class="pane-state">Carregando elos da trilha…</div>
            } @else if (trailBlocks().length === 0) {
              <div class="pane-state">Nenhum elo registrado para esta solicitação.</div>
            } @else {
              <app-workflow-actions-pipeline
                [nodes]="selectedRequestFlowNodes()"
                [request]="req"
                [elos]="trailBlocks()"
                [flowTitle]="req.fluxoNome || 'Esteira de Aprovação'"
                [showHeader]="false"
                [selectedStageId]="selectedStageId()"
                (stageSelect)="onPipelineStageSelect($event)"
              />

              <app-audit-trail-graph
                [elos]="trailBlocks()"
                [highlightedSeqs]="highlightedAuditSeqs()"
                [stageLabelBySeq]="stageLabelBySeq()"
                (seqSelect)="onTrailSeqSelect($event)"
                title="Histórico Criptográfico (SHA-256)"
                mode="full"
                [showHeader]="true"
              />
            }
          }
        }
      </main>
    </div>
  `,
  styleUrl: './audit.component.scss',
})
export class AuditComponent {
  readonly embedded = input<boolean>(false);

  protected readonly requestsService = inject(RequestsService);
  private readonly limitsService = inject(LimitsService, { optional: true });
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly searchQuery = signal('');
  readonly selectedFluxoFilter = signal<string>('TODOS');
  readonly selectedId = signal<string | null>(null);
  readonly selectedStageId = signal<string | null>(null);
  readonly trailBlocks = signal<EloAuditoriaDto[]>([]);
  readonly loadingTrail = signal(false);
  readonly trailError = signal<string | null>(null);
  readonly verifying = signal(false);
  readonly verification = signal<VerificacaoUiResultado | null>(null);
  readonly rotuloPapel = rotuloDoPapel;

  readonly availableFluxos = computed(() => {
    const mapa = new Map<string, string>();
    for (const r of this.requestsService.requests()) {
      if (r.fluxoId) {
        mapa.set(r.fluxoId, r.fluxoNome || r.fluxoId);
      }
    }
    return Array.from(mapa.entries()).map(([id, nome]) => ({ id, nome }));
  });

  readonly filteredRequests = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const fluxoId = this.selectedFluxoFilter();
    let list = this.requestsService.requests();
    if (fluxoId !== 'TODOS') {
      list = list.filter((r) => r.fluxoId === fluxoId);
    }
    if (!q) return list;
    return list.filter(
      (r) =>
        r.codigo.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.titulo.toLowerCase().includes(q) ||
        r.categoriaLabel.toLowerCase().includes(q),
    );
  });

  readonly selectedRequest = computed<RequestItem | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.requestsService.requests().find((r) => r.id === id) ?? null;
  });

  readonly selectedRequestFlowNodes = computed<WorkflowNode[]>(() => {
    const req = this.selectedRequest();
    if (!req?.fluxoId) return [];
    return this.limitsService?.getRuleById(req.fluxoId)?.nodes ?? [];
  });

  readonly pipelineStages = computed<ActionsPipelineStage[]>(() =>
    montarEtapasPipelineActions(
      this.selectedRequestFlowNodes(),
      this.selectedRequest(),
      this.trailBlocks(),
    ),
  );

  readonly highlightedAuditSeqs = computed<number[]>(() => {
    const sid = this.selectedStageId();
    if (!sid) return [];
    return this.pipelineStages().find((s) => s.id === sid)?.relatedSeqs ?? [];
  });

  readonly stageLabelBySeq = computed<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const stage of this.pipelineStages()) {
      for (const seq of stage.relatedSeqs) {
        if (!map[seq]) {
          map[seq] = stage.title.replace(/^Aprovação\s+\d+\s+·\s+/, 'Aprovação · ');
        }
      }
    }
    return map;
  });

  constructor() {
    this.requestsService.ensureLoaded();
    const queryId = this.route.snapshot.queryParamMap.get('solicitacaoId') ??
      this.route.snapshot.queryParamMap.get('solicitacao');
    if (queryId) {
      this.selectedId.set(queryId);
      this.loadTrailFor(queryId);
    }

    effect(() => {
      const list = this.filteredRequests();
      if (!this.selectedId() && list.length > 0) {
        this.selectRequest(list[0]);
      }
    });
  }

  retryLoad(): void {
    this.requestsService.load();
  }

  selectRequest(req: RequestItem): void {
    this.selectedId.set(req.id);
    this.selectedStageId.set(null);
    this.verification.set(null);
    this.loadTrailFor(req.id);
  }

  onPipelineStageSelect(stage: ActionsPipelineStage | null): void {
    this.selectedStageId.set(stage?.id ?? null);
  }

  onTrailSeqSelect(seq: number): void {
    const stage = this.pipelineStages().find((s) => s.relatedSeqs.includes(seq));
    if (stage) {
      this.selectedStageId.set(stage.id);
    }
  }

  openFlowInEditor(fluxoId?: string | null): void {
    if (!fluxoId) return;
    this.router.navigate(['/alcadas/editor', fluxoId]);
  }

  loadTrailFor(id: string): void {
    this.loadingTrail.set(true);
    this.trailError.set(null);
    this.requestsService.loadRawTrail(id).subscribe({
      next: (elos) => {
        this.trailBlocks.set([...elos].sort((a, b) => a.sequencia - b.sequencia));
        this.loadingTrail.set(false);
      },
      error: (err) => {
        this.trailBlocks.set([]);
        this.trailError.set(mensagemDeErroDaApi(err));
        this.loadingTrail.set(false);
      },
    });
  }

  verifyCurrentTrail(): void {
    const id = this.selectedId();
    if (!id) return;
    this.verifying.set(true);
    this.requestsService.verifyTrail(id).subscribe({
      next: (res) => {
        this.verification.set(res);
        this.verifying.set(false);
      },
      error: (err) => {
        this.trailError.set(mensagemDeErroDaApi(err));
        this.verifying.set(false);
      },
    });
  }

  exportCurrentTrail(formato: 'json' | 'csv'): void {
    const id = this.selectedId();
    if (!id) return;
    this.requestsService.exportTrail(id, formato).subscribe({
      next: (conteudo) => {
        const mime = formato === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
        const blob = new Blob([conteudo], { type: mime });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `trilha-${id}.${formato}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => {
        this.trailError.set(mensagemDeErroDaApi(err));
      },
    });
  }
}
