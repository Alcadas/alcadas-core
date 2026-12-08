import { CommonModule } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { EloAuditoriaDto } from '@alcadas-core/models';
import { WorkflowNode } from '../../../features/limits/limits.models';
import { RequestItem } from '../../../features/requests/requests.models';

export type ActionsStageStatus =
  | 'approved'
  | 'rejected'
  | 'adjustment'
  | 'running'
  | 'pending'
  | 'blueprint';

export interface ActionsPipelineStage {
  id: string;
  title: string;
  subtitle: string;
  roleLabel: string;
  status: ActionsStageStatus;
  statusLabel: string;
  actorName?: string;
  timestamp?: string;
  detailNote?: string;
  shortHash?: string;
  sequencia?: number;
  accentColor?: string;
  nodeType?: string;
  /** Sequências de elos SHA-256 vinculadas a esta etapa (ligação relacional Etapa ↔ Trilha). */
  relatedSeqs: number[];
  relatedElos: Array<{ sequencia: number; shortHash: string }>;
}

const ROTULOS_PAPEL: Record<string, string> = {
  SOLICITANTE: 'Solicitante',
  APROVADOR_N1: 'Coordenação (N1)',
  APROVADOR_N2: 'Gerência (N2)',
  DIRETOR_CFO: 'Diretoria / CFO',
  COORDENADOR: 'Coordenação (N1)',
  GERENTE: 'Gerência (N2)',
  DIRETOR: 'Diretoria (N3)',
  CFO: 'Diretor Financeiro (CFO)',
  CONSELHO: 'Conselho',
  ADMIN: 'Administrador',
  SUPER_USER: 'Super Admin',
};

const STATUS_LABELS: Record<ActionsStageStatus, string> = {
  approved: 'Aprovado',
  rejected: 'Reprovado',
  adjustment: 'Em ajuste',
  running: 'Em análise',
  pending: 'Pendente',
  blueprint: 'Configurado',
};

function formatarPapel(papel?: string | null): string {
  if (!papel) return 'Esteira';
  return ROTULOS_PAPEL[papel.toUpperCase()] ?? papel;
}

