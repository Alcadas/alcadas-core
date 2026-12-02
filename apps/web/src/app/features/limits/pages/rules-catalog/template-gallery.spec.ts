import { MODELOS_REGRAS_ALCADA, buscarModeloRegra } from '@alcadas-core/models';
import {
  cartaoDoModelo,
  contarPorCategoria,
  faixasDoCartao,
  filtrarCartoes,
  formatarMoeda,
  formatarValorCurto,
  lerMoeda,
  papelCurto,
  passosDoFluxo,
  quorumCurto,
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

describe('galeria de modelos — prévia e ajuste (#121, frames 9:190 e 10:403)', () => {
  const faixas = [
    { id: 'f1', valorMinimo: 0, valorMaximo: 500, papelAprovador: 'COORDENADOR' as const },
    { id: 'f2', valorMinimo: 500.01, valorMaximo: 2000, papelAprovador: 'GERENTE' as const },
    { id: 'f3', valorMinimo: 2000.01, valorMaximo: null, papelAprovador: 'DIRETOR' as const },
  ];

  it('CA-121.1: cada etapa do fluxo vira uma frase curta e numerada', () => {
    expect(passosDoFluxo(faixas)).toEqual([
      { numero: 1, titulo: 'Pedido até R$ 500', detalhe: 'Coordenação aprova' },
      { numero: 2, titulo: 'Pedido até R$ 2.000', detalhe: 'Gerência aprova' },
      { numero: 3, titulo: 'Acima de R$ 2.000', detalhe: 'Diretoria aprova' },
    ]);
  });

  it('formata e lê valores em reais nos campos De/Até', () => {
    expect(formatarMoeda(2000.01)).toBe('R$ 2.000,01');
    expect(formatarMoeda(0)).toBe('R$ 0,00');
    expect(formatarMoeda(null)).toBe('');
    expect(lerMoeda('R$ 2.000,01')).toBe(2000.01);
    expect(lerMoeda('500')).toBe(500);
    expect(lerMoeda('  ')).toBeNull();
    expect(lerMoeda('abc')).toBeNull();
  });

  it('usa nomes curtos para papel e quórum', () => {
    expect(papelCurto('GERENTE')).toBe('Gerência');
    expect(papelCurto('OUTRO')).toBe('OUTRO');
    expect(quorumCurto('Quórum Duplo')).toBe('Dois aprovadores');
  });
});
