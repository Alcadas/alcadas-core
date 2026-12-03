import type { RequestItem } from '../../../requests/requests.models';
import { montarProgresso, tempoParado } from '../../../../shared/components/progresso-aprovacao/progresso-aprovacao';

/** Um pedido como aparece no painel do solicitante (#200). */
export interface PedidoDoPainel {
  id: string;
  codigo: string;
  titulo: string;
  valor: number;
  statusLabel: string;
  aprovado: boolean;
  /** Em ajuste: o que o aprovador pediu, quando a lista traz o motivo. */
  motivo: string | null;
  /** Em análise: "Aprovação 1 de 3 · Coordenação". */
  comQuem: string | null;
  /** Há quanto tempo está parado na situação atual ("há 2 dias"). */
  parado: string | null;
}

export interface PainelDoSolicitante {
  precisaDeVoce: PedidoDoPainel[];
  emAnalise: PedidoDoPainel[];
  concluidos: PedidoDoPainel[];
}

/** Quantos pedidos concluídos o painel mostra. */
export const LIMITE_CONCLUIDOS = 5;

function paraOPainel(req: RequestItem, agora: Date): PedidoDoPainel {
  const progresso = montarProgresso(req.fluxoDestinado, req.status);
  const atual = progresso.etapas.find((e) => e.atual);
  return {
    id: req.id,
    codigo: req.codigo,
    titulo: req.titulo || req.descricao,
    valor: req.valor,
    statusLabel: req.statusLabel,
    aprovado: req.status === 'APROVADA',
    motivo: req.status === 'EM_AJUSTE' ? req.alertaRisco?.trim() || null : null,
    comQuem:
      req.status === 'PENDENTE'
        ? atual
          ? `${progresso.resumo} · ${atual.papel}`
          : progresso.resumo
        : null,
    parado: tempoParado(req.dataAtualizacao || req.dataCriacao, agora),
  };
}

function maisRecentePrimeiro(a: RequestItem, b: RequestItem): number {
  return (b.dataAtualizacao || b.dataCriacao).localeCompare(a.dataAtualizacao || a.dataCriacao);
}

/**
 * Separa os pedidos do solicitante nos três blocos do painel (#200). Só entram os pedidos dele:
 * a API já filtra pelo autor, e o filtro aqui protege contra a lista em cache de outro usuário.
 */
export function montarPainel(
  pedidos: readonly RequestItem[],
  usuarioId: string | null | undefined,
  agora: Date = new Date(),
): PainelDoSolicitante {
  const meus = usuarioId ? pedidos.filter((p) => p.solicitante?.id === usuarioId) : [...pedidos];
  const ordenados = [...meus].sort(maisRecentePrimeiro);
  return {
    precisaDeVoce: ordenados.filter((p) => p.status === 'EM_AJUSTE').map((p) => paraOPainel(p, agora)),
    emAnalise: ordenados.filter((p) => p.status === 'PENDENTE').map((p) => paraOPainel(p, agora)),
    concluidos: ordenados
      .filter((p) => p.status === 'APROVADA' || p.status === 'REJEITADA')
      .slice(0, LIMITE_CONCLUIDOS)
      .map((p) => paraOPainel(p, agora)),
  };
}
