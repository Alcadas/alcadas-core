import {
  CategoriaRegraAlcada,
  FaixaRegraAlcada,
  ModeloRegraAlcada,
  QuorumRegra,
} from '@alcadas-core/models';
import { RuleTemplateItem } from '../../limits.models';

/**
 * Galeria de modelos de regras (#121).
 *
 * Converte os modelos de regra (`ModeloRegraAlcada`) em cartões curtos e legíveis para a
 * aba "Modelos" de /alcadas/regras. A ideia do redesign é: menos texto, fonte maior e as
 * faixas de valor visíveis já no cartão ("Até R$ 500 → Coordenação"), deixando os detalhes
 * completos para o passo de configuração do wizard.
 *
 * Tudo aqui é puro (sem Angular) para ser fácil de testar e reaproveitar.
 */

/** Aba da galeria: modelos oficiais do produto ou modelos criados pela organização. */
export type AbaGaleria = 'alcadas' | 'meus';

/** Filtro de categoria da galeria (`'TODOS'` mostra todas). */
export type FiltroCategoria = CategoriaRegraAlcada | 'TODOS';

/** Uma linha da miniatura do cartão: faixa de valor e quem aprova. */
export interface FaixaCartao {
  rotulo: string;
  aprovador: string;
}

/** Dados prontos para renderizar um cartão da galeria. */
export interface CartaoModelo {
  id: string;
  titulo: string;
  resumo: string;
  icone: string;
  categoria: CategoriaRegraAlcada;
  faixas: FaixaCartao[];
  respostaHoras: number;
  aprovadores: string;
  /** Modelo usado para pré-preencher o wizard ao clicar no cartão. */
  modelo: ModeloRegraAlcada;
  /** Presente apenas nos cartões de "Meus modelos" (catálogo do LimitsService). */
  template?: RuleTemplateItem;
}

/** Ordem em que as categorias aparecem nos filtros. */
export const ORDEM_CATEGORIAS: readonly CategoriaRegraAlcada[] = [
  'OPERATIONAL',
  'CAPEX',
  'CONTRACTS',
  'GOVERNANCE',
  'AUDIT',
];

/**
 * Título e resumo curtos dos modelos oficiais (uma frase cada, conforme o protótipo).
 * Os textos longos continuam em `MODELOS_REGRAS_ALCADA` e aparecem no wizard.
 */
const RESUMOS_OFICIAIS: Readonly<Record<string, { titulo: string; resumo: string }>> = {
  'reembolso-despesas-operacionais': {
    titulo: 'Reembolso de despesas',
    resumo: 'Despesas do dia a dia, como alimentação, transporte e materiais.',
  },
  'aquisicao-equipamentos-ti': {
    titulo: 'Equipamentos de TI',
    resumo: 'Notebooks, servidores e periféricos, com parecer técnico de TI.',
  },
  'fornecedores-servicos-recorrentes': {
    titulo: 'Serviços recorrentes',
    resumo: 'Limpeza, segurança, softwares e manutenção contratados todo mês.',
  },
  'viagens-hospedagem': {
    titulo: 'Viagens e hospedagem',
    resumo: 'Passagens, hotéis e diárias de viagens a trabalho.',
  },
  'consultoria-juridico': {
    titulo: 'Consultoria e jurídico',
    resumo: 'Pareceres, auditorias externas e assessoria jurídica.',
  },
};

/** Nome curto do papel aprovador, para caber na pílula da miniatura. */
const PAPEL_CURTO: Readonly<Record<string, string>> = {
  COORDENADOR: 'Coordenação',
  GERENTE: 'Gerência',
  DIRETOR: 'Diretoria',
  CFO: 'CFO',
  CONSELHO: 'Conselho',
};

/** Quórum em linguagem direta. */
const QUORUM_CURTO: Readonly<Record<QuorumRegra, string>> = {
  'Aprovador Único': 'Aprovador único',
  'Quórum Duplo': 'Dois aprovadores',
  'Quórum Unânime': 'Todos aprovam',
};

/** Valor em reais sem centavos: 2000 → "R$ 2.000". */
export function formatarValorCurto(valor: number): string {
  return `R$ ${Math.round(valor).toLocaleString('pt-BR')}`;
}

/**
 * Converte as faixas em rótulos curtos: "Até R$ 500", "Até R$ 2.000", "Acima de R$ 2.000".
 * A última faixa (sem limite) usa o teto da faixa anterior.
 */
export function faixasDoCartao(faixas: readonly FaixaRegraAlcada[]): FaixaCartao[] {
  return faixas.map((faixa, i) => {
    const anterior = faixas[i - 1]?.valorMaximo;
    let rotulo: string;
    if (faixa.valorMaximo !== null) {
      rotulo = `Até ${formatarValorCurto(faixa.valorMaximo)}`;
    } else if (typeof anterior === 'number') {
      rotulo = `Acima de ${formatarValorCurto(anterior)}`;
    } else {
      rotulo = 'Qualquer valor';
    }
    return { rotulo, aprovador: PAPEL_CURTO[faixa.papelAprovador] ?? faixa.papelAprovador };
  });
}

/** Monta o cartão de um modelo; `titulo`/`resumo` sobrescrevem os textos do modelo. */
export function cartaoDoModelo(
  modelo: ModeloRegraAlcada,
  textos?: { titulo: string; resumo: string },
  template?: RuleTemplateItem,
): CartaoModelo {
  const curto = textos ?? RESUMOS_OFICIAIS[modelo.id];
  return {
    id: template?.id ?? template?.title ?? modelo.id,
    titulo: curto?.titulo ?? modelo.nome,
    resumo: curto?.resumo ?? modelo.descricao,
    icone: modelo.icone,
    categoria: modelo.categoria,
    faixas: faixasDoCartao(modelo.faixas),
    respostaHoras: modelo.slaHoras,
    aprovadores: QUORUM_CURTO[modelo.quorum] ?? modelo.quorum,
    modelo,
    ...(template ? { template } : {}),
  };
}

/** Busca simples por título, resumo ou nome da categoria (sem diferenciar acentos/caixa). */
export function filtrarCartoes(
  cartoes: readonly CartaoModelo[],
  busca: string,
  categoria: FiltroCategoria,
  rotuloCategoria: (c: CategoriaRegraAlcada) => string,
): CartaoModelo[] {
  const termo = normalizar(busca.trim());
  return cartoes.filter(
    (c) =>
      (categoria === 'TODOS' || c.categoria === categoria) &&
      (!termo ||
        [c.titulo, c.resumo, rotuloCategoria(c.categoria)].some((t) => normalizar(t).includes(termo))),
  );
}

/** Quantidade de cartões por categoria (só categorias presentes), na ordem dos filtros. */
export function contarPorCategoria(
  cartoes: readonly CartaoModelo[],
): { categoria: CategoriaRegraAlcada; total: number }[] {
  return ORDEM_CATEGORIAS.map((categoria) => ({
    categoria,
    total: cartoes.filter((c) => c.categoria === categoria).length,
  })).filter((item) => item.total > 0);
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
