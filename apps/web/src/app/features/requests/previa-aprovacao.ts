import { previaDeAprovadores } from '@alcadas-core/models';
import type { ResultadoAvaliacaoFluxo } from '../limits/services/limits-workflow.utils';

/** O que o solicitante vê, antes de enviar, sobre quem vai aprovar o pedido (#179). */
export interface PreviaDeAprovacao {
  /** Quem aprova, na ordem (ex.: `['Coordenação', 'Gerência']`). */
  aprovadores: string[];
  /** O valor passa do teto da regra da categoria: a API devolve o pedido para ajuste. */
  acimaDoTeto: boolean;
  teto?: number;
  fluxoNome: string;
}

/**
 * Monta a prévia a partir da avaliação de fluxo que a tela já faz. A contagem de aprovadores vem da
 * lib compartilhada, a mesma que a API usa para definir `totalEtapas`; a tela só informa, quem
 * decide é a API.
 */
export function montarPreviaDeAprovacao(
  valor: number | null | undefined,
  avaliacao: Pick<ResultadoAvaliacaoFluxo, 'aprovado' | 'fluxoNome' | 'tetoMaximo' | 'etapasDaRegra'>,
): PreviaDeAprovacao | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return null;
  return {
    aprovadores: previaDeAprovadores(valor, avaliacao.etapasDaRegra),
    acimaDoTeto: !avaliacao.aprovado,
    teto: avaliacao.tetoMaximo,
    fluxoNome: avaliacao.fluxoNome,
  };
}
