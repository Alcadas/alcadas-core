import { expect, test } from '@playwright/test';
import { VIEWPORTS } from './apoio';

/**
 * CA-2 e CA-14: link de Documentação no footer da Landing e animações respeitando
 * prefers-reduced-motion.
 *
 * A landing é a rota '/' (P-06 resolvida pelo #170). O destino padrão do link é o valor
 * provisório de URL_DOCUMENTACAO (landing.component.ts), até a resposta à P-03.
 * Para outra URL aprovada: DOCS_URL=<url> npx nx e2e web-e2e -- --grep "CA-"
 * O teste não acessa a rede externa: confere só os atributos do link.
 */
const LANDING_ROTA = '/';
const DOCS_URL = process.env['DOCS_URL'] ?? 'https://github.com/Alcadas/alcadas-docs';

for (const vp of VIEWPORTS) {
  test.describe(`CA-2/CA-14 Landing (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('CA-14 o footer tem um único link de Documentação, com href = URL_DOCUMENTACAO', async ({ page }) => {
      await page.goto(LANDING_ROTA);
      const link = page.locator('footer').getByTestId('footer-link-documentacao');
      await expect(link).toHaveCount(1);
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', DOCS_URL);
    });

    test('CA-14 o link de Documentação abre em nova aba com target=_blank e rel=noopener', async ({ page }) => {
      await page.goto(LANDING_ROTA);
      const link = page.locator('footer').getByTestId('footer-link-documentacao');
      await expect(link).toHaveAttribute('target', '_blank');
      const rel = (await link.getAttribute('rel')) ?? '';
      expect(rel.split(/\s+/)).toContain('noopener');
    });

    test('CA-2 com prefers-reduced-motion: reduce, nenhum elemento tem animação ou transição com duração > 0', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(LANDING_ROTA);
      const animados = await page.evaluate(() => {
        const segundos = (v: string) =>
          Math.max(...v.split(',').map((s) => (s.trim().endsWith('ms') ? parseFloat(s) / 1000 : parseFloat(s) || 0)));
        return Array.from(document.querySelectorAll('*'))
          .filter((el) => {
            const e = getComputedStyle(el);
            const temAnimacao = e.animationName !== 'none' && segundos(e.animationDuration) > 0;
            const temTransicao = segundos(e.transitionDuration) > 0;
            return temAnimacao || temTransicao;
          })
          .map((el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ''));
      });
      expect(animados).toEqual([]);
    });

    test('CA-2 a landing não transborda a largura da tela', async ({ page }) => {
      await page.goto(LANDING_ROTA);
      const largura = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(largura).toBeLessThanOrEqual(vp.width);
    });
  });
}
