import { expect, test } from '@playwright/test';
import { VIEWPORTS } from './apoio';

/**
 * Critério 2: link de Documentação no footer da Landing e animações respeitando prefers-reduced-motion.
 *
 * Bloqueado por P-03 (URL da Documentação) e P-06 (rota da Landing) em docs/refactor-ui/decisoes.md.
 * Quando o usuário responder, rode com:
 *   LANDING_ROTA=/ DOCS_URL=<url aprovada> npx nx e2e web-e2e
 * Sem essas variáveis o teste é pulado e o critério fica NÃO VERIFICADO.
 */
const LANDING_ROTA = process.env['LANDING_ROTA'];
const DOCS_URL = process.env['DOCS_URL'];

for (const vp of VIEWPORTS) {
  test.describe(`CA-2 Landing (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test.skip(!LANDING_ROTA || !DOCS_URL, 'P-03/P-06 pendentes: defina LANDING_ROTA e DOCS_URL');

    test('o footer tem o link de Documentação com o destino aprovado, e o destino responde com status < 400', async ({
      page,
      request,
    }) => {
      await page.goto(LANDING_ROTA!);
      const link = page.getByTestId('footer-link-documentacao');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', DOCS_URL!);
      await expect(page.locator('footer').getByTestId('footer-link-documentacao')).toHaveCount(1);

      const destino = new URL(DOCS_URL!, page.url()).toString();
      const resposta = await request.get(destino);
      expect(resposta.status()).toBeLessThan(400);
    });

    test('com prefers-reduced-motion: reduce, nenhum elemento tem animação ou transição com duração > 0', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(LANDING_ROTA!);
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

    test('a landing não transborda a largura da tela', async ({ page }) => {
      await page.goto(LANDING_ROTA!);
      const largura = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(largura).toBeLessThanOrEqual(vp.width);
    });
  });
}
