import { CATEGORIAS_SOLICITACAO } from './categorias';

/**
 * Associação categoria → fluxo de aprovação (#119 · RF01, RF02, RF05).
 *
 * A categoria escolhida na solicitação decide qual fluxo ativo se aplica:
 * 1. Fluxos com status `ACTIVE` cuja categoria é a mesma da solicitação.
 * 2. Se houver mais de um, vale o que também atende ao centro de custo informado.
 * 3. Se nenhum fluxo ativo estiver ligado à categoria, a solicitação **não é bloqueada**:
 *    segue a esteira padrão por faixas de alçada (N1/N2/N3), identificada como `PADRAO`.
 *
 * A mesma regra roda na API (decisão oficial) e no frontend (pré-visualização),
 * para que a tela mostre exatamente o fluxo que a API vai aplicar.
 */
export type OrigemFluxo = 'CATEGORIA' | 'PADRAO';

/** Valor sentinela para fluxos válidos para todos os departamentos. */
export const DEPARTAMENTO_TODOS = 'TODOS';

/** Campos mínimos de um fluxo persistido em `workflows` (o mesmo formato do construtor de regras). */
export interface FluxoCategorizavel {
  id?: unknown;
  status?: unknown;
  category?: unknown;
  department?: unknown;
}

export interface ResultadoResolucaoFluxo<T> {
  fluxo: T | null;
  origem: OrigemFluxo;
}

/** Rótulos antigos do construtor de fluxos, anteriores ao catálogo único de categorias. */
const ALIASES_LEGADOS: Record<string, string> = {
  'equipamentos & hardware': 'EQUIPAMENTOS',
  'hardware & equipamentos': 'EQUIPAMENTOS',
  'servicos & terceirizacao': 'SERVICOS_TERCEIROS',
};

function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Converte a categoria gravada em um fluxo (id do catálogo, rótulo ou rótulo legado)
 * para o id do catálogo de categorias. Devolve `null` quando não corresponde a nenhuma.
 */
export function normalizarCategoriaFluxo(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return null;
  const texto = normalizarTexto(valor);
  const categoria = CATEGORIAS_SOLICITACAO.find(
    (c) => normalizarTexto(c.id) === texto || normalizarTexto(c.label) === texto,
  );
  return categoria?.id ?? ALIASES_LEGADOS[texto] ?? null;
}

/** Verifica se o valor representa "Todos os departamentos". */
export function ehDepartamentoTodos(valor: unknown): boolean {
  if (typeof valor !== 'string' || !valor.trim()) return false;
  const texto = normalizarTexto(valor);
  return (
    texto === 'todos' ||
    texto === 'todos os departamentos' ||
    texto === 'todas as areas' ||
    texto === 'global'
  );
}

/** Normaliza o nome de departamento para comparação (ou devolve `TODOS` / `null`). */
export function normalizarDepartamentoFluxo(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return null;
  if (ehDepartamentoTodos(valor)) return DEPARTAMENTO_TODOS;
  return normalizarTexto(valor);
}

/**
 * Escolhe o fluxo ativo da categoria da solicitação.
 *
 * Prioridade quando `departamento` é informado:
 * 1. Fluxo ativo da mesma categoria + mesmo departamento;
 * 2. Fluxo ativo da mesma categoria para "Todos os departamentos" (`TODOS`) ou sem departamento fixo;
 * 3. Sem correspondência → esteira padrão (`PADRAO`), sem bloquear o pedido.
 *
 * `atendeCentroCusto` desempata quando há mais de um candidato no mesmo nível.
 */
