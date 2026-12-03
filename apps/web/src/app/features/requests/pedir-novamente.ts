import type { RequestItem } from './requests.models';

/** Mesma janela que a API usa para o fracionamento (RF05, `riscos.service.ts`). */
export const JANELA_DE_FRACIONAMENTO_DIAS = 30;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Status em que o pedido pode ser repetido: o anterior já terminou. */
const STATUS_QUE_PODEM_SER_REPETIDOS = new Set(['APROVADA', 'REJEITADA']);

export interface PedidoRepetido {
  titulo: string;
  centroCustoId: string;
  categoria: string;
  /** Mostrada só como referência; o novo pedido começa com a justificativa em branco. */
  justificativaAnterior: string;
  codigoAnterior: string;
}

export interface JanelaDeFracionamento {
  quantidade: number;
  soma: number;
}

/** "Pedir novamente" é do autor, e só depois que o pedido anterior terminou (#202). */
export function podePedirNovamente(
  pedido: Pick<RequestItem, 'status' | 'solicitante'> | null | undefined,
  usuarioId: string | null | undefined,
): boolean {
  return (
    !!pedido &&
    !!usuarioId &&
    STATUS_QUE_PODEM_SER_REPETIDOS.has(pedido.status) &&
    pedido.solicitante?.id === usuarioId
  );
}

/** A API não tem título: o formulário grava "Título — justificativa" (`requests.service.ts`). */
const SEPARADOR_DO_TITULO = ' — ';

/**
 * Copia o que se repete (título, centro de custo e categoria). Valor e justificativa ficam em
 * branco de propósito: são o que muda de um mês para o outro e o que o aprovador lê.
 */
export function montarPedidoRepetido(
  pedido: Pick<RequestItem, 'titulo' | 'centroCustoId' | 'categoria' | 'descricao' | 'codigo'>,
): PedidoRepetido {
  const descricao = (pedido.descricao ?? '').trim();
  const corte = descricao.indexOf(SEPARADOR_DO_TITULO);
  let titulo: string;
  let justificativaAnterior: string;
  if (corte > 0) {
    titulo = descricao.slice(0, corte).trim();
    justificativaAnterior = descricao.slice(corte + SEPARADOR_DO_TITULO.length).trim();
  } else {
    // Sem título gravado, o mapper usa o começo da justificativa como título: não vale copiar.
    const resumo = (pedido.titulo ?? '').replace(/…$/, '').trim();
    titulo = resumo && !descricao.startsWith(resumo) ? resumo : '';
    justificativaAnterior = descricao;
  }
  return {
    titulo,
    centroCustoId: pedido.centroCustoId ?? '',
    categoria: pedido.categoria ?? '',
    justificativaAnterior,
    codigoAnterior: pedido.codigo ?? '',
  };
}

/**
 * Pedidos no mesmo centro de custo e categoria nos últimos 30 dias, como a API soma para o
 * fracionamento: de qualquer autor do tenant, sem os rejeitados. É só um aviso; quem decide é
 * a API, ao receber o pedido.
 */
export function janelaDeFracionamento(
  pedidos: readonly Pick<RequestItem, 'centroCustoId' | 'categoria' | 'status' | 'valor' | 'dataCriacao'>[],
  centroCustoId: string,
  categoria: string,
  agora: Date = new Date(),
): JanelaDeFracionamento {
  const agoraMs = agora.getTime();
  const inicio = agoraMs - JANELA_DE_FRACIONAMENTO_DIAS * MS_POR_DIA;
  const cc = normalizar(centroCustoId);
  const cat = normalizar(categoria);
  let quantidade = 0;
  let centavos = 0;
  for (const pedido of pedidos) {
    if (pedido.status === 'REJEITADA') continue;
    if (normalizar(pedido.centroCustoId) !== cc || normalizar(pedido.categoria) !== cat) continue;
    const criadoEm = Date.parse(pedido.dataCriacao);
    if (Number.isNaN(criadoEm) || criadoEm < inicio || criadoEm > agoraMs) continue;
    quantidade += 1;
    centavos += Math.round((pedido.valor ?? 0) * 100);
  }
  return { quantidade, soma: centavos / 100 };
}

function normalizar(texto: string | null | undefined): string {
  return (texto ?? '').trim().toUpperCase();
}
