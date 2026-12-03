/**
 * Escreve um valor em reais por extenso ("seis mil reais"). Serve de conferência para o campo de
 * valor, cuja máscara trabalha em centavos: quem digita um zero a menos vê a diferença na hora (#179).
 * Cobre de R$ 0,01 até R$ 999.999.999,99; fora disso devolve `null`.
 */
const UNIDADES = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze',
  'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
  'oitocentos', 'novecentos',
];

/** 1 a 999. */
function ateMil(n: number): string {
  if (n === 100) return 'cem';
  const partes: string[] = [];
  const centena = Math.floor(n / 100);
  const resto = n % 100;
  if (centena > 0) partes.push(CENTENAS[centena]);
  if (resto > 0) {
    if (resto < 20) {
      partes.push(UNIDADES[resto]);
    } else {
      const dezena = Math.floor(resto / 10);
      const unidade = resto % 10;
      partes.push(unidade > 0 ? `${DEZENAS[dezena]} e ${UNIDADES[unidade]}` : DEZENAS[dezena]);
    }
  }
  return partes.join(' e ');
}

/** 1 a 999.999.999. */
function inteiroPorExtenso(n: number): string {
  const milhoes = Math.floor(n / 1_000_000);
  const milhares = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const blocos: string[] = [];
  if (milhoes > 0) blocos.push(`${ateMil(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`);
  if (milhares > 0) blocos.push(milhares === 1 ? 'mil' : `${ateMil(milhares)} mil`);
  if (resto > 0) blocos.push(ateMil(resto));

  if (blocos.length === 1) return blocos[0];
  // "e" antes do último bloco quando ele é uma centena redonda ou menor que 100
  // ("mil e quinhentos", "dois milhões e duzentos"); nos demais casos, só vírgula.
  const ultimo = blocos[blocos.length - 1];
  const ultimoValor = resto > 0 ? resto : milhares > 0 ? milhares : milhoes;
  const ligaComE = ultimoValor < 100 || ultimoValor % 100 === 0;
  const inicio = blocos.slice(0, -1).join(', ');
  return ligaComE ? `${inicio} e ${ultimo}` : `${inicio}, ${ultimo}`;
}

export function valorPorExtenso(valor: number | null | undefined): string | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return null;
  const centavosTotais = Math.round(valor * 100);
  if (centavosTotais > 99_999_999_999) return null;

  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const partes: string[] = [];

  if (reais > 0) {
    const redondoDeMilhao = reais % 1_000_000 === 0;
    const texto = inteiroPorExtenso(reais);
    partes.push(`${texto}${redondoDeMilhao ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`);
  }
  if (centavos > 0) {
    partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  }
  return partes.join(' e ');
}