export function resolverFluxoPorCategoria<T extends FluxoCategorizavel>(
  fluxos: readonly T[],
  categoriaId: string | null | undefined,
  atendeCentroCusto?: (fluxo: T) => boolean,
  departamento?: string | null,
): ResultadoResolucaoFluxo<T> {
  const categoria = normalizarCategoriaFluxo(categoriaId);
  if (!categoria) return { fluxo: null, origem: 'PADRAO' };

  const candidatos = fluxos.filter(
    (f) => f.status === 'ACTIVE' && normalizarCategoriaFluxo(f.category) === categoria,
  );
  if (candidatos.length === 0) return { fluxo: null, origem: 'PADRAO' };

  const deptNorm = normalizarDepartamentoFluxo(departamento);
  if (deptNorm && deptNorm !== DEPARTAMENTO_TODOS) {
    const doDepartamento = candidatos.filter(
      (f) => normalizarDepartamentoFluxo(f.department) === deptNorm,
    );
    if (doDepartamento.length > 0) {
      const preferido = atendeCentroCusto
        ? doDepartamento.find((f) => atendeCentroCusto(f))
        : undefined;
      return { fluxo: preferido ?? doDepartamento[0], origem: 'CATEGORIA' };
    }

    const globais = candidatos.filter((f) => {
      const depFluxo = normalizarDepartamentoFluxo(f.department);
      return depFluxo === DEPARTAMENTO_TODOS || depFluxo === null;
    });
    if (globais.length > 0) {
      const preferido = atendeCentroCusto ? globais.find((f) => atendeCentroCusto(f)) : undefined;
      return { fluxo: preferido ?? globais[0], origem: 'CATEGORIA' };
    }

    const porCentro = atendeCentroCusto ? candidatos.find((f) => atendeCentroCusto(f)) : undefined;
    if (porCentro) {
      return { fluxo: porCentro, origem: 'CATEGORIA' };
    }

    return { fluxo: null, origem: 'PADRAO' };
  }

  const preferido = atendeCentroCusto ? candidatos.find((f) => atendeCentroCusto(f)) : undefined;
  return { fluxo: preferido ?? candidatos[0], origem: 'CATEGORIA' };
}

/** Texto curto que a interface mostra para explicar de onde veio o fluxo. */
export function descreverOrigemFluxo(origem: OrigemFluxo, categoriaId?: string | null): string {
  const rotulo =
    CATEGORIAS_SOLICITACAO.find((c) => c.id === normalizarCategoriaFluxo(categoriaId))?.label ??
    'esta categoria';
  return origem === 'CATEGORIA'
    ? `Regra da categoria ${rotulo}`
    : `Fluxo padrão: ${rotulo} não tem regra ativa`;
}

/** Quem aprova em cada rodada da esteira, na ordem em que a API chama os níveis (N1, N2 e N3). */
export const NOMES_ETAPAS_APROVACAO: readonly string[] = Object.freeze([
  'Coordenação',
  'Gerência',
  'Diretoria / CFO',
]);

/**
 * Quantas aprovações a faixa de valor pede: até R$ 1.000 → 1, até R$ 5.000 → 2, acima → 3.
 * Vale para a esteira padrão e também dentro da regra da categoria (#194).
 */
export function etapasPelaFaixaDeValor(valor: number): number {
  return valor > 5000 ? 3 : valor > 1000 ? 2 : 1;
}

/** Quantas etapas a regra declara em `steps` (fluxos sem nós). `null` quando não declara. */
export function etapasDaRegra(fluxo: { steps?: unknown } | null | undefined): number | null {
  return Array.isArray(fluxo?.steps) && fluxo.steps.length > 0 ? fluxo.steps.length : null;
}

/**
 * Total de aprovações de um fluxo de categoria **sem nós** (dados antigos, só com `steps`).
 *
 * A categoria muda o fluxo, mas não anula a faixa de valor: a regra só pode pedir menos
 * aprovações que a faixa, nunca mais. Antes do #194 valia `steps.length` para qualquer valor,
 * e um pedido de R$ 50 passava por 3 ou 4 aprovações.
 */
export function totalEtapasDaRegraSemNos(valor: number, etapasDaRegra?: number | null): number {
  const pelaFaixa = etapasPelaFaixaDeValor(valor);
  return typeof etapasDaRegra === 'number' && etapasDaRegra >= 1
    ? Math.min(pelaFaixa, etapasDaRegra)
    : pelaFaixa;
}

/**
 * Prévia de quem vai aprovar o pedido, para avisar o solicitante antes do envio.
 *
 * Espelha o que a API grava em `totalEtapas` quando o fluxo não tem nós
 * (`SolicitacoesService.avaliarFluxoCompativel` e `DecisoesService`): a faixa de valor, limitada
 * pelas etapas da regra da categoria (`totalEtapasDaRegraSemNos`). A Diretoria/CFO encerra o
 * fluxo, então são no máximo 3 aprovações. Fluxos com nós usam `aplicarFluxo`.
 */
export function previaDeAprovadores(valor: number, etapasDaRegra?: number | null): string[] {
  const total = totalEtapasDaRegraSemNos(valor, etapasDaRegra);
  return NOMES_ETAPAS_APROVACAO.slice(0, Math.min(total, NOMES_ETAPAS_APROVACAO.length));
}
