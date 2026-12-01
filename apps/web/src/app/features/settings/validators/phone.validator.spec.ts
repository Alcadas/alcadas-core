import { FormControl } from '@angular/forms';
import { formatPhone, phoneValidator } from './phone.validator';

describe('formatPhone', () => {
  it.each([
    ['61999990000', '+55 (61) 99999-0000'],
    ['6133218900', '+55 (61) 3321-8900'],
    ['5561999990000', '+55 (61) 99999-0000'],
    ['(61) 99999-0000', '+55 (61) 99999-0000'],
    ['+55 (61) 99999-0000', '+55 (61) 99999-0000'],
    ['6', '+55 (6'],
    ['61999', '+55 (61) 999'],
    ['', ''],
  ])('formata "%s" como "%s"', (entrada, esperado) => {
    expect(formatPhone(entrada)).toBe(esperado);
  });

  it('descarta letras digitadas', () => {
    expect(formatPhone('anaclarateixeira')).toBe('');
    expect(formatPhone('61abc99999xyz0000')).toBe('+55 (61) 99999-0000');
  });

  it('formata de novo sem duplicar o +55 enquanto a pessoa digita', () => {
    let valor = '';
    for (const digito of '61999990000') {
      valor = formatPhone(valor + digito);
    }
    expect(valor).toBe('+55 (61) 99999-0000');
  });
});

describe('phoneValidator', () => {
  const validar = (valor: string) => phoneValidator(new FormControl(valor));

  it('aceita celular e fixo com DDD', () => {
    expect(validar('+55 (61) 99999-0000')).toBeNull();
    expect(validar('+55 (11) 4002-8922')).toBeNull();
  });

  it('deixa o vazio para o Validators.required', () => {
    expect(validar('')).toBeNull();
  });

  it('recusa texto e números incompletos', () => {
    expect(validar('anaclarateixeira')).toEqual({ phone: true });
    expect(validar('+55 (61) 9999')).toEqual({ phone: true });
  });
});
