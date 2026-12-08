import { EloAuditoriaDto } from '@alcadas-core/models';

export type TrailLane = 0 | 1 | 2;
export type TrailBranchKind = 'main' | 'adjust' | 'risk';

export interface TrailGraphNode {
  sequencia: number;
  tipoEvento: string;
  title: string;
  description: string;
  authorLabel: string;
  authorRoleLabel: string;
  authorInitials: string;
  timestampUtc: string;
  relativeTime: string;
  formattedDate: string;
  lane: TrailLane;
  branchKind: TrailBranchKind;
  color: string;
  cx: number;
  isHead: boolean;
  isFirst: boolean;
  isLast: boolean;
  /** Pista do nó imediatamente acima na lista (mais recente). */
  prevLane: TrailLane | null;
  /** Pista do nó imediatamente abaixo na lista (mais antigo). */
  nextLane: TrailLane | null;
  /** Indica se a linha principal azul passa por esta linha. */
  showMainTrunkTop: boolean;
  showMainTrunkBottom: boolean;
  hashAtual: string;
  hashAnterior: string;
  shortHash: string;
  metaSummary: string;
  metaAccent?: 'positive' | 'negative' | 'warning' | 'neutral';
  payloadJson: string;
}

const LANE_COLORS: Record<TrailBranchKind, string> = {
  main: '#2563EB',
  adjust: '#EA580C',
  risk: '#EF4444',
};

const EVENTOS_AJUSTE = new Set(['PEDIDO_AJUSTE']);
const EVENTOS_RISCO = new Set([
  'BLOQUEIO_FRACIONAMENTO',
  'ALERTA_DUPLICIDADE',
  'BLOQUEIO_SOD',
  'REJEICAO',
]);

const ROTULOS_PAPEL: Record<string, string> = {
  SOLICITANTE: 'Solicitante',
  APROVADOR_N1: 'Coordenação (N1)',
  APROVADOR_N2: 'Gerência (N2)',
  DIRETOR_CFO: 'Diretoria / CFO',
  AUDITOR: 'Auditoria',
  ADMIN: 'Administrador',
  SUPER_USER: 'Super Admin',
};

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataCurta = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function rotuloPapelTrilha(role?: string | null): string {
  if (!role) return 'Sistema';
  return ROTULOS_PAPEL[role.toUpperCase()] ?? role;
}

export function tempoRelativoPtBr(iso: string, agoraMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((agoraMs - ts) / 1000));
  if (diffSec < 60) return 'agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH} ${diffH === 1 ? 'hora' : 'horas'}`;
  const diffD = Math.floor(diffH / 24);
  if (diffD === 1) return 'ontem';
  if (diffD < 30) return `há ${diffD} dias`;
  return dataCurta.format(new Date(ts));
}

function classificarRamo(tipoEvento: string): { lane: TrailLane; branchKind: TrailBranchKind } {
  if (EVENTOS_AJUSTE.has(tipoEvento)) {
    return { lane: 1, branchKind: 'adjust' };
  }
  if (EVENTOS_RISCO.has(tipoEvento)) {
    return { lane: 2, branchKind: 'risk' };
  }
  return { lane: 0, branchKind: 'main' };
}

