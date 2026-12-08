import { expect, Page, test } from '@playwright/test';

/** Largura de um celular pequeno: o critério CA-26.2 pede as telas sem rolagem horizontal nesta largura. */
test.use({ viewport: { width: 360, height: 780 } });

async function entrar(page: Page): Promise<void> {
  // O acesso de desenvolvedor não recebe o boas-vindas (#109), então nada cobre a tela durante o teste.
  await page.goto('/login');
  await page.locator('#email').fill('dev@alcadas.com');
  await page.locator('#password').fill('dev123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

const semRolagemHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('#178 — Telas em 360 px (CA-26.2)', () => {
  test('a barra lateral começa recolhida e deixa espaço para o conteúdo', async ({ page }) => {
    await entrar(page);

    const barra = page.locator('aside.sidebar');
    await expect(barra).toHaveClass(/collapsed/);
    const caixa = await barra.boundingBox();
    expect(caixa?.width ?? 999).toBeLessThanOrEqual(80);

    await page.goto('/solicitacoes');
    await expect(page.getByText('Carregando…')).toHaveCount(0);
    await expect(page.locator('aside.sidebar')).toHaveClass(/collapsed/);
    expect(await semRolagemHorizontal(page)).toBe(true);

    // A barra de filtros padrão (refatoração, CA-13.3) também cabe em 360 px.
    const filtros = page.getByTestId('filter-bar').first();
    await expect(filtros).toBeVisible();
    await expect.poll(() => filtros.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
  });

  test('o modal de nova solicitação ocupa a tela e nenhum campo passa da borda direita', async ({ page }) => {
    await entrar(page);
    await page.goto('/solicitacoes');
    await expect(page.getByText('Carregando…')).toHaveCount(0);

    await page.locator('[data-tour="btn-new-request"]').click();
    const modal = page.getByRole('dialog', { name: 'Nova solicitação' });
    await expect(modal).toBeVisible();

    // O modal abre com uma animação de escala (0,96 → 1): mede só depois que ela termina.
    await expect
      .poll(async () => (await modal.locator('.modal-card-create').boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(359);

    for (const seletor of [
      '#createTituloInput',
      '#createCcSelect',
      '#createCategoriaSelect',
      '#createJustificativaInput',
      '#createValorInput',
    ]) {
      const caixa = await modal.locator(seletor).boundingBox();
      expect(caixa, `${seletor} precisa estar visível`).not.toBeNull();
      expect(caixa!.x + caixa!.width, `${seletor} passa da borda direita`).toBeLessThanOrEqual(360);
    }

    const botao = await modal.getByRole('button', { name: 'Submeter para Aprovação' }).boundingBox();
    expect(botao!.x + botao!.width).toBeLessThanOrEqual(360);
    expect(await semRolagemHorizontal(page)).toBe(true);
  });
});
