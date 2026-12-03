import { valorPorExtenso } from './valor-por-extenso';

describe('valorPorExtenso (#179)', () => {
  it.each([
    [0.01, 'um centavo'],
    [0.5, 'cinquenta centavos'],
    [1, 'um real'],
    [2, 'dois reais'],
    [10, 'dez reais'],
    [19, 'dezenove reais'],
    [21, 'vinte e um reais'],
    [60, 'sessenta reais'],
    [100, 'cem reais'],
    [101, 'cento e um reais'],
    [400, 'quatrocentos reais'],
    [999.99, 'novecentos e noventa e nove reais e noventa e nove centavos'],
    [1000, 'mil reais'],
    [1500, 'mil e quinhentos reais'],
    [2400, 'dois mil e quatrocentos reais'],
    [6000, 'seis mil reais'],
    [6000.5, 'seis mil reais e cinquenta centavos'],
    [12345, 'doze mil, trezentos e quarenta e cinco reais'],
    [100000, 'cem mil reais'],
    [101000, 'cento e um mil reais'],
    [1000000, 'um milhão de reais'],
    [2000000, 'dois milhões de reais'],
    [2000200, 'dois milhões e duzentos reais'],
    [1234567.89, 'um milhão, duzentos e trinta e quatro mil, quinhentos e sessenta e sete reais e oitenta e nove centavos'],
  ])('R$ %s → %s', (valor, esperado) => {
    expect(valorPorExtenso(valor)).toBe(esperado);
  });

  it('devolve null sem valor válido', () => {
    expect(valorPorExtenso(null)).toBeNull();
    expect(valorPorExtenso(undefined)).toBeNull();
    expect(valorPorExtenso(0)).toBeNull();
    expect(valorPorExtenso(-5)).toBeNull();
    expect(valorPorExtenso(Number.NaN)).toBeNull();
  });

  it('não escreve valores acima do limite da máscara', () => {
    expect(valorPorExtenso(1_000_000_000)).toBeNull();
  });

  it('o zero a menos fica visível: 600000 centavos é seis mil, 60000 é seiscentos', () => {
    expect(valorPorExtenso(6000)).toBe('seis mil reais');
    expect(valorPorExtenso(600)).toBe('seiscentos reais');
  });
});
