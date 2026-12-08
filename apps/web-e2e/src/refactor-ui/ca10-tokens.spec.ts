import { expect, test } from '@playwright/test';
import { aguardarCarga, entrar } from './apoio';

/**
 * CA-10 (especificação, Parte II): tokens da marca e piso de fonte, conferidos no navegador.
 * A busca estática (rg) do CA-10.1 a CA-10.4 é do revisor; aqui se confere o efeito na tela.
 */

/** Tons de índigo do Tailwind proibidos pelo CA-10.1, em rgb() como o getComputedStyle devolve. */
const INDIGO = [
  'rgb(79, 70, 229)', // #4f46e5
  'rgb(99, 102, 241)', // #6366f1
  'rgb(67, 56, 202)', // #4338ca
  'rgb(55, 48, 163)', // #3730a3
  'rgb(238, 242, 255)', // #eef2ff
  'rgb(199, 210, 254)', // #c7d2fe
];

const ROTAS_INTERNAS = [
  '/dashboard',
  '/solicitacoes',
  '/aprovacoes',
  '/alcadas/minhas-alcadas',
  '/alcadas/regras',
  '/auditoria',
  '/riscos',
  '/delegacoes',
  '/configuracoes/perfil',
  '/tutoriais',
];

/** Elementos visíveis que usam um tom de índigo em cor, fundo ou borda. */
function elementosComIndigo(indigo: string[]): string[] {
  const achados: string[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
    const s = getComputedStyle(el);
    const cores = [s.color, s.backgroundColor, s.borderTopColor, s.borderLeftColor, s.backgroundImage];
    if (cores.some((c) => indigo.some((i) => c.includes(i)))) {
      achados.push(`${el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')}`);
    }
  }
  return achados.slice(0, 10);
}

test('CA-10.1: --color-primary continua #644ef3', async ({ page }) => {
  await page.goto('/');
  const primaria = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim().toLowerCase(),
  );
  expect(primaria).toBe('#644ef3');
});

test('CA-10.1: a landing e o login não pintam nada com índigo do Tailwind', async ({ page }) => {
  for (const rota of ['/', '/login', '/recuperar-senha', '/register']) {
    await page.goto(rota);
    expect(await page.evaluate(elementosComIndigo, INDIGO), `índigo em ${rota}`).toEqual([]);
  }
});

test('CA-10.1: as telas internas não pintam nada com índigo do Tailwind', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page);
  for (const rota of ROTAS_INTERNAS) {
    await page.goto(rota);
    await aguardarCarga(page);
    expect(await page.evaluate(elementosComIndigo, INDIGO), `índigo em ${rota}`).toEqual([]);
  }
});

test('CA-10.2: nenhum texto visível das telas internas fica abaixo de 11 px', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page);
  for (const rota of ROTAS_INTERNAS) {
    await page.goto(rota);
    await aguardarCarga(page);
    const pequenos = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .filter((el) => el.offsetParent && el.childNodes.length > 0)
        .filter((el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()))
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 10.99)
        .map((el) => `${el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')} "${el.textContent?.trim().slice(0, 20)}"`)
        .slice(0, 10),
    );
    expect(pequenos, `fonte < 11 px em ${rota}`).toEqual([]);
  }
});
