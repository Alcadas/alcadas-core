import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ApprovalTier,
  CostCenter,
  EloAuditoriaDto,
  SolicitacaoResponseDto,
} from '@alcadas-core/models';
import { Observable, Subject, Subscription, catchError, finalize, forkJoin, map, of, tap, throwError, timer } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG } from '../../../core/config/app-config';
import { LIMIAR_DE_DEMORA_MS, aguardarApiAcordar } from '../../../core/http/api-acordando';
import { mensagemDeErroDaApi } from '../../../core/http/api-error';
import { SettingsService } from '../../settings/services/settings.service';
import { avaliarSolicitacaoNoFluxo } from '../../limits/services/limits-workflow.utils';
import { LimitsService } from '../../limits/services/limits.service';
import { PreviaDeAprovacao, montarPreviaDeAprovacao } from '../previa-aprovacao';
import {
  CATEGORY_OPTIONS,
  ContextoDoMapeamento,
  etapasDaTrilha,
  fluxoDaAlcada,
  inferirPrioridade,
  paraRequestItem,
} from '../requests.mapper';
import {
  ApprovalStep,
  CostCenterOption,
  CreateRequestDto,
  CreateRequestFormPayload,
  DecisionAction,
  LoadState,
  RequestItem,
  RequestStats,
  RequestStatus,
  RequestStatusChangeEvent,
  RequestStatusChangeType,
  WorkflowDestination,
} from '../requests.models';

/** Quantidade lida por vez (máximo do contrato OpenAPI v0.2 — FinOps). */
export const TAMANHO_DA_PAGINA_DA_API = 50;

export const STORAGE_KEY_REQUESTS = 'alcadas.requests.v1';

/** Prefixo dos exemplos de teste; versões antigas da tela chegaram a gravá-los no navegador (#120). */
const PREFIXO_DOS_EXEMPLOS = 'sol-seed-';

export function lerRequestsDoStorage(): RequestItem[] | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REQUESTS);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const reais = parsed.filter((r: RequestItem) => !r?.id?.startsWith(PREFIXO_DOS_EXEMPLOS));
    return reais.length > 0 ? reais : null;
  } catch {
    return null;
  }
}

export function salvarRequestsNoStorage(requests: RequestItem[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_REQUESTS, JSON.stringify(requests));
  } catch {
    // Ignora se localStorage estiver bloqueado ou excedido
  }
}

const INITIAL_COST_CENTERS: CostCenterOption[] = [
  { id: 'cc-ti', code: 'CC-TI-01', nome: 'Tecnologia & Infraestrutura', departamento: 'TI & Engenharia' },
  { id: 'cc-clinica-centro', code: 'CC-CENTRO', nome: 'Clínica Centro', departamento: 'Operações' },
  { id: 'cc-fin', code: 'CC-FIN-02', nome: 'Controladoria & Finanças', departamento: 'Financeiro' },
];