function textoPayload(payload: Record<string, unknown>, chave: string): string | null {
  const val = payload?.[chave];
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

function numeroPayload(payload: Record<string, unknown>, chave: string): number | null {
  const val = payload?.[chave];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function tituloDoEvento(elo: EloAuditoriaDto): string {
  const p = elo.payload ?? {};
  switch (elo.tipoEvento) {
    case 'CRIACAO_SOLICITACAO':
      return 'Solicitação criada e registrada na esteira';
    case 'APROVACAO': {
      const quorumParcial = textoPayload(p, 'quorumParcial');
      if (quorumParcial) {
        return `Assinatura parcial registrada (${quorumParcial})`;
      }
      if (p['avancoFluxo'] === true && numeroPayload(p, 'proximaEtapa')) {
        return `Etapa ${numeroPayload(p, 'etapaAprovada') ?? ''} aprovada · avançou para etapa ${numeroPayload(p, 'proximaEtapa')}`;
      }
      return 'Solicitação aprovada na esteira';
    }
    case 'PEDIDO_AJUSTE':
      return 'Devolvida para ajuste pelo aprovador';
    case 'REENVIO_SOLICITACAO':
      return 'Solicitação ajustada e reenviada para análise';
    case 'REJEICAO':
      return p['desistencia'] === true
        ? 'Solicitação cancelada pelo autor'
        : 'Solicitação recusada pelo aprovador';
    case 'DELEGACAO_CRIADA':
      return 'Delegação temporária ativada';
    case 'DELEGACAO_EXPIRADA':
      return 'Delegação temporária encerrada';
    case 'BLOQUEIO_FRACIONAMENTO':
      return 'Bloqueio preventivo: suspeita de fracionamento (30d)';
    case 'ALERTA_DUPLICIDADE':
      return 'Alerta preventivo: possível duplicidade (7d)';
    case 'BLOQUEIO_SOD':
      return 'Bloqueio de Segregação de Funções (SoD)';
    default:
      return String(elo.tipoEvento).replace(/_/g, ' ').toLowerCase();
  }
}

function descricaoDoEvento(elo: EloAuditoriaDto): string {
  const p = elo.payload ?? {};
  const motivo = textoPayload(p, 'motivo') ?? textoPayload(p, 'observacao');
  if (motivo) return motivo;

  const valor = numeroPayload(p, 'valor') ?? numeroPayload(p, 'valorSolicitacao');
  const soma30 = numeroPayload(p, 'somaJanela30Dias') ?? numeroPayload(p, 'somaAcumulada30Dias');
  if (elo.tipoEvento === 'BLOQUEIO_FRACIONAMENTO' && soma30 !== null) {
    return `Acumulado na janela móvel de 30 dias atingiu ${moeda.format(soma30)}.`;
  }
  if (elo.tipoEvento === 'CRIACAO_SOLICITACAO' && valor !== null) {
    return `Pedido submetido no valor de ${moeda.format(valor)} com o primeiro registro na trilha de auditoria protegida.`;
  }
  if (elo.tipoEvento === 'APROVACAO') {
    if (p['aguardandoSegundoAprovador'] === true) {
      return 'Primeira assinatura gravada em quórum duplo; aguardando um segundo aprovador distinto.';
    }
    if (p['avancoFluxo'] === true) {
      const prox = textoPayload(p, 'aprovadorEsperadoPapel');
      return prox
        ? `Encaminhada automaticamente para ${rotuloPapelTrilha(prox)}.`
        : 'Encaminhada para a próxima etapa da alçada.';
    }
    return 'Aprovação homologada e gravada sem possibilidade de alteração.';
  }
  if (elo.tipoEvento === 'REENVIO_SOLICITACAO' && valor !== null) {
    return `Pedido reenviado com valor de ${moeda.format(valor)} reiniciando a fila de aprovação.`;
  }
  return `Evento ${elo.tipoEvento} registrado por ${rotuloPapelTrilha(elo.authorRole)}.`;
}

function resumoMeta(elo: EloAuditoriaDto): {
  text: string;
  accent: 'positive' | 'negative' | 'warning' | 'neutral';
} {
  const p = elo.payload ?? {};
  const valor = numeroPayload(p, 'valor') ?? numeroPayload(p, 'valorSolicitacao');
  const valorTxt = valor !== null ? ` · ${moeda.format(valor)}` : '';
  const hashCurto = (elo.hashAtual || '').slice(0, 8);

  if (elo.tipoEvento === 'APROVACAO') {
    return { text: `Elo #${elo.sequencia}${valorTxt} · ${hashCurto}`, accent: 'positive' };
  }
  if (EVENTOS_AJUSTE.has(elo.tipoEvento)) {
    return { text: `Elo #${elo.sequencia} · Ajuste solicitado · ${hashCurto}`, accent: 'warning' };
  }
  if (EVENTOS_RISCO.has(elo.tipoEvento)) {
    return { text: `Elo #${elo.sequencia} · Alerta/Bloqueio · ${hashCurto}`, accent: 'negative' };
  }
  return { text: `Elo #${elo.sequencia}${valorTxt} · ${hashCurto}`, accent: 'neutral' };
}

function iniciais(texto: string): string {
  const limpo = texto.replace(/[^a-zA-ZÀ-ÿ0-9\s]/g, ' ').trim();
  const partes = limpo.split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'SY';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

/**
 * Converte elos SHA-256 em nós ordenados do mais recente ao mais antigo,
 * com geometria de pistas (principal azul, ajuste laranja, risco/recusa vermelha).
 */
export function construirGrafoTrilha(
  elos: readonly EloAuditoriaDto[],
  agoraMs = Date.now(),
): TrailGraphNode[] {
  if (!Array.isArray(elos) || elos.length === 0) return [];

  const ordenados = [...elos].sort((a, b) => b.sequencia - a.sequencia);
  const classificados = ordenados.map((elo) => ({
    elo,
    ...classificarRamo(elo.tipoEvento),
  }));

  return classificados.map((item, idx) => {
    const { elo, lane, branchKind } = item;
    const prevLane = idx > 0 ? classificados[idx - 1].lane : null;
    const nextLane = idx < classificados.length - 1 ? classificados[idx + 1].lane : null;
    const isFirst = idx === 0;
    const isLast = idx === classificados.length - 1;
    const roleLabel = rotuloPapelTrilha(
      elo.authorRole ?? (elo.tipoEvento === 'CRIACAO_SOLICITACAO' ? 'SOLICITANTE' : undefined),
    );
    const authorLabel = elo.authorId?.trim() || roleLabel;
    const meta = resumoMeta(elo);
    const dataObj = new Date(elo.timestampUtc);
    const formattedDate = Number.isNaN(dataObj.getTime())
      ? elo.timestampUtc
      : dataCurta.format(dataObj);

    return {
      sequencia: elo.sequencia,
      tipoEvento: elo.tipoEvento,
      title: tituloDoEvento(elo),
      description: descricaoDoEvento(elo),
      authorLabel,
      authorRoleLabel: roleLabel,
      authorInitials: iniciais(authorLabel),
      timestampUtc: elo.timestampUtc,
      relativeTime: tempoRelativoPtBr(elo.timestampUtc, agoraMs),
      formattedDate,
      lane,
      branchKind,
      color: LANE_COLORS[branchKind],
      cx: lane === 0 ? 14 : 28,
      isHead: isFirst,
      isFirst,
      isLast,
      prevLane,
      nextLane,
      showMainTrunkTop: !isFirst,
      showMainTrunkBottom: !isLast,
      hashAtual: elo.hashAtual || '',
      hashAnterior: elo.hashAnterior || '',
      shortHash: (elo.hashAtual || '').slice(0, 10),
      metaSummary: meta.text,
      metaAccent: meta.accent,
      payloadJson: JSON.stringify(elo.payload ?? {}, null, 2),
    };
  });
}
