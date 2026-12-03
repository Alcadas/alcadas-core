import { previaDeAprovadores } from '@alcadas-core/models';
import type { ResultadoAvaliacaoFluxo } from '../limits/services/limits-workflow.utils';

/** O que o solicitante vê, antes de enviar, sobre quem vai aprovar o pedido (#179). */
export interface PreviaDeAprovacao {
  /** Quem aprova, na ordem (ex.: `['Gerência', 'Diretoria']`). */
  aprovadores: string[];
  /** O valor passa do teto da regra da categoria: a API devolve o pedido para ajuste. */
  acimaDoTeto: boolean;
  teto?: number;
  fluxoNome: string;
  quorum?: 'UNICO' | 'DUPLO' | 'UNANIME';
  slaHoras?: number | null;
}

/**
 * Monta a prévia a partir da avaliação de fluxo que a tela já faz. Quando o fluxo tem nós
 * configurados, usa os aprovadores reais da faixa; caso contrário usa `previaDeAprovadores`.
 */
export function montarPreviaDeAprovacao(
  valor: number | null | undefined,
  avaliacao: Pick<
    ResultadoAvaliacaoFluxo,
    'aprovado' | 'fluxoNome' | 'tetoMaximo' | 'etapasDaRegra' | 'aprovadoresNomes' | 'quorum' | 'slaHoras'
  >,
): PreviaDeAprovacao | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return null;
  const aprovadores =
    avaliacao.aprovadoresNomes && avaliacao.aprovadoresNomes.length > 0
      ? avaliacao.aprovadoresNomes
      : previaDeAprovadores(valor, avaliacao.etapasDaRegra);
  return {
    aprovadores,
    acimaDoTeto: !avaliacao.aprovado,
    teto: avaliacao.tetoMaximo,
    fluxoNome: avaliacao.fluxoNome,
    quorum: avaliacao.quorum,
    slaHoras: avaliacao.slaHoras ?? null,
  };
}
