import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Dígitos do número nacional (DDD + número), sem o código do país 55. */
function digitosNacionais(value: string): string {
  let bruto = String(value ?? '').trim();
  if (bruto.startsWith('+55')) {
    bruto = bruto.slice(3);
  }
  let digitos = bruto.replace(/\D/g, '');
  // Colado com o código do país e sem o "+": 5561999990000.
  if (digitos.length > 11 && digitos.startsWith('55')) {
    digitos = digitos.slice(2);
  }
  return digitos.slice(0, 11);
}

/**
 * Formata enquanto a pessoa digita, aceitando só números:
 * "61999990000" vira "+55 (61) 99999-0000"; fixo com 8 dígitos vira "+55 (61) 3321-8900".
 */
export function formatPhone(value: string): string {
  const d = digitosNacionais(value);
  if (!d) return '';
  if (d.length <= 2) return `+55 (${d}`;
  const ddd = d.slice(0, 2);
  const numero = d.slice(2);
  const corte = numero.length > 8 ? 5 : 4;
  const parte2 = numero.slice(corte);
  return `+55 (${ddd}) ${numero.slice(0, corte)}${parte2 ? `-${parte2}` : ''}`;
}

/** Aceita apenas telefone brasileiro completo: DDD + 8 (fixo) ou 9 (celular) dígitos, sem letras. */
export function phoneValidator(control: AbstractControl): ValidationErrors | null {
  const valor = String(control.value ?? '').trim();
  if (!valor) return null; // deixe o Validators.required cuidar do vazio
  if (/[a-zA-Z]/.test(valor)) return { phone: true };
  const tamanho = digitosNacionais(valor).length;
  return tamanho === 10 || tamanho === 11 ? null : { phone: true };
}