function formatarDataCurta(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function montarEtapasPipelineActions(
  nodes: readonly WorkflowNode[],
  request: RequestItem | null,
  elos: readonly EloAuditoriaDto[],
): ActionsPipelineStage[] {
  const orderedElos = [...elos].sort((a, b) => a.sequencia - b.sequencia);
  const criacaoElo = orderedElos.find((e) => e.tipoEvento === 'CRIACAO_SOLICITACAO');
  const aprovacoesElos = orderedElos.filter((e) => e.tipoEvento === 'APROVACAO');
  const rejeicaoElo = [...orderedElos]
    .reverse()
    .find((e) => e.tipoEvento === 'REJEICAO' || e.tipoEvento === 'BLOQUEIO_SOD');
  const ajusteElo = [...orderedElos].reverse().find((e) => e.tipoEvento === 'PEDIDO_AJUSTE');
  const reenvioElo = [...orderedElos].reverse().find((e) => e.tipoEvento === 'REENVIO_SOLICITACAO');
  const riscoElo = orderedElos.find(
    (e) => e.tipoEvento === 'BLOQUEIO_FRACIONAMENTO' || e.tipoEvento === 'ALERTA_DUPLICIDADE',
  );

  // Modo blueprint estático (nenhum pedido selecionado)
  if (!request) {
    return buildBlueprintStages(nodes);
  }

  const stages: ActionsPipelineStage[] = [];

  // 1. Etapa inicial: Submissão do Pedido (vinculada a CRIACAO_SOLICITACAO e REENVIO_SOLICITACAO)
  const submitElos = orderedElos.filter(
    (e) => e.tipoEvento === 'CRIACAO_SOLICITACAO' || e.tipoEvento === 'REENVIO_SOLICITACAO',
  );
  stages.push({
    id: 'stage-submit',
    title: 'Submissão do Pedido',
    subtitle: `${request.codigo} · ${request.categoriaLabel}`,
    roleLabel: request.solicitante.cargo || 'Solicitante',
    status: 'approved',
    statusLabel: STATUS_LABELS.approved,
    actorName: request.solicitante.nome,
    timestamp: formatarDataCurta(criacaoElo?.timestampUtc ?? request.dataCriacao),
    shortHash: criacaoElo?.hashAtual ? criacaoElo.hashAtual.slice(0, 7) : undefined,
    sequencia: criacaoElo?.sequencia,
    relatedSeqs: submitElos.map((e) => e.sequencia),
    relatedElos: submitElos.map((e) => ({
      sequencia: e.sequencia,
      shortHash: e.hashAtual.slice(0, 7),
    })),
  });

  // 2. Etapa de Motor de Riscos (se houver nó RISK_CHECK no fluxo ou alerta registrado)
  const hasRiskNode = nodes.some((n) => n.type === 'RISK_CHECK');
  if (hasRiskNode || riscoElo || request.alertaRisco) {
    const temRisco = Boolean(riscoElo || request.alertaRisco);
    const riskElos = orderedElos.filter(
      (e) => e.tipoEvento === 'BLOQUEIO_FRACIONAMENTO' || e.tipoEvento === 'ALERTA_DUPLICIDADE',
    );
    stages.push({
      id: 'stage-risk',
      title: 'Motor de Riscos (30d / 7d)',
      subtitle: temRisco
        ? request.alertaRisco || 'Alerta preventivo sinalizado na janela'
        : 'Sem indícios de fracionamento ou duplicidade',
      roleLabel: 'Automático',
      status: temRisco ? 'adjustment' : 'approved',
      statusLabel: temRisco ? 'Alerta' : 'Aprovado',
      shortHash: riscoElo?.hashAtual ? riscoElo.hashAtual.slice(0, 7) : undefined,
      sequencia: riscoElo?.sequencia,
      relatedSeqs: riskElos.map((e) => e.sequencia),
      relatedElos: riskElos.map((e) => ({
        sequencia: e.sequencia,
        shortHash: e.hashAtual.slice(0, 7),
      })),
    });
  }

  // 3. Etapas de Aprovação (preferindo etapasFluxo reais do pedido; fallback nos nós APPROVER)
  const approverRoles: string[] =
    Array.isArray(request.etapasFluxo) && request.etapasFluxo.length > 0
      ? request.etapasFluxo
      : nodes
          .filter((n) => n.type === 'APPROVER')
          .map((n) => n.config?.approverRole || 'GERENTE');

  const rolesList =
    approverRoles.length > 0
      ? approverRoles
      : [request.aprovadorEsperadoPapel || 'APROVADOR_N2'];

  const totalEtapas = Math.max(rolesList.length, request.totalEtapas ?? 1);
  const etapaAtualIdx = Math.max(0, (request.etapaAtual ?? 1) - 1);

  for (let i = 0; i < totalEtapas; i++) {
    const role = rolesList[i] ?? rolesList[rolesList.length - 1];
    const roleLabel = formatarPapel(role);
    const eloAprov = aprovacoesElos[i];

    let status: ActionsStageStatus = 'pending';
    let detailNote: string | undefined;
    let actorName: string | undefined;
    let timestamp: string | undefined;
    let shortHash: string | undefined;
    let sequencia: number | undefined;

    if (request.status === 'APROVADA') {
      status = 'approved';
      actorName = eloAprov?.authorId || request.aprovadoPorNome || roleLabel;
      timestamp = formatarDataCurta(eloAprov?.timestampUtc ?? request.dataAtualizacao);
      shortHash = eloAprov?.hashAtual ? eloAprov.hashAtual.slice(0, 7) : undefined;
      sequencia = eloAprov?.sequencia;
    } else if (request.status === 'REJEITADA') {
      if (i < etapaAtualIdx || eloAprov) {
        status = 'approved';
        actorName = eloAprov?.authorId;
        timestamp = formatarDataCurta(eloAprov?.timestampUtc);
        shortHash = eloAprov?.hashAtual ? eloAprov.hashAtual.slice(0, 7) : undefined;
        sequencia = eloAprov?.sequencia;
      } else if (i === etapaAtualIdx) {
        status = 'rejected';
        actorName = rejeicaoElo?.authorId || request.aprovadoPorNome || roleLabel;
        timestamp = formatarDataCurta(rejeicaoElo?.timestampUtc ?? request.dataAtualizacao);
        detailNote =
          (typeof rejeicaoElo?.payload?.['motivo'] === 'string'
            ? rejeicaoElo.payload['motivo']
            : undefined) ?? request.fluxoDestinado?.etapas?.[i]?.comentario;
        shortHash = rejeicaoElo?.hashAtual ? rejeicaoElo.hashAtual.slice(0, 7) : undefined;
        sequencia = rejeicaoElo?.sequencia;
      } else {
        status = 'pending';
      }
    } else if (request.status === 'EM_AJUSTE') {
      if (i < etapaAtualIdx || (eloAprov && !reenvioElo)) {
        status = 'approved';
        actorName = eloAprov?.authorId;
        timestamp = formatarDataCurta(eloAprov?.timestampUtc);
        shortHash = eloAprov?.hashAtual ? eloAprov.hashAtual.slice(0, 7) : undefined;
        sequencia = eloAprov?.sequencia;
      } else if (i === etapaAtualIdx) {
        status = 'adjustment';
        actorName = ajusteElo?.authorId || roleLabel;
        timestamp = formatarDataCurta(ajusteElo?.timestampUtc ?? request.dataAtualizacao);
        detailNote =
          (typeof ajusteElo?.payload?.['motivo'] === 'string'
            ? ajusteElo.payload['motivo']
            : undefined) ?? request.fluxoDestinado?.etapas?.[i]?.comentario;
        shortHash = ajusteElo?.hashAtual ? ajusteElo.hashAtual.slice(0, 7) : undefined;
        sequencia = ajusteElo?.sequencia;
      } else {
        status = 'pending';
      }
    } else {
      // PENDENTE
      if (i < etapaAtualIdx || (eloAprov && i < etapaAtualIdx)) {
        status = 'approved';
        actorName = eloAprov?.authorId;
        timestamp = formatarDataCurta(eloAprov?.timestampUtc);
        shortHash = eloAprov?.hashAtual ? eloAprov.hashAtual.slice(0, 7) : undefined;
        sequencia = eloAprov?.sequencia;
      } else if (i === etapaAtualIdx) {
        status = 'running';
        const quorumText =
          request.quorumFluxo === 'DUPLO' || request.quorumFluxo === 'UNANIME'
            ? ` · Quórum ${request.aprovacoesEtapaAtual?.length ?? 0}/2`
            : '';
        detailNote = `Aguardando decisão${quorumText}`;
        if (eloAprov) {
          actorName = eloAprov.authorId;
          timestamp = formatarDataCurta(eloAprov.timestampUtc);
          shortHash = eloAprov.hashAtual.slice(0, 7);
          sequencia = eloAprov.sequencia;
        }
      } else {
        status = 'pending';
      }
    }

    const stageElos: EloAuditoriaDto[] = [];
    if (eloAprov) stageElos.push(eloAprov);
    if (status === 'rejected' && rejeicaoElo) stageElos.push(rejeicaoElo);
    if (status === 'adjustment' && ajusteElo) stageElos.push(ajusteElo);
    const uniqueStageElos = Array.from(new Map(stageElos.map((e) => [e.sequencia, e])).values());

    stages.push({
      id: `stage-app-${i + 1}`,
      title: totalEtapas > 1 ? `Aprovação ${i + 1} · ${roleLabel}` : `Aprovação · ${roleLabel}`,
      subtitle:
        request.quorumFluxo && request.quorumFluxo !== 'UNICO'
          ? `Quórum ${request.quorumFluxo.toLowerCase()}`
          : `Alçada ${roleLabel}`,
      roleLabel,
      status,
      statusLabel: STATUS_LABELS[status],
      actorName,
      timestamp,
      detailNote,
      shortHash,
      sequencia,
      relatedSeqs: uniqueStageElos.map((e) => e.sequencia),
      relatedElos: uniqueStageElos.map((e) => ({
        sequencia: e.sequencia,
        shortHash: e.hashAtual.slice(0, 7),
      })),
    });
  }

  // 4. Etapa final: Selo SHA-256 / Encerramento
  const finalStatus: ActionsStageStatus =
    request.status === 'APROVADA'
      ? 'approved'
      : request.status === 'REJEITADA'
        ? 'rejected'
        : 'pending';
  const lastElo = orderedElos[orderedElos.length - 1];
  const terminalElos =
    (finalStatus === 'approved' || finalStatus === 'rejected') && lastElo ? [lastElo] : [];

  stages.push({
    id: 'stage-terminal',
    title: 'Encerramento e trilha de auditoria protegida',
    subtitle:
      finalStatus === 'approved'
        ? 'Liberado e selado na trilha imutável'
        : finalStatus === 'rejected'
          ? 'Encerrado como reprovado na trilha'
          : 'Aguardando conclusão das aprovações',
    roleLabel: 'Auditoria',
    status: finalStatus,
    statusLabel:
      finalStatus === 'approved'
        ? 'Aprovado'
        : finalStatus === 'rejected'
          ? 'Reprovado'
          : 'Pendente',
    shortHash: terminalElos[0]?.hashAtual.slice(0, 7),
    sequencia: terminalElos[0]?.sequencia,
    relatedSeqs: terminalElos.map((e) => e.sequencia),
    relatedElos: terminalElos.map((e) => ({
      sequencia: e.sequencia,
      shortHash: e.hashAtual.slice(0, 7),
    })),
  });

  return stages;
}

function colorForNodeType(type?: string): string {
  switch (type) {
    case 'TRIGGER':
      return '#644ef3';
    case 'CONDITION_VALUE':
      return '#0284c7';
    case 'APPROVER':
      return 'var(--color-primary-dark)';
    case 'RISK_CHECK':
      return '#d97706';
    case 'SLA_TIMER':
      return '#0891b2';
    case 'TERMINAL':
      return '#16a34a';
    default:
      return '#644ef3';
  }
}

function buildBlueprintStages(nodes: readonly WorkflowNode[]): ActionsPipelineStage[] {
  if (!nodes || nodes.length === 0) return [];
  return nodes
    .filter((n) => n.type !== 'CONDITION_VALUE')
    .map((n) => ({
      id: n.id,
      title: n.title,
      subtitle: n.subtitle,
      roleLabel: n.config?.approverRole ? formatarPapel(n.config.approverRole) : n.tag,
      status: 'blueprint' as const,
      statusLabel: n.tag || 'Configurado',
      accentColor: n.tagColor || colorForNodeType(n.type),
      nodeType: n.type,
      relatedSeqs: [],
      relatedElos: [],
    }));
}

@Component({
  selector: 'app-workflow-actions-pipeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './workflow-actions-pipeline.component.html',
  styleUrl: './workflow-actions-pipeline.component.scss',
})
export class WorkflowActionsPipelineComponent {
  readonly nodes = input<readonly WorkflowNode[]>([]);
  readonly request = input<RequestItem | null>(null);
  readonly elos = input<readonly EloAuditoriaDto[]>([]);
  readonly flowTitle = input<string>('Esteira de Aprovação');
  readonly showHeader = input<boolean>(true);
  readonly selectedStageId = input<string | null>(null);
  readonly stageSelect = output<ActionsPipelineStage | null>();

  readonly stages = computed(() =>
    montarEtapasPipelineActions(this.nodes(), this.request(), this.elos()),
  );

  readonly zoom = signal(1);
  readonly panX = signal(0);
  readonly panY = signal(0);
  readonly isPanning = signal(false);

  private dragStartX = 0;
  private dragStartY = 0;
  private originPanX = 0;
  private originPanY = 0;
  private didDrag = false;

  zoomIn(): void {
    this.zoom.update((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))));
  }

  zoomOut(): void {
    this.zoom.update((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
  }

  resetViewport(): void {
    this.zoom.set(1);
    this.panX.set(0);
    this.panY.set(0);
  }

  onCanvasMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    this.isPanning.set(true);
    this.didDrag = false;
    this.dragStartX = event.clientX;
    this.dragStartY = event.clientY;
    this.originPanX = this.panX();
    this.originPanY = this.panY();
  }

  onCanvasMouseMove(event: MouseEvent): void {
    if (!this.isPanning()) return;
    const dx = event.clientX - this.dragStartX;
    const dy = event.clientY - this.dragStartY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      this.didDrag = true;
    }
    this.panX.set(this.originPanX + dx);
    this.panY.set(this.originPanY + dy);
  }

  onCanvasMouseUp(): void {
    this.isPanning.set(false);
  }

  onWheelZoom(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) {
      this.zoomIn();
    } else {
      this.zoomOut();
    }
  }

  onStageClick(stage: ActionsPipelineStage): void {
    if (this.didDrag) {
      this.didDrag = false;
      return;
    }
    if (this.selectedStageId() === stage.id) {
      this.stageSelect.emit(null);
      return;
    }
    this.stageSelect.emit(stage);
  }

  readonly overallBadge = computed<{ label: string; kind: ActionsStageStatus }>(() => {
    const req = this.request();
    if (!req) return { label: 'Visualização estática do fluxo', kind: 'blueprint' };
    switch (req.status) {
      case 'APROVADA':
        return { label: 'Aprovado', kind: 'approved' };
      case 'REJEITADA':
        return { label: 'Reprovado', kind: 'rejected' };
      case 'EM_AJUSTE':
        return { label: 'Em ajuste', kind: 'adjustment' };
      default:
        return { label: 'Em análise', kind: 'running' };
    }
  });

  stageAccentColor(stage: ActionsPipelineStage): string {
    if (stage.accentColor) return stage.accentColor;
    switch (stage.status) {
      case 'approved':
        return '#16a34a';
      case 'rejected':
        return '#dc2626';
      case 'adjustment':
        return '#d97706';
      case 'running':
        return '#2563eb';
      case 'pending':
        return '#94a3b8';
      default:
        return '#644ef3';
    }
  }

  iconForStatus(status: ActionsStageStatus): string {
    switch (status) {
      case 'approved':
        return 'check';
      case 'rejected':
        return 'close';
      case 'adjustment':
        return 'restart_alt';
      case 'running':
        return 'hourglass_top';
      case 'pending':
        return 'radio_button_unchecked';
      case 'blueprint':
        return 'account_tree';
    }
  }
}