const INITIAL_SEED_REQUESTS: RequestItem[] = [
  {
    id: 'sol-seed-001',
    codigo: '#SOL-001',
    titulo: 'Renovação Anual de Licenças Figma Enterprise',
    descricao: 'Renovação do plano corporativo Figma para a equipe de Produto e Design.',
    categoria: 'EQUIPAMENTOS',
    categoriaLabel: 'Equipamentos',
    categoriaIcon: 'devices',
    categoriaColor: '#644ef3',
    centroCustoId: 'cc-ti',
    centroCustoNome: 'Tecnologia & Infraestrutura',
    departamento: 'TI & Engenharia',
    valor: 18500,
    prioridade: 'ALTA',
    status: 'PENDENTE',
    statusLabel: 'Em análise',
    statusIcon: 'hourglass_top',
    versao: 1,
    dataCriacao: '2026-10-28T10:15:00Z',
    dataAtualizacao: '2026-10-28T10:15:00Z',
    solicitante: {
      id: 'usr-01',
      nome: 'Lucas Mendes',
      cargo: 'Tech Lead',
    },
    anexos: [
      {
        id: 'att-01',
        nome: 'Proposta_Comercial_Figma_2026.pdf',
        tamanho: '1.4 MB',
        tipo: 'application/pdf',
        icone: 'picture_as_pdf',
      },
    ],
    fluxoDestinado: {
      nome: 'Alçada N2 — Gerência de TI',
      totalEtapas: 2,
      etapaAtualNumero: 2,
      etapaAtualNome: 'Aguardando aprovador',
      etapas: [
        { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA', dataHora: '28/10/2026 10:15' },
        { numero: 2, nome: 'Decisão N2', papel: 'Gerente de TI', status: 'EM_ANALISE' },
      ],
    },
  },
  {
    id: 'sol-seed-002',
    codigo: '#SOL-002',
    titulo: 'Contratação de Consultoria de Pentest e Auditoria Cloud',
    descricao: 'Auditoria anual de segurança ofensiva nos clusters de produção.',
    categoria: 'SERVICOS_TERCEIROS',
    categoriaLabel: 'Serviços de Terceiros',
    categoriaIcon: 'handshake',
    categoriaColor: '#0284c7',
    centroCustoId: 'cc-ti',
    centroCustoNome: 'Tecnologia & Infraestrutura',
    departamento: 'TI & Engenharia',
    valor: 42000,
    prioridade: 'CRITICA',
    status: 'PENDENTE',
    statusLabel: 'Em análise',
    statusIcon: 'hourglass_top',
    versao: 1,
    dataCriacao: '2026-10-29T14:30:00Z',
    dataAtualizacao: '2026-10-29T14:30:00Z',
    solicitante: {
      id: 'usr-02',
      nome: 'Mariana Costa',
      cargo: 'Especialista SecOps',
    },
    anexos: [
      {
        id: 'att-02',
        nome: 'Escopo_Tecnico_Pentest.pdf',
        tamanho: '2.1 MB',
        tipo: 'application/pdf',
        icone: 'picture_as_pdf',
      },
    ],
    fluxoDestinado: {
      nome: 'Alçada N3 — Diretoria Executiva',
      totalEtapas: 2,
      etapaAtualNumero: 2,
      etapaAtualNome: 'Aguardando aprovador',
      etapas: [
        { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA', dataHora: '29/10/2026 14:30' },
        { numero: 2, nome: 'Decisão N3', papel: 'Diretor CFO', status: 'EM_ANALISE' },
      ],
    },
  },
  {
    id: 'sol-seed-003',
    codigo: '#SOL-003',
    titulo: 'Aquisição de Monitores Ultrawide para Estações de Trabalho',
    descricao: 'Substituição de monitores com defeito na operação clínica.',
    categoria: 'EQUIPAMENTOS',
    categoriaLabel: 'Equipamentos',
    categoriaIcon: 'devices',
    categoriaColor: '#644ef3',
    centroCustoId: 'cc-clinica-centro',
    centroCustoNome: 'Clínica Centro',
    departamento: 'Operações',
    valor: 4800,
    prioridade: 'MEDIA',
    status: 'EM_AJUSTE',
    statusLabel: 'Ajuste solicitado',
    statusIcon: 'edit_note',
    versao: 2,
    dataCriacao: '2026-10-25T09:00:00Z',
    dataAtualizacao: '2026-10-26T11:20:00Z',
    solicitante: {
      id: 'usr-03',
      nome: 'Rafael Souza',
      cargo: 'Coordenador de Operações',
    },
    anexos: [
      {
        id: 'att-03',
        nome: 'Cotacao_Monitores_Dell.pdf',
        tamanho: '890 KB',
        tipo: 'application/pdf',
        icone: 'picture_as_pdf',
      },
    ],
    fluxoDestinado: {
      nome: 'Alçada N2 — Gerência Operacional',
      totalEtapas: 2,
      etapaAtualNumero: 2,
      etapaAtualNome: 'Aguardando ajuste do solicitante',
      etapas: [
        { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA', dataHora: '25/10/2026 09:00' },
        {
          numero: 2,
          nome: 'Decisão N2',
          papel: 'Gerente Operacional',
          status: 'AJUSTE',
          comentario: 'Favor anexar mais duas cotações comparativas.',
        },
      ],
    },
  },
  {
    id: 'sol-seed-004',
    codigo: '#SOL-004',
    titulo: 'Reposição de Suprimentos e Material de Escritório',
    descricao: 'Compra trimestral de papelaria e insumos administrativos.',
    categoria: 'MATERIAL_ESCRITORIO',
    categoriaLabel: 'Material de Escritório',
    categoriaIcon: 'inventory_2',
    categoriaColor: '#16a34a',
    centroCustoId: 'cc-fin',
    centroCustoNome: 'Controladoria & Finanças',
    departamento: 'Financeiro',
    valor: 950,
    prioridade: 'BAIXA',
    status: 'APROVADA',
    statusLabel: 'Aprovada',
    statusIcon: 'check_circle',
    versao: 2,
    dataCriacao: '2026-10-20T16:00:00Z',
    dataAtualizacao: '2026-10-21T10:00:00Z',
    solicitante: {
      id: 'usr-04',
      nome: 'Beatriz Lima',
      cargo: 'Analista Financeiro',
    },
    anexos: [],
    fluxoDestinado: {
      nome: 'Alçada N1 — Coordenação',
      totalEtapas: 2,
      etapaAtualNumero: 2,
      etapaAtualNome: 'Aprovada',
      etapas: [
        { numero: 1, nome: 'Submissão', papel: 'Solicitante', status: 'CONCLUIDA', dataHora: '20/10/2026 16:00' },
        { numero: 2, nome: 'Decisão N1', papel: 'Coordenador', status: 'CONCLUIDA', dataHora: '21/10/2026 10:00' },
      ],
    },
  },
];

/**
 * Estado da Central de Solicitações e Aprovações ligado à API (Jornadas 1 a 3 e 5):
 * lista e submissão (`/solicitacoes`), centros de custo e tetos (`/centros-custo`, `/alcadas/tetos`),
 * decisões do aprovador e trilha.
 */
@Injectable({ providedIn: 'root' })
export class RequestsService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly authService = inject(AuthService, { optional: true });
  private readonly settingsService = inject(SettingsService, { optional: true });
  private readonly limitsService = inject(LimitsService, { optional: true });
  private readonly apiBaseUrl = inject(APP_CONFIG, { optional: true })?.apiBaseUrl ?? '/api';

  readonly categories = CATEGORY_OPTIONS;

  private readonly _requests = signal<RequestItem[]>(lerRequestsDoStorage() ?? []);
  private readonly _costCenters = signal<CostCenterOption[]>([]);
  private readonly _tiers = signal<ApprovalTier[]>([]);
  private readonly _loadState = signal<LoadState>('carregando');
  private readonly _loadError = signal<string | null>(null);
  /** Verdadeiro quando a carga passa de {@link LIMIAR_DE_DEMORA_MS} — em geral, a API acordando. */
  private readonly _demorando = signal(false);
  private cargaSubscription: Subscription | null = null;

  private readonly _statusEvents = new Subject<RequestStatusChangeEvent>();
  readonly statusEvents$ = this._statusEvents.asObservable();
  private pollingSubscription: Subscription | null = null;
  private activePollingCount = 0;

  get isPolling(): boolean {
    return this.pollingSubscription !== null;
  }

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === STORAGE_KEY_REQUESTS && event.newValue) {
          try {
            const parsed = JSON.parse(event.newValue);
            if (Array.isArray(parsed)) {
              const antigas = this._requests();
              const antigasMap = new Map<string, RequestItem>(antigas.map((r) => [r.id, r]));
              this._requests.set(parsed);

              for (const nova of parsed) {
                const antiga = antigasMap.get(nova.id);
                if (!antiga) {
                  if (nova.status === 'PENDENTE') {
                    this._statusEvents.next({
                      type: 'NOVA',
                      request: nova,
                    });
                  }
                } else if (antiga.status !== nova.status) {
                  let type: RequestStatusChangeType = 'NOVA';
                  if (nova.status === 'APROVADA') type = 'APROVADA';
                  else if (nova.status === 'REJEITADA') type = 'REJEITADA';
                  else if (nova.status === 'EM_AJUSTE') type = 'EM_AJUSTE';
                  else if (nova.status === 'PENDENTE') type = 'AVANCO_ETAPA';

                  this._statusEvents.next({
                    type,
                    request: nova,
                    statusAnterior: antiga.status,
                  });
                }
              }
            }
          } catch {
            // ignora erro de parse
          }
        }
      });
    }
  }

  /** Popula dados de exemplo apenas para testes unitários isolados de componentes. */
  seedForTesting(): void {
    this._requests.set(INITIAL_SEED_REQUESTS);
    this._costCenters.set(INITIAL_COST_CENTERS);
    salvarRequestsNoStorage(INITIAL_SEED_REQUESTS);
  }

  readonly requests = this._requests.asReadonly();
  readonly costCenters = this._costCenters.asReadonly();
  readonly tiers = this._tiers.asReadonly();
  readonly loadState = this._loadState.asReadonly();
  readonly loadError = this._loadError.asReadonly();
  readonly demorando = this._demorando.asReadonly();

  readonly stats = computed<RequestStats>(() => calcularIndicadores(this._requests()));

  /**
   * Sincroniza os centros de custo locais com os departamentos cadastrados na organização ativa
   * e dispara a leitura da API quando o usuário está autenticado.
   */
  ensureLoaded(): void {
    this.syncCostCentersFromOrganization();
    // Só dados reais: a lista começa vazia (estado "carregando") até a API responder (#120).
    if (this._requests().length === 0) {
      const stored = lerRequestsDoStorage();
      if (stored) {
        this._requests.set(stored);
      }
    }
    if (this.http && this.authService?.isAuthenticated?.()) {
      this.load();
    }
  }

  syncCostCentersFromOrganization(): void {
    const depts = this.settingsService?.organization().departments ?? [];
    if (depts.length > 0) {
      this._costCenters.set(
        depts.map((d) => ({
          id: d.id,
          code: d.costCenter || d.code,
          nome: d.name,
          departamento: d.name,
        })),
      );
    }
  }

  /**
   * Carrega solicitações, centros de custo e tetos. Centros e tetos são complementares:
   * se falharem, a lista aparece mesmo assim (com nomes/alçadas genéricos).
   */
  load(): void {
    if (!this.http) {
      this._loadState.set('pronto');
      return;
    }

    // "Tentar novamente" ou um novo acesso à tela cancelam a carga anterior em vez de somá-la.
    this.cargaSubscription?.unsubscribe();
    this._loadState.set('carregando');
    this._loadError.set(null);
    this._demorando.set(false);
    const avisoDeDemora = timer(LIMIAR_DE_DEMORA_MS).subscribe(() => this._demorando.set(true));

    this.cargaSubscription = forkJoin({
      solicitacoes: this.http
        .get<SolicitacaoResponseDto[]>(`${this.apiBaseUrl}/solicitacoes`, {
          params: { page: 1, limit: TAMANHO_DA_PAGINA_DA_API },
        })
        .pipe(aguardarApiAcordar()),
      centros: this.http
        .get<CostCenter[]>(`${this.apiBaseUrl}/centros-custo`)
        .pipe(aguardarApiAcordar(), catchError(() => of([]))),
      tetos: this.http
        .get<ApprovalTier[]>(`${this.apiBaseUrl}/alcadas/tetos`)
        .pipe(aguardarApiAcordar(), catchError(() => of([]))),
    })
      .pipe(
        finalize(() => {
          avisoDeDemora.unsubscribe();
          this._demorando.set(false);
        }),
      )
      .subscribe({
        next: ({ solicitacoes, centros, tetos }) => {
          if (centros.length > 0) {
            this._costCenters.set(centros.map((c) => ({ id: c.id, code: c.code, nome: c.name })));
          } else if (this._costCenters().length === 0) {
            this.syncCostCentersFromOrganization();
          }
          this._tiers.set(tetos);
          this._requests.set(solicitacoes.map((dto) => paraRequestItem(dto, this.contexto())));
          salvarRequestsNoStorage(this._requests());
          this._loadState.set('pronto');
        },
        error: (erro: unknown) => {
          // Se o polling já trouxe a lista enquanto esta carga esperava, não troca dados por erro.
          if (this._loadState() === 'pronto') return;
          this._loadError.set(mensagemDeErroDaApi(erro));
          this._loadState.set('erro');
        },
      });
  }

  /**
   * Atualiza a lista de centros de custo a partir da API em tempo real (CA-01.3 / BUG-004).
   */
  loadCostCenters(): Observable<CostCenterOption[]> {
    if (!this.http) {
      return of(this._costCenters());
    }
    return this.http.get<CostCenter[]>(`${this.apiBaseUrl}/centros-custo`).pipe(
      catchError(() => of([])),
      map((centros) => {
        if (centros.length > 0) {
          const mapped: CostCenterOption[] = centros.map((c) => ({
            id: c.id,
            code: c.code,
            nome: c.name,
            departamento: c.name,
          }));
          this._costCenters.set(mapped);
          return mapped;
        }
        return this._costCenters();
      }),
    );
  }

  /**
   * Inicia o polling periódico silencioso (padrão: 8s), pausando automaticamente
   * quando a aba do navegador estiver em segundo plano (Page Visibility API).
   */
  startPolling(intervalMs = 8000): void {
    this.activePollingCount++;
    if (this.pollingSubscription) {
      return;
    }

    this.pollingSubscription = timer(intervalMs, intervalMs).subscribe(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      this.loadSilent().subscribe();
      this.loadCostCenters().subscribe();
    });
  }

  /**
   * Finaliza ou decrementa o consumidor de polling periódico.
   */
  stopPolling(force = false): void {
    if (force) {
      this.activePollingCount = 0;
    } else {
      this.activePollingCount = Math.max(0, this.activePollingCount - 1);
    }

    if (this.activePollingCount === 0 && this.pollingSubscription) {
      this.pollingSubscription.unsubscribe();
      this.pollingSubscription = null;
    }
  }

  /**
   * Carrega solicitações silenciosamente em background (Stale-While-Revalidate).
   * Detecta transições de status e emite eventos em statusEvents$.
   */
  loadSilent(): Observable<RequestItem[]> {
    if (!this.http) {
      const stored = lerRequestsDoStorage();
      if (stored && stored.length > 0) {
        this._requests.set(stored);
      }
      return of(this._requests());
    }

    return this.http
      .get<SolicitacaoResponseDto[]>(`${this.apiBaseUrl}/solicitacoes`, {
        params: { page: 1, limit: TAMANHO_DA_PAGINA_DA_API },
      })
      .pipe(
        map((dtos) => dtos.map((dto) => paraRequestItem(dto, this.contexto()))),
        tap((novas) => {
          const antigas = this._requests();
          const antigasMap = new Map<string, RequestItem>(antigas.map((r) => [r.id, r]));

          for (const nova of novas) {
            const antiga = antigasMap.get(nova.id);
            if (!antiga) {
              if (nova.status === 'PENDENTE') {
                this._statusEvents.next({
                  type: 'NOVA',
                  request: nova,
                });
              }
            } else {
              if (antiga.status !== nova.status) {
                let type: RequestStatusChangeType = 'NOVA';
                if (nova.status === 'APROVADA') type = 'APROVADA';
                else if (nova.status === 'REJEITADA') type = 'REJEITADA';
                else if (nova.status === 'EM_AJUSTE') type = 'EM_AJUSTE';
                else if (nova.status === 'PENDENTE') type = 'AVANCO_ETAPA';

                this._statusEvents.next({
                  type,
                  request: nova,
                  statusAnterior: antiga.status,
                });
              } else if (
                nova.status === 'PENDENTE' &&
                antiga.fluxoDestinado?.etapaAtualNumero !== nova.fluxoDestinado?.etapaAtualNumero
              ) {
                this._statusEvents.next({
                  type: 'AVANCO_ETAPA',
                  request: nova,
                  statusAnterior: antiga.status,
                });
              }
            }
          }

          this._requests.set(novas);
          salvarRequestsNoStorage(novas);
          if (this._loadState() !== 'pronto') {
            this._loadState.set('pronto');
          }
        }),
        catchError(() => {
          const stored = lerRequestsDoStorage();
          if (stored && stored.length > 0) {
            this._requests.set(stored);
          }
          return of(this._requests());
        }),
      );
  }

  /** T01 — `POST /solicitacoes`. A nova solicitação entra no topo da lista. */
  create(dto: CreateRequestDto): Observable<RequestItem> {
    if (!this.http) {
      const item = this.createRequest(dto);
      return of(item);
    }
    const corpo = {
      centroCustoId: dto.centroCustoId,
      categoria: dto.categoria,
      valor: dto.valor,
      justificativa: dto.titulo ? `${dto.titulo} — ${dto.justificativa}` : dto.justificativa,
      fornecedor: dto.fornecedor,
    };
    return this.http.post<SolicitacaoResponseDto>(`${this.apiBaseUrl}/solicitacoes`, corpo).pipe(
      map((resposta) => {
        const item = paraRequestItem(resposta, this.contexto());
        if (dto.titulo) item.titulo = dto.titulo;
        if (dto.prioridade) item.prioridade = dto.prioridade;
        if (dto.anexos && dto.anexos.length > 0) {
          item.anexos = dto.anexos.map((att, idx) => ({
            id: `att-${item.id}-${idx}`,
            nome: att.nome,
            tamanho: att.tamanho,
            tipo: att.tipo,
            icone:
              att.icone ||
              (att.tipo.includes('pdf')
                ? 'picture_as_pdf'
                : att.tipo.includes('image')
                  ? 'image'
                  : 'description'),
          }));
        }
        return item;
      }),
      tap((criada) => {
        this._requests.update((lista) => [criada, ...lista]);
        salvarRequestsNoStorage(this._requests());
      }),
    );
  }

  /**
   * T02/T03/T04 — aprovar, rejeitar ou pedir ajuste, sempre com a `versao` lida (CA-05.1).
   * `motivo` é obrigatório (≥ 10 caracteres) para rejeitar e pedir ajuste (CA-03.2).
   */
  decide(request: RequestItem, acao: DecisionAction, motivo?: string): Observable<RequestItem> {
    if (!this.http) {
      return of(request);
    }
    const corpo = acao === 'aprovar'
      ? { versao: request.versao, ...(motivo?.trim() ? { observacao: motivo.trim() } : {}) }
      : { versao: request.versao, motivo: motivo?.trim() };
    return this.http
      .post<SolicitacaoResponseDto>(`${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(request.id)}/${acao}`, corpo)
      .pipe(
        map((resposta) => paraRequestItem(resposta, this.contexto())),
        tap((atualizada) => {
          this._requests.update((lista) =>
            lista.map((item) => {
              if (item.id !== atualizada.id) return item;
              if (acao !== 'aprovar') return atualizada;
              // Preserva rubrica/signatário capturados no modal de assinatura antes do retorno da API.
              const etapasPreservadas = atualizada.fluxoDestinado.etapas.map((etapa, idx) => {
                const anterior = item.fluxoDestinado.etapas[idx];
                return anterior?.assinatura
                  ? {
                      ...etapa,
                      responsavelNome: anterior.responsavelNome ?? etapa.responsavelNome,
                      assinatura: anterior.assinatura,
                      comentario: anterior.comentario ?? etapa.comentario,
                    }
                  : etapa;
              });
              return {
                ...atualizada,
                aprovadoPorNome: item.aprovadoPorNome ?? atualizada.aprovadoPorNome,
                fluxoDestinado: {
                  ...atualizada.fluxoDestinado,
                  etapas: etapasPreservadas,
                },
              };
            }),
          );
          salvarRequestsNoStorage(this._requests());
        }),
      );
  }

  /**
   * T06 — o autor desiste da solicitação EM_AJUSTE (#120). É exclusão lógica:
   * ela fica REJEITADA e o cancelamento entra na trilha.
   */
  cancel(request: RequestItem, motivo?: string): Observable<RequestItem> {
    if (!this.http) {
      const cancelada: RequestItem = {
        ...request,
        status: 'REJEITADA',
        statusLabel: 'Rejeitada',
        statusIcon: 'cancel',
        versao: request.versao + 1,
      };
      this._requests.update((lista) => lista.map((item) => (item.id === cancelada.id ? cancelada : item)));
      return of(cancelada);
    }
    return this.http
      .post<SolicitacaoResponseDto>(`${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(request.id)}/cancelar`, {
        versao: request.versao,
        motivo: motivo || undefined,
      })
      .pipe(
        map((resposta) => paraRequestItem(resposta, this.contexto())),
        tap((atualizada) => {
          this._requests.update((lista) => lista.map((item) => (item.id === atualizada.id ? atualizada : item)));
          salvarRequestsNoStorage(this._requests());
        }),
      );
  }

  /** US-07 — linha do tempo da trilha de auditoria protegida da solicitação. */
  loadTrail(id: string): Observable<ApprovalStep[]> {
    if (!this.http) {
      const found = this.getRequestById(id);
      return of(found?.fluxoDestinado.etapas ?? []);
    }
    return this.loadRawTrail(id).pipe(map(etapasDaTrilha));
  }

  /** US-07 — elos brutos (com hashAtual/hashAnterior) para a tela de Auditoria. */
  loadRawTrail(id: string): Observable<EloAuditoriaDto[]> {
    if (!this.http) {
      return of([]);
    }
    return this.http.get<EloAuditoriaDto[]>(
      `${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(id)}/trilha`,
    );
  }

  /** US-08 — verificação determinística da cadeia criptográfica (< 1s). */
  verifyTrail(id: string): Observable<{
    status: 'INTEGRA' | 'INCONSISTENTE';
    totalElos: number;
    tempoProcessamentoMs: number;
    eloInconsistente: number | null;
    mensagem: string;
  }> {
    if (!this.http) {
      return of({
        status: 'INTEGRA' as const,
        totalElos: 0,
        tempoProcessamentoMs: 1,
        eloInconsistente: null,
        mensagem: 'Cadeia íntegra (modo local).',
      });
    }
    return this.http.post<{
      status: 'INTEGRA' | 'INCONSISTENTE';
      totalElos: number;
      tempoProcessamentoMs: number;
      eloInconsistente: number | null;
      mensagem: string;
    }>(`${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(id)}/trilha/verificar`, {});
  }

  /** US-13 / RF09 — exportação da trilha em JSON ou CSV. */
  exportTrail(id: string, formato: 'json' | 'csv'): Observable<string> {
    if (!this.http) {
      return of(formato === 'json' ? '[]' : 'sequencia,tipoEvento\n');
    }
    return this.http.get(
      `${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(id)}/trilha/exportar?formato=${formato}`,
      { responseType: 'text' },
    );
  }

  getRequestById(id: string): RequestItem | undefined {
    return this._requests().find((r) => r.id === id);
  }

  calculateSuggestedWorkflow(
    valor: number,
    centroCustoId?: string,
    categoria?: string,
  ): WorkflowDestination {
    // Mesma escolha que a API fará: a categoria decide o fluxo (#119).
    const centroInfo = this._costCenters().find((c) => c.id === centroCustoId);
    const avaliacao = avaliarSolicitacaoNoFluxo(
      {
        valor,
        categoria,
        centroCustoId,
        departamento: centroInfo?.departamento,
      },
      this.limitsService?.allRules?.() ?? [],
    );

    if (avaliacao.origemFluxo === 'PADRAO') {
      return {
        ...fluxoDaAlcada(valor, 'PENDENTE', this._tiers()),
        origem: 'PADRAO',
        origemLabel: avaliacao.origemLabel,
      };
    }

    return {
      nome: avaliacao.fluxoNome,
      origem: 'CATEGORIA',
      origemLabel: avaliacao.origemLabel,
      totalEtapas: avaliacao.etapas.length,
      etapaAtualNumero: avaliacao.etapaAtualNumero,
      etapaAtualNome: avaliacao.etapaAtualNome,
      etapas: avaliacao.etapas,
    };
  }

  /** Prévia de quantas aprovações o pedido vai ter, para o aviso do formulário (#179). */
  previaDeAprovacao(
    valor: number | null,
    centroCustoId?: string,
    categoria?: string,
  ): PreviaDeAprovacao | null {
    if (!valor || valor <= 0) return null;
    const centroInfo = this._costCenters().find((c) => c.id === centroCustoId);
    const avaliacao = avaliarSolicitacaoNoFluxo(
      { valor, categoria, centroCustoId, departamento: centroInfo?.departamento },
      this.limitsService?.allRules?.() ?? [],
    );
    return montarPreviaDeAprovacao(valor, avaliacao);
  }

  createRequest(payload: CreateRequestFormPayload): RequestItem {
    const agora = new Date().toISOString();
    const id = `sol-${Math.random().toString(36).slice(2, 8)}`;
    const justificativaCompleta = payload.titulo
      ? `${payload.titulo} — ${payload.justificativa}`
      : payload.justificativa;

    const user = this.authService?.currentUser();
    const rules = this.limitsService?.allRules?.() ?? [];
    const centroInfo = this._costCenters().find((c) => c.id === payload.centroCustoId);

    const avaliacao = avaliarSolicitacaoNoFluxo(
      {
        valor: payload.valor,
        categoria: payload.categoria,
        centroCustoId: payload.centroCustoId,
        departamento: centroInfo?.departamento,
        fluxoId: payload.fluxoId,
        titulo: payload.titulo,
        descricao: payload.justificativa,
      },
      rules,
    );

    const dtoMock: SolicitacaoResponseDto = {
      id,
      tenantId: user?.tenantId ?? 'startop',
      centroCustoId: payload.centroCustoId,
      solicitanteId: user?.id ?? 'voce',
      valor: payload.valor,
      categoria: payload.categoria,
      justificativa: justificativaCompleta,
      fornecedor: payload.fornecedor,
      status: avaliacao.status,
      versao: 1,
      alertaRisco: avaliacao.alertaRisco,
      fluxoId: avaliacao.fluxoId,
      fluxoNome: avaliacao.fluxoNome,
      totalEtapas: avaliacao.etapas.length,
      etapaAtual: avaliacao.etapaAtualNumero,
      createdAt: agora,
      updatedAt: agora,
      ...({
        solicitanteNome: user?.name,
        solicitanteCargo: user?.profissaoNome || user?.role || 'Solicitante',
      }),
    };

    const novoItem: RequestItem = {
      ...paraRequestItem(dtoMock, this.contexto()),
      titulo: payload.titulo || paraRequestItem(dtoMock, this.contexto()).titulo,
      prioridade: payload.prioridade ?? inferirPrioridade(payload.valor),
      status: avaliacao.status,
      statusLabel: avaliacao.statusLabel,
      statusIcon: avaliacao.statusIcon,
      alertaRisco: avaliacao.alertaRisco,
      fluxoId: avaliacao.fluxoId,
      fluxoNome: avaliacao.fluxoNome,
      fluxoDestinado: {
        nome: avaliacao.fluxoNome,
        origem: avaliacao.origemFluxo,
        origemLabel: avaliacao.origemLabel,
        totalEtapas: avaliacao.etapas.length,
        etapaAtualNumero: avaliacao.etapaAtualNumero,
        etapaAtualNome: avaliacao.etapaAtualNome,
        etapas: avaliacao.etapas,
      },
      solicitante: {
        id: user?.id ?? 'voce',
        nome: user?.name || 'Você',
        cargo: user?.profissaoNome || user?.role || 'Solicitante',
      },
      anexos: (payload.anexos ?? []).map((att, idx) => ({
        id: `att-${id}-${idx}`,
        nome: att.nome,
        tamanho: att.tamanho,
        tipo: att.tipo,
        icone:
          (att as { icone?: string }).icone ||
          (att.tipo.includes('pdf')
            ? 'picture_as_pdf'
            : att.tipo.includes('image')
              ? 'image'
              : 'description'),
      })),
    };

    this._requests.update((lista) => [novoItem, ...lista]);
    salvarRequestsNoStorage(this._requests());

    // Se houver sessão autenticada na API, envia de forma assíncrona ao backend
    if (this.http && this.authService?.isAuthenticated?.()) {
      this.http
        .post<SolicitacaoResponseDto>(`${this.apiBaseUrl}/solicitacoes`, {
          centroCustoId: payload.centroCustoId,
          categoria: payload.categoria,
          valor: payload.valor,
          justificativa: justificativaCompleta,
          fornecedor: payload.fornecedor,
          fluxoId: payload.fluxoId,
          fluxoNome: payload.fluxoNome,
          solicitanteNome: user?.name,
          solicitanteCargo: user?.profissaoNome || user?.role || 'Solicitante',
        })
        .pipe(catchError(() => of(null)))
        .subscribe((resposta) => {
          if (resposta) {
            const mapeada = paraRequestItem(resposta, this.contexto());
            this._requests.update((lista) =>
              lista.map((item) => (item.id === id ? { ...novoItem, ...mapeada } : item)),
            );
            salvarRequestsNoStorage(this._requests());
          }
        });
    }

    return novoItem;
  }

  /**
   * Permite ao solicitante editar/ajustar informações da sua solicitação (título, categoria,
   * centro de custo, valor, justificativa) e reenviá-la para aprovação.
   */
  updateRequest(
    id: string,
    patch: {
      titulo?: string;
      descricao?: string;
      categoria?: string;
      centroCustoId?: string;
      valor?: number;
      fornecedor?: string;
    },
  ): RequestItem | null {
    let atualizado: RequestItem | null = null;
    const nowIso = new Date().toISOString();

    this._requests.update((lista) =>
      lista.map((req) => {
        if (req.id !== id) return req;

        const novaCategoria = patch.categoria || req.categoria;
        const catInfo =
          this.categories.find((c) => c.id === novaCategoria) ??
          this.categories[0];
        const novoCentroId = patch.centroCustoId || req.centroCustoId;
        const ccInfo = this._costCenters().find((c) => c.id === novoCentroId);
        const novoValor =
          typeof patch.valor === 'number' && patch.valor > 0 ? patch.valor : req.valor;
        const novoTitulo = patch.titulo?.trim() || req.titulo;
        const novaDescricao = patch.descricao?.trim() || req.descricao;

        const rules = this.limitsService?.allRules?.() ?? [];
        const avaliacao = avaliarSolicitacaoNoFluxo(
          {
            valor: novoValor,
            categoria: novaCategoria,
            centroCustoId: novoCentroId,
            departamento: ccInfo?.departamento ?? req.departamento,
            fluxoId: req.fluxoId ?? undefined,
            titulo: novoTitulo,
            descricao: novaDescricao,
          },
          rules,
        );

        atualizado = {
          ...req,
          titulo: novoTitulo,
          descricao: novaDescricao,
          categoria: novaCategoria,
          categoriaLabel: catInfo?.label ?? req.categoriaLabel,
          categoriaIcon: catInfo?.icon ?? req.categoriaIcon,
          categoriaColor: catInfo?.color ?? req.categoriaColor,
          centroCustoId: novoCentroId,
          centroCustoNome: ccInfo?.nome ?? req.centroCustoNome,
          departamento: ccInfo?.departamento ?? ccInfo?.nome ?? req.departamento,
          valor: novoValor,
          prioridade: inferirPrioridade(novoValor),
          status: avaliacao.status,
          statusLabel: avaliacao.statusLabel,
          statusIcon: avaliacao.statusIcon,
          alertaRisco: avaliacao.alertaRisco,
          versao: req.versao + 1,
          dataAtualizacao: nowIso,
          fluxoId: avaliacao.fluxoId,
          fluxoNome: avaliacao.fluxoNome,
          fluxoDestinado: {
            nome: avaliacao.fluxoNome,
            origem: avaliacao.origemFluxo,
            origemLabel: avaliacao.origemLabel,
            totalEtapas: avaliacao.etapas.length,
            etapaAtualNumero: avaliacao.etapaAtualNumero,
            etapaAtualNome: avaliacao.etapaAtualNome,
            etapas: avaliacao.etapas,
          },
        };

        return atualizado;
      }),
    );
    salvarRequestsNoStorage(this._requests());

    if (
      atualizado &&
      (atualizado as RequestItem).status === 'PENDENTE' &&
      this.http &&
      this.authService?.isAuthenticated?.()
    ) {
      const reqSnapshot = atualizado as RequestItem;
      const justificativaCompleta =
        reqSnapshot.titulo && !reqSnapshot.descricao.startsWith(reqSnapshot.titulo)
          ? `${reqSnapshot.titulo} — ${reqSnapshot.descricao}`
          : reqSnapshot.descricao;

      this.http
        .put<SolicitacaoResponseDto>(
          `${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(id)}`,
          {
            centroCustoId: reqSnapshot.centroCustoId,
            categoria: reqSnapshot.categoria,
            valor: reqSnapshot.valor,
            justificativa: justificativaCompleta,
            fornecedor: patch.fornecedor,
          },
        )
        .pipe(catchError(() => of(null)))
        .subscribe((resposta) => {
          if (resposta) {
            const mapeada = paraRequestItem(resposta, this.contexto());
            this._requests.update((lista) =>
              lista.map((item) =>
                item.id === id
                  ? {
                      ...reqSnapshot,
                      ...mapeada,
                      titulo: reqSnapshot.titulo,
                      descricao: reqSnapshot.descricao,
                    }
                  : item,
              ),
            );
            salvarRequestsNoStorage(this._requests());
          }
        });
    }

    return atualizado;
  }

  /**
   * T05 — `PUT /solicitacoes/{id}`. Reenvia a solicitação ajustada validando no backend (RF01, RF05, RF06, US-11, #109).
   * Caso o backend recuse (ex.: HTTP 422 por valor acima do limite ou anti-fracionamento), propaga o erro
   * sem promover a solicitação para PENDENTE.
   */
  resubmit(
    id: string,
    patch: {
      titulo?: string;
      descricao?: string;
      categoria?: string;
      centroCustoId?: string;
      valor?: number;
      fornecedor?: string;
      rascunho?: boolean;
    },
  ): Observable<RequestItem> {
    const req = this.getRequestById(id);
    if (!req) {
      return throwError(() => new Error('Solicitação não encontrada.'));
    }

    const novoTitulo = patch.titulo?.trim() || req.titulo;
    const novaDescricao = patch.descricao?.trim() || req.descricao;
    const novaCategoria = patch.categoria || req.categoria;
    const novoCentroId = patch.centroCustoId || req.centroCustoId;
    const novoValor = typeof patch.valor === 'number' && patch.valor > 0 ? patch.valor : req.valor;
    const justificativaCompleta =
      novoTitulo && !novaDescricao.startsWith(novoTitulo)
        ? `${novoTitulo} — ${novaDescricao}`
        : novaDescricao;

    if (!this.http) {
      const atualizado = this.updateRequest(id, patch);
      if (!atualizado) {
        return throwError(() => new Error('Solicitação não encontrada.'));
      }
      const alerta = atualizado.alertaRisco;
      if (!patch.rascunho && atualizado.status === 'EM_AJUSTE' && alerta) {
        return throwError(() => new Error(alerta));
      }
      return of(atualizado);
    }

    return this.http
      .put<SolicitacaoResponseDto>(`${this.apiBaseUrl}/solicitacoes/${encodeURIComponent(id)}`, {
        centroCustoId: novoCentroId,
        categoria: novaCategoria,
        valor: novoValor,
        justificativa: justificativaCompleta,
        fornecedor: patch.fornecedor,
        ...(patch.rascunho !== undefined ? { rascunho: patch.rascunho } : {}),
      })
      .pipe(
        map((resposta) => {
          const mapeada = paraRequestItem(resposta, this.contexto());
          return {
            ...req,
            ...mapeada,
            titulo: novoTitulo,
            descricao: novaDescricao,
          };
        }),
        tap((atualizada) => {
          this._requests.update((lista) =>
            lista.map((item) => (item.id === id ? atualizada : item)),
          );
          salvarRequestsNoStorage(this._requests());
        }),
      );
  }

  approveRequest(
    id: string,
    signatureImg?: string,
    comentario?: string,
    signatarioInformado?: string,
  ): boolean {
    let updated = false;
    // Quem assina é a pessoa logada; o texto genérico só sobra quando não há perfil (ex.: testes isolados).
    const perfil = this.settingsService?.userProfile();
    const signatario = signatarioInformado || perfil?.fullName || 'Diretoria Executiva / Aprovador';
    const cargoSignatario = perfil?.jobTitle || 'Aprovador de Alçada Titular';
    const nowIso = new Date().toISOString();
    const nowFormatted = new Date().toLocaleString('pt-BR');
    const randomHash =
      Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join('') +
      '...' +
      Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

    const target = this.getRequestById(id);

    this._requests.update((list) =>
      list.map((req) => {
        if (req.id !== id) return req;
        updated = true;

        const etapaAtual = req.etapaAtual ?? 1;
        const totalEtapas = req.totalEtapas ?? 1;
        const isAvanco = etapaAtual < totalEtapas;

        const currentStepIndex = req.fluxoDestinado.etapas.findIndex(
          (e) => e.status === 'PENDENTE' || e.status === 'EM_ANALISE' || e.status === 'AJUSTE',
        );

        const updatedEtapas = req.fluxoDestinado.etapas.map((step, idx) => {
          if (
            idx === currentStepIndex ||
            (currentStepIndex === -1 && idx === req.fluxoDestinado.etapas.length - 1)
          ) {
            return {
              ...step,
              status: 'CONCLUIDA' as const,
              dataHora: nowFormatted,
              responsavelNome: signatario,
              comentario: comentario || 'Aprovado e assinado digitalmente com conformidade orçamentária.',
              assinatura: {
                signatario,
                cargo: cargoSignatario,
                dataHora: nowFormatted,
                hashSha256: randomHash,
                assinaturaImg: signatureImg,
              },
            };
          }
          if (isAvanco && idx === currentStepIndex + 1) {
            return {
              ...step,
              status: 'EM_ANALISE' as const,
            };
          }
          return step;
        });

        if (isAvanco) {
          const proximaEtapa = etapaAtual + 1;
          const proximoPapel = proximaEtapa === 2 ? 'APROVADOR_N2' : 'DIRETOR_CFO';
          return {
            ...req,
            etapaAtual: proximaEtapa,
            aprovadorEsperadoPapel: proximoPapel,
            status: 'PENDENTE' as const,
            statusLabel: 'Em análise',
            statusIcon: 'hourglass_top',
            versao: req.versao + 1,
            dataAtualizacao: nowIso,
            fluxoDestinado: {
              ...req.fluxoDestinado,
              etapaAtualNumero: proximaEtapa + 1,
              etapaAtualNome: 'Aguardando próximo nível',
              etapas: updatedEtapas,
            },
          };
        }

        return {
          ...req,
          status: 'APROVADA' as const,
          statusLabel: 'Aprovada',
          statusIcon: 'check_circle',
          aprovadoPorNome: signatario,
          versao: req.versao + 1,
          dataAtualizacao: nowIso,
          fluxoDestinado: {
            ...req.fluxoDestinado,
            etapaAtualNumero: req.fluxoDestinado.totalEtapas,
            etapaAtualNome: 'Aprovada',
            etapas: updatedEtapas,
          },
        };
      }),
    );
    salvarRequestsNoStorage(this._requests());

    if (updated && target) {
      this.settingsService?.registrarDeliberacaoAssinada({
        code: target.codigo,
        title: target.titulo,
        department: target.departamento,
        amount: target.valor,
        action: 'APROVADA',
        date: nowFormatted,
        hash: randomHash,
      });
    }

    if (target && this.http && this.authService?.isAuthenticated?.()) {
      this.decide(target, 'aprovar').pipe(catchError(() => of(null))).subscribe();
    }

    return updated;
  }

  validateRequest(
    id: string,
    parecer = 'Validado tecnicamente conforme normas corporativas e orçamentos anexados.',
    autor = 'Auditoria & Compliance',
  ): boolean {
    let updated = false;
    const nowIso = new Date().toISOString();
    const nowFormatted = new Date().toLocaleString('pt-BR');

    this._requests.update((list) =>
      list.map((req) => {
        if (req.id !== id) return req;
        updated = true;

        const currentStepIndex = req.fluxoDestinado.etapas.findIndex(
          (e) => e.status === 'PENDENTE' || e.status === 'EM_ANALISE' || e.status === 'AJUSTE',
        );

        const updatedEtapas = req.fluxoDestinado.etapas.map((step, idx) => {
          if (idx === currentStepIndex) {
            return {
              ...step,
              comentario: `Validação técnica realizada por ${autor}: ${parecer} (${nowFormatted})`,
            };
          }
          return step;
        });

        return {
          ...req,
          dataAtualizacao: nowIso,
          fluxoDestinado: {
            ...req.fluxoDestinado,
            etapas: updatedEtapas,
          },
        };
      }),
    );
    salvarRequestsNoStorage(this._requests());
    return updated;
  }

  requestAdjustment(id: string, motivo: string, autor = 'Comitê de Alçadas'): boolean {
    let updated = false;
    const nowIso = new Date().toISOString();
    const nowFormatted = new Date().toLocaleString('pt-BR');
    const target = this.getRequestById(id);

    this._requests.update((list) =>
      list.map((req) => {
        if (req.id !== id) return req;
        updated = true;

        const updatedEtapas = req.fluxoDestinado.etapas.map((step) => {
          if (step.status === 'PENDENTE' || step.status === 'EM_ANALISE') {
            return {
              ...step,
              status: 'AJUSTE' as const,
              dataHora: nowFormatted,
              comentario: `Ajuste solicitado por ${autor}: ${motivo}`,
            };
          }
          return step;
        });

        return {
          ...req,
          status: 'EM_AJUSTE' as const,
          statusLabel: 'Ajuste solicitado',
          statusIcon: 'edit_note',
          versao: req.versao + 1,
          dataAtualizacao: nowIso,
          fluxoDestinado: {
            ...req.fluxoDestinado,
            etapaAtualNome: 'Aguardando ajuste do solicitante',
            etapas: updatedEtapas,
          },
        };
      }),
    );
    salvarRequestsNoStorage(this._requests());

    if (target && this.http && this.authService?.isAuthenticated?.()) {
      this.decide(target, 'ajuste', motivo).pipe(catchError(() => of(null))).subscribe();
    }

    return updated;
  }

  rejectRequest(id: string, motivo: string, autor = 'Diretoria de Alçadas'): boolean {
    let updated = false;
    const nowIso = new Date().toISOString();
    const nowFormatted = new Date().toLocaleString('pt-BR');
    const target = this.getRequestById(id);

    this._requests.update((list) =>
      list.map((req) => {
        if (req.id !== id) return req;
        updated = true;

        const updatedEtapas = req.fluxoDestinado.etapas.map((step) => {
          if (step.status === 'PENDENTE' || step.status === 'EM_ANALISE') {
            return {
              ...step,
              status: 'REJEITADA' as const,
              dataHora: nowFormatted,
              comentario: `Rejeitado por ${autor}: ${motivo}`,
            };
          }
          return step;
        });

        return {
          ...req,
          status: 'REJEITADA' as const,
          statusLabel: 'Rejeitada',
          statusIcon: 'cancel',
          versao: req.versao + 1,
          dataAtualizacao: nowIso,
          fluxoDestinado: {
            ...req.fluxoDestinado,
            etapaAtualNome: 'Rejeitada',
            etapas: updatedEtapas,
          },
        };
      }),
    );
    salvarRequestsNoStorage(this._requests());

    if (target && this.http && this.authService?.isAuthenticated?.()) {
      this.decide(target, 'rejeitar', motivo).pipe(catchError(() => of(null))).subscribe();
    }

    return updated;
  }

  approveBatch(ids: string[], signatureImg?: string): number {
    let count = 0;
    ids.forEach((id) => {
      if (this.approveRequest(id, signatureImg, 'Aprovação em lote autorizada pela gestão de alçadas.')) {
        count++;
      }
    });
    return count;
  }

  private contexto(): ContextoDoMapeamento {
    const user = this.authService?.currentUser();
    return {
      centrosDeCusto: this._costCenters(),
      tetos: this._tiers(),
      usuarioAtualId: user?.id,
      usuarioAtualNome: user?.name,
    };
  }
}

function calcularIndicadores(lista: readonly RequestItem[]): RequestStats {
  const total = lista.length;
  const contar = (status: RequestItem['status']) => lista.filter((r) => r.status === status);
  const pendentes = contar('PENDENTE');
  const aprovadas = contar('APROVADA').length;
  const rejeitadas = contar('REJEITADA').length;
  const percentual = (parte: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

  return {
    total,
    totalPercentCompleted: percentual(aprovadas + rejeitadas),
    pendentes: pendentes.length,
    pendentesValorTotal: pendentes.reduce((soma, r) => soma + r.valor, 0),
    aprovadas,
    taxaAprovacao: percentual(aprovadas),
    ajustes: contar('EM_AJUSTE').length,
    rejeitadas,
  };
}
