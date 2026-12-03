import { montarPreviaDeAprovacao } from './previa-aprovacao';

const padrao = { aprovado: true, fluxoNome: 'Esteira padrão de alçadas' };

describe('montarPreviaDeAprovacao (#179, CA-02.2)', () => {
  it.each([
    [500, ['Coordenação']],
    [1000, ['Coordenação']],
    [1000.01, ['Coordenação', 'Gerência']],
    [5000, ['Coordenação', 'Gerência']],
    [5000.01, ['Coordenação', 'Gerência', 'Diretoria / CFO']],
  ])('pela faixa de valor, R$ %s passa por %j', (valor, aprovadores) => {
    expect(montarPreviaDeAprovacao(valor, padrao)?.aprovadores).toEqual(aprovadores);
  });

  it('CA-02.2 (#194): regra da categoria com vários passos não anula a faixa de valor', () => {
    const regra = { ...padrao, etapasDaRegra: 4 };
    expect(montarPreviaDeAprovacao(200, regra)?.aprovadores).toEqual(['Coordenação']);
    expect(montarPreviaDeAprovacao(9000, regra)?.aprovadores).toHaveLength(3);
  });

  it('sem valor informado não mostra prévia', () => {
    expect(montarPreviaDeAprovacao(null, padrao)).toBeNull();
    expect(montarPreviaDeAprovacao(0, padrao)).toBeNull();
  });

  it('acima do teto da regra avisa que o pedido volta para ajuste', () => {
    const previa = montarPreviaDeAprovacao(9000, {
      aprovado: false,
      fluxoNome: 'Fluxo de Equipamentos',
      tetoMaximo: 8000,
    });
    expect(previa).toMatchObject({ acimaDoTeto: true, teto: 8000, fluxoNome: 'Fluxo de Equipamentos' });
  });

  it('usa aprovadores reais resolvidos pelos nós do fluxo quando presentes', () => {
    const previa = montarPreviaDeAprovacao(25000, {
      aprovado: true,
      fluxoNome: 'Equipamentos TI',
      aprovadoresNomes: ['Gerência', 'Diretoria'],
      quorum: 'DUPLO',
      slaHoras: 24,
    });
    expect(previa?.aprovadores).toEqual(['Gerência', 'Diretoria']);
    expect(previa?.quorum).toBe('DUPLO');
    expect(previa?.slaHoras).toBe(24);
  });
});
