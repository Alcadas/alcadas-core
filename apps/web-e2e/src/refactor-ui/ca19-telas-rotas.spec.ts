import { expect, Page, test } from '@playwright/test';
import * as path from 'node:path';
import {
  aguardarCarga,
  entrar,
  garantirUsuario,
  semRolagemHorizontal,
  VIEWPORTS_REFATORACAO,
} from './apoio';

/**
 * CA-19 (especificação, Parte II): telas e rotas.
 * CA-19.1 (recuperação de senha = login) fica em ca01-recuperar-senha.spec.ts.
 */

/** Pasta dos screenshots do CA-19.4: apps/web-e2e/test-output/refactor-ui/. */
const PASTA_SCREENSHOTS = path.join(__dirname, '..', '..', 'test-output', 'refactor-ui');

const PUBLICAS = ['/', '/login', '/recuperar-senha', '/verificarCodigo', '/novaSenha', '/register'];
const INTERNAS = [
  '/dashboard',
  '/solicitacoes',
  '/solicitacoes/nova',
  '/aprovacoes',
  '/alcadas/minhas-alcadas',
  '/alcadas/regras',
  '/alcadas/editor/ALC-102',
  '/alcadas/novo',
  '/auditoria',
  '/riscos',
  '/delegacoes',
  '/configuracoes/perfil',
  '/configuracoes/minha-alcada',
  '/configuracoes/seguranca',
  '/configuracoes/empresa',
  '/configuracoes/departamentos',
  '/configuracoes/funcionarios',
  '/configuracoes/delegacoes',
  '/configuracoes/politicas',
  '/tutoriais',
];

function nomeDoArquivo(rota: string, largura: number): string {
  const nome = rota === '/' ? 'landing' : rota.slice(1).replace(/[/:]/g, '_');
  return path.join(PASTA_SCREENSHOTS, `${nome}-${largura}.png`);
}

async function conferirRota(page: Page, rota: string, largura: number, erros: string[]): Promise<void> {
  erros.length = 0;
  await page.goto(rota);
  await aguardarCarga(page);
  await page.waitForLoadState('domcontentloaded').catch(() => undefined);

  expect(erros, `erro no console em ${rota}`).toEqual([]);
  expect(await semRolagemHorizontal(page), `rolagem horizontal em ${rota}`).toBe(true);

  const pequenos = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((el) => el.offsetParent !== null)
      .filter((el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 10.99)
      .map((el) => `${el.tagName.toLowerCase()} "${el.textContent?.trim().slice(0, 20)}"`)
      .slice(0, 5),
  );
  expect(pequenos, `fonte < 11 px em ${rota}`).toEqual([]);

  await page.screenshot({ path: nomeDoArquivo(rota, largura), fullPage: true });
}

for (const vp of VIEWPORTS_REFATORACAO) {
  test.describe(`CA-19.4: varredura de rotas em ${vp.width}×${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    const erros: string[] = [];
    test.beforeEach(({ page }) => {
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') erros.push(m.text());
      });
    });

    for (const rota of PUBLICAS) {
      test(`CA-19.4: ${rota} em ${vp.width} px`, async ({ page }) => {
        await conferirRota(page, rota, vp.width, erros);
      });
    }

    for (const rota of INTERNAS) {
      test(`CA-19.4: ${rota} em ${vp.width} px`, async ({ page }) => {
        await entrar(page);
        await conferirRota(page, rota, vp.width, erros);
      });
    }

    test(`CA-19.4: /configuracoes/clientes em ${vp.width} px (SUPER_USER)`, async ({ page, request }) => {
      await entrar(page, await garantirUsuario(request, 'SUPER_USER'));
      await conferirRota(page, '/configuracoes/clientes', vp.width, erros);
    });
  });
}

test('CA-19.2: empresa, segurança e clientes usam o mesmo cabeçalho .settings-page-header', async ({
  page,
  browser,
  request,
}) => {
  const fundoDe = async (p: Page, rota: string) => {
    await p.goto(rota);
    await aguardarCarga(p);
    const cabecalho = p.locator('.settings-page-header').first();
    await expect(cabecalho, `${rota} sem .settings-page-header`).toBeVisible();
    return cabecalho.evaluate((el) => getComputedStyle(el).backgroundImage);
  };

  await entrar(page);
  const empresa = await fundoDe(page, '/configuracoes/empresa');
  const seguranca = await fundoDe(page, '/configuracoes/seguranca');
  expect(empresa).toMatch(/gradient/);
  expect(seguranca).toBe(empresa);

  // Clientes é só do SUPER_USER: outra sessão, porque o Firebase guarda o login no IndexedDB.
  const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const outra = await contexto.newPage();
  await entrar(outra, await garantirUsuario(request, 'SUPER_USER'));
  expect(await fundoDe(outra, '/configuracoes/clientes')).toBe(empresa);
  await contexto.close();
});

for (const rota of ['/delegacoes', '/riscos']) {
  test(`CA-19.3: em 360×780, ${rota} não rola na horizontal`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await entrar(page);
    await page.goto(rota);
    await aguardarCarga(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}
