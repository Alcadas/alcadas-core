import { expect, Page, test } from '@playwright/test';
import { VIEWPORTS } from './apoio';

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

    test('nenhum elemento do card de Recuperar senha transborda a largura da tela', async ({ page }) => {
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
