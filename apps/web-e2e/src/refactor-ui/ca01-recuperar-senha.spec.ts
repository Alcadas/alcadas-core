import { expect, Page, test } from '@playwright/test';
import { VIEWPORTS, VIEWPORTS_REFATORACAO } from './apoio';

/** Critério 1: Recuperar senha tem a mesma estrutura de containers e classes do Login. */

const ESQUELETO = ['auth-shell', 'auth-card', 'auth-title', 'auth-form', 'auth-actions'];

/** Árvore de data-testid do esqueleto auth-*, com as classes de cada contêiner. */
async function esqueleto(page: Page) {
  return page.evaluate((ids) => {
    return ids.map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return { id, existe: false, pai: null as string | null, classes: [] as string[] };
      const pai = el.parentElement?.closest('[data-testid^="auth-"]')?.getAttribute('data-testid') ?? null;
      return { id, existe: true, pai, classes: Array.from(el.classList).sort() };
    });
  }, ESQUELETO);
}

for (const vp of VIEWPORTS) {
  test.describe(`CA-1 Recuperar senha = Login (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('Login e Recuperar senha têm a mesma árvore auth-* e as mesmas classes de layout', async ({ page }) => {
      await page.goto('/login');
      const login = await esqueleto(page);
      expect(login.every((n) => n.existe), 'Login precisa de todos os data-testid auth-*').toBe(true);

      await page.goto('/recuperar-senha');
      const recuperar = await esqueleto(page);
      expect(recuperar).toEqual(login);
    });

    test('auth-card fica dentro de auth-shell, e título, formulário e ações dentro de auth-card', async ({ page }) => {
      await page.goto('/recuperar-senha');
      const arvore = await esqueleto(page);
      const pai = Object.fromEntries(arvore.map((n) => [n.id, n.pai]));
      expect(pai['auth-card']).toBe('auth-shell');
      expect(pai['auth-title']).toBe('auth-card');
      expect(pai['auth-form']).toBe('auth-card');
      expect(pai['auth-actions']).toBe('auth-card');
    });

    test('o espaçamento entre os botões de auth-actions vem de --space-3 e é igual nas duas telas', async ({ page }) => {
      const gapDe = async (rota: string) => {
        await page.goto(rota);
        return page.getByTestId('auth-actions').evaluate((el) => {
          const token = getComputedStyle(document.documentElement).getPropertyValue('--space-3').trim();
          const estilo = getComputedStyle(el);
          return { token, gap: estilo.rowGap !== 'normal' ? estilo.rowGap : estilo.gap };
        });
      };
      const login = await gapDe('/login');
      const recuperar = await gapDe('/recuperar-senha');
      expect(login.token, 'o token --space-3 precisa existir em styles.scss').not.toBe('');
      expect(recuperar.gap).toBe(login.token);
      expect(recuperar.gap).toBe(login.gap);
    });

    test('o cartão de Recuperar senha cabe na largura da tela', async ({ page }) => {
      await page.goto('/recuperar-senha');
      const larguraDoc = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(larguraDoc).toBeLessThanOrEqual(vp.width);
      const caixa = await page.getByTestId('auth-card').boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.x).toBeGreaterThanOrEqual(0);
      expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(vp.width);
    });
  });
}

/** CA-19.1 (especificação, Parte II): as três telas de recuperação têm o cartão do login. */
type Medida = { cartao: { left: number; right: number; width: number }; vw: number };

async function medirCartao(page: Page): Promise<Medida> {
  const cartao = page.getByTestId('auth-card');
  await expect(cartao).toBeVisible();
  // O cartão entra com animação: espera a largura parar de mudar.
  let anterior = -1;
  await expect
    .poll(async () => {
      const w = (await cartao.boundingBox())?.width ?? 0;
      const parou = Math.abs(w - anterior) < 0.5;
      anterior = w;
      return parou;
    })
    .toBe(true);
  return cartao.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { cartao: { left: r.left, right: r.right, width: r.width }, vw: document.documentElement.clientWidth };
  });
}

for (const vp of VIEWPORTS_REFATORACAO) {
  test.describe(`CA-19.1 Recuperação de senha alinhada ao login (${vp.width}×${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const rota of ['/recuperar-senha', '/verificarCodigo', '/novaSenha']) {
      test(`CA-19.1 / CA-42.2: ${rota} tem o cartão do login centralizado e sem rolagem horizontal`, async ({ page }) => {
        await page.goto('/login');
        const login = await medirCartao(page);

        await page.goto(rota);
        await expect(page).toHaveURL(new RegExp(rota));
        const tela = await medirCartao(page);

        expect(Math.abs(tela.cartao.width - login.cartao.width)).toBeLessThanOrEqual(2);
        expect(Math.abs(tela.cartao.left - (tela.vw - tela.cartao.right))).toBeLessThanOrEqual(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

        // Inputs e botões ocupam a largura útil do cartão (a do formulário).
        const form = page.getByTestId('auth-form');
        const larguraUtil = (await form.boundingBox())!.width;
        for (const controle of await form.locator('input:visible, button[type="submit"]:visible').all()) {
          const caixa = await controle.boundingBox();
          expect(caixa, 'controle visível sem caixa').not.toBeNull();
          expect(caixa!.width).toBeGreaterThanOrEqual(larguraUtil - 2);
        }
      });
    }

    test('CA-19.1: a mensagem de retorno de /recuperar-senha fica dentro do cartão', async ({ page }) => {
      await page.goto('/recuperar-senha');
      const form = page.getByTestId('auth-form');
      await form.locator('input[type="email"], input').first().fill('nao-existe@e2e.test');
      await form.locator('button[type="submit"]').click();

      const mensagem = page.locator('[role="alert"], [role="status"], [aria-live]').filter({ hasText: /\S/ }).first();
      await expect(mensagem).toBeVisible({ timeout: 10_000 });
      const m = (await mensagem.boundingBox())!;
      const c = (await page.getByTestId('auth-card').boundingBox())!;
      expect(m.x).toBeGreaterThanOrEqual(c.x - 1);
      expect(m.x + m.width).toBeLessThanOrEqual(c.x + c.width + 1);
      expect(m.y).toBeGreaterThanOrEqual(c.y - 1);
      expect(m.y + m.height).toBeLessThanOrEqual(c.y + c.height + 1);
    });
  });
}
