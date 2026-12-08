import { expect, test } from '@playwright/test';
import { aguardarCarga, entrar } from './apoio';

/**
 * CA-18 (especificação, Parte II): catálogo de modelos de regra em /alcadas/regras.
 * CA-18.2 a CA-18.4 (cards selecionáveis, campos por tipo, <app-alert>) têm spec Jest; aqui fica a
 * parte E do CA-18.1 e a seleção por teclado dos cards na tela real.
 */

test('CA-18.1: o catálogo não tem "Regras Cadastradas", "Do Zero", "Criar Nova Regra" nem "Em desenvolvimento"', async ({
  page,
}) => {
  await entrar(page);
  await page.goto('/alcadas/regras');
  await aguardarCarga(page);
  for (const texto of [/Regras Cadastradas/i, /Do Zero/i, /Criar Nova Regra/i, /Em desenvolvimento/i]) {
    await expect(page.getByText(texto), `"${texto.source}" ainda aparece`).toHaveCount(0);
  }
});

test('CA-18.2: os modelos são cards selecionáveis, um por vez, por clique e por Enter', async ({ page }) => {
  await entrar(page);
  await page.goto('/alcadas/regras');
  await aguardarCarga(page);

  const cards = page.locator('[role="radio"], button[aria-pressed]');
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(2);
  const marcado = (i: number) =>
    cards.nth(i).evaluate((el) => el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed'));

  await cards.nth(0).click();
  await expect.poll(() => marcado(0)).toBe('true');

  await cards.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => marcado(1)).toBe('true');
  await expect.poll(() => marcado(0)).toBe('false');
});
