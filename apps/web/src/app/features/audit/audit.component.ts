import { Component, computed, effect, inject, input, signal } from '@angular/core';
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
              style="margin-top: 0.45rem; width: 100%; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.35rem 0.55rem; font-size: 0.78rem; background: #fff; color: #334155;"
            >
              <option value="TODOS">Todos os fluxos</option>
              @for (fl of availableFluxos(); track fl.id) {
                <option [value]="fl.id">{{ fl.nome }}</option>
              }
            </select>
          }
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
                        style="background: none; border: none; padding: 0; color: #4f46e5; font-weight: 600; cursor: pointer; text-decoration: underline;"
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
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        width: 100%;
        min-width: 0;
        overflow: hidden;
        background: #f8fafc;
      }
      .audit-page {
        flex: 1;
        display: grid;
        grid-template-columns: 320px 1fr;
        min-height: 0;
        overflow: hidden;
      }
      @media (max-width: 860px) {
        .audit-page {
          grid-template-columns: 1fr;
          overflow-y: auto;
        }
      }
      .audit-page.is-embedded {
        flex: 1;
        min-height: 620px;
      }

      .audit-list-pane {
        border-right: 1px solid #e2e8f0;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      .pane-header {
        padding: 0.85rem;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
      }
      .search-box {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 0 0.65rem;
        height: 36px;
        input {
          border: none;
          outline: none;
          width: 100%;
          font-size: 0.84rem;
        }
      }
      .pane-count {
        font-size: 0.74rem;
        color: #64748b;
        font-weight: 600;
      }
      .req-list {
        overflow-y: auto;
        padding: 0.5rem;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .req-item {
        text-align: left;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        border-radius: 10px;
        padding: 0.65rem 0.75rem;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        &.selected {
          border-color: #644ef3;
          background: #eef2ff;
        }
      }
      .req-item-top {
        display: flex;
        justify-content: space-between;
        font-size: 0.78rem;
      }
      .req-status {
        color: #4f46e5;
        font-weight: 600;
      }
      .req-title {
        font-size: 0.84rem;
        color: #0f172a;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .req-meta {
        font-size: 0.75rem;
        color: #64748b;
      }
      .audit-detail-pane {
        padding: 1.25rem 1.5rem;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }
      .detail-header {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 1rem 1.25rem;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1rem;
        flex-wrap: wrap;
        h2 {
          margin: 0.2rem 0;
          font-size: 1.08rem;
          color: #0f172a;
        }
        p {
          margin: 0;
          font-size: 0.82rem;
          color: #64748b;
        }
      }
      .detail-code {
        font-size: 0.75rem;
        font-weight: 700;
        color: #4f46e5;
      }
      .detail-actions {
        display: flex;
        gap: 0.5rem;
        flex-wrap: wrap;
      }
      .btn-primary,
      .btn-outline {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        height: 36px;
        padding: 0 0.85rem;
        border-radius: 8px;
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        border: 1px solid transparent;
      }
      .btn-primary {
        background: #644ef3;
        color: #ffffff;
      }
      .btn-outline {
        background: #ffffff;
        border-color: #cbd5e1;
        color: #1e293b;
      }
      .verification-banner {
        display: flex;
        align-items: center;
        gap: 0.55rem;
        padding: 0.75rem 1rem;
        border-radius: 10px;
        font-size: 0.84rem;
        &.is-ok {
          background: #ecfdf5;
          border: 1px solid #a7f3d0;
          color: #065f46;
        }
        &.is-bad {
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #991b1b;
        }
      }
      .trail-timeline {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
      }
      .trail-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 0.8rem 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
      }
      .trail-card-top {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        flex-wrap: wrap;
        font-size: 0.84rem;
      }
      .seq-badge {
        background: #eef2ff;
        color: #4f46e5;
        font-weight: 700;
        padding: 0.1rem 0.45rem;
        border-radius: 999px;
        font-size: 0.75rem;
      }
      .role-badge {
        background: #f1f5f9;
        color: #334155;
        padding: 0.1rem 0.5rem;
        border-radius: 999px;
        font-size: 0.74rem;
      }
      .trail-date {
        margin-left: auto;
        font-size: 0.75rem;
        color: #64748b;
      }
      .trail-hashes {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.74rem;
        color: #475569;
        code {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          word-break: break-all;
        }
      }
      .pane-state,
      .empty-detail {
        padding: 2rem 1.25rem;
        text-align: center;
        color: #64748b;
        font-size: 0.85rem;
      }
      .pane-state.error {
        color: #b91c1c;
      }
      .empty-icon {
        font-size: 44px;
        color: #10b981;
      }
    `,
  ],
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
