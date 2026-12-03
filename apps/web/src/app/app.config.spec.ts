import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { DEFAULT_CURRENCY_CODE, LOCALE_ID } from '@angular/core';
import { appConfig } from './app.config';

// #165: valores em reais precisam sair no padrão brasileiro em todas as telas.
describe('appConfig — localização pt-BR (#165)', () => {
  const provider = (token: unknown) =>
    (appConfig.providers as Array<{ provide?: unknown; useValue?: unknown }>).find(
      (p) => p && typeof p === 'object' && 'provide' in p && p.provide === token,
    );

  it('define LOCALE_ID pt-BR e moeda padrão BRL', () => {
    expect(provider(LOCALE_ID)?.useValue).toBe('pt-BR');
    expect(provider(DEFAULT_CURRENCY_CODE)?.useValue).toBe('BRL');
  });

  it('formata moeda e número no padrão brasileiro', () => {
    const moeda = new CurrencyPipe('pt-BR', 'BRL');
    const numero = new DecimalPipe('pt-BR');

    expect(moeda.transform(1400)?.replace(/\s/g, ' ')).toBe('R$ 1.400,00');
    expect(moeda.transform(45000, 'BRL', 'symbol', '1.0-0')?.replace(/\s/g, ' ')).toBe('R$ 45.000');
    expect(numero.transform(2000.5, '1.2-2')).toBe('2.000,50');
  });
});
