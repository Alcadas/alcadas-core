import { expect, Page, test } from '@playwright/test';
import { aguardarCarga, criarSolicitacao, entrar } from './apoio';

/**
 * CA-13 (especificação, Parte II, seção 10.3): <app-filter-bar> nas telas.
 * O componente isolado (CA-13.1) tem spec Jest. Os itens da lista são contados por
 * `[data-testid="table-row"]` (app-table) ou `[data-testid="lista-item"]` nas telas em cards.
 */

const ROTAS = [
  '/solicitacoes',
  '/aprovacoes',
  '/dashboard',
  '/alcadas/minhas-alcadas',
  '/auditoria',
  '/delegacoes',
  '/riscos',
  '/configuracoes/funcionarios',
];

const ITENS = '[data-testid="table-row"], [data-testid="lista-item"]';
const SEM_RESULTADO = 'zzz-e2e-sem-resultado';

/** Aplica um filtro que reduz a lista: busca sem resultado ou, sem campo de busca, a 2ª opção do 1º select. */
async function aplicarFiltro(page: Page): Promise<void> {
  const barra = page.getByTestId('filter-bar').first();
  const busca = barra.locator('input[type="search"], input[type="text"], input:not([type])').first();
  if (await busca.count()) {
    await busca.fill(SEM_RESULTADO);
    return;
  }
  const select = barra.locator('select').first();
  const valor = await select.locator('option').nth(1).getAttribute('value');
  await select.selectOption(valor ?? { index: 1 });
}

for (const rota of ROTAS) {
  test(`CA-13.2: em ${rota}, "Limpar filtros" volta à lista da abertura e some`, async ({ page, request }) => {
    await criarSolicitacao(request);
    await entrar(page);
    await page.goto(rota);
    await aguardarCarga(page);

    const barra = page.getByTestId('filter-bar').first();
    await expect(barra).toBeVisible();
    await expect(barra).toHaveAttribute('role', 'group');
    await expect(page.getByTestId('filter-bar-limpar')).toHaveCount(0);

    const itens = page.locator(ITENS);
    const n0 = await itens.count();
    test.skip(n0 === 0, `${rota} abriu sem itens no emulador; o CA-13.2 precisa de ao menos um`);

    await aplicarFiltro(page);
    await expect.poll(() => itens.count()).toBeLessThan(n0);

    const limpar = page.getByTestId('filter-bar-limpar');
    await expect(limpar).toBeVisible();
    await limpar.click();

    await expect.poll(() => itens.count()).toBe(n0);
    await expect(limpar).toHaveCount(0);
  });
}

for (const rota of ROTAS) {
  test(`CA-13.3: em 360×780, a barra de filtros de ${rota} não passa da borda direita`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await entrar(page);
    await page.goto(rota);
    await aguardarCarga(page);

    const barra = page.getByTestId('filter-bar').first();
    await expect(barra).toBeVisible();
    await expect
      .poll(() => barra.evaluate((el) => el.scrollWidth <= el.clientWidth))
      .toBe(true);
    await expect
      .poll(() => barra.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(360);
  });
}

for (const rota of ROTAS) {
  test(`CA-13.4: em 1440×950, os controles da barra de ${rota} têm 40–44 px e ficam alinhados`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 950 });
    await entrar(page);
    await page.goto(rota);
    await aguardarCarga(page);

    const barra = page.getByTestId('filter-bar').first();
    await expect(barra).toBeVisible();
    const controles = await barra.evaluate((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('input, select, button'))
        .filter((c) => c.offsetParent !== null)
        .map((c) => ({
          nome: c.getAttribute('data-testid') ?? c.tagName.toLowerCase(),
          altura: c.offsetHeight,
          topo: c.getBoundingClientRect().top,
        })),
    );
    expect(controles.length, 'a barra precisa ter controles visíveis').toBeGreaterThan(0);
    for (const c of controles) {
      expect(c.altura, `${c.nome} com altura fora de 40–44 px`).toBeGreaterThanOrEqual(40);
      expect(c.altura, `${c.nome} com altura fora de 40–44 px`).toBeLessThanOrEqual(44);
    }
    // Controles na mesma linha (topos a menos de meia altura) ficam alinhados com ± 1 px.
    const linhas = new Map<number, number[]>();
    for (const c of controles) {
      const chave = [...linhas.keys()].find((t) => Math.abs(t - c.topo) < 20) ?? c.topo;
      linhas.set(chave, [...(linhas.get(chave) ?? []), c.topo]);
    }
    for (const topos of linhas.values()) {
      expect(Math.max(...topos) - Math.min(...topos)).toBeLessThanOrEqual(1);
    }
  });
}
