import { MODELOS_REGRAS_ALCADA, buscarModeloRegra } from '@alcadas-core/models';
import {
  cartaoDoModelo,
  contarPorCategoria,
  faixasDoCartao,
  filtrarCartoes,
  formatarValorCurto,
} from './template-gallery';

describe('template-gallery (#121)', () => {
  const cartoes = MODELOS_REGRAS_ALCADA.map((m) => cartaoDoModelo(m));
  const rotulo = (c: string) => (c === 'CONTRACTS' ? 'Contratos & Viagens' : c);

  it('formata valores sem centavos', () => {
    expect(formatarValorCurto(2000)).toBe('R$ 2.000');
    expect(formatarValorCurto(500.01)).toBe('R$ 500');
  });

  it('resume as faixas em "Até" / "Acima de" com o papel curto', () => {
    const modelo = buscarModeloRegra('reembolso-despesas-operacionais');
    expect(faixasDoCartao(modelo?.faixas ?? [])).toEqual([
      { rotulo: 'Até R$ 500', aprovador: 'Coordenação' },
      { rotulo: 'Até R$ 2.000', aprovador: 'Gerência' },
      { rotulo: 'Acima de R$ 2.000', aprovador: 'Diretoria' },
    ]);
  });

  it('usa título e resumo curtos nos modelos oficiais', () => {
    const cartao = cartoes.find((c) => c.id === 'aquisicao-equipamentos-ti');
    expect(cartao?.titulo).toBe('Equipamentos de TI');
    expect(cartao?.aprovadores).toBe('Dois aprovadores');
    expect(cartao?.respostaHoras).toBe(48);
  });

  it('filtra por categoria e por busca sem diferenciar acentos', () => {
    expect(filtrarCartoes(cartoes, '', 'CONTRACTS', rotulo)).toHaveLength(2);
    expect(filtrarCartoes(cartoes, 'juridico', 'TODOS', rotulo).map((c) => c.id)).toEqual([
      'consultoria-juridico',
    ]);
    expect(filtrarCartoes(cartoes, 'viagens', 'TODOS', rotulo)).toHaveLength(2);
  });

  it('conta só as categorias presentes, na ordem dos filtros', () => {
    expect(contarPorCategoria(cartoes)).toEqual([
      { categoria: 'OPERATIONAL', total: 1 },
      { categoria: 'CAPEX', total: 1 },
      { categoria: 'CONTRACTS', total: 2 },
      { categoria: 'GOVERNANCE', total: 1 },
    ]);
  });
});
