import { expect, Page, test } from '@playwright/test';
import { entrar, intersecao, VIEWPORTS_REFATORACAO } from './apoio';

/**
 * CA-17 (especificação, Parte II): Editor de Fluxo.
 * CA-48.4 (#196 e D4): sem preferência gravada, o editor abre no modo Simples.
 */

async function abrirEditor(page: Page): Promise<void> {
  await page.goto('/alcadas/editor/ALC-102');
  await expect(page.getByTestId('flow-simple-editor')).toBeVisible();
}

test('CA-48.4: sem modo gravado, o editor abre no modo Simples', async ({ page }) => {
  await entrar(page);
  await page.evaluate(() => localStorage.removeItem('alcadas.editorFluxo.modo'));
  await abrirEditor(page);
  await expect(page.getByTestId('btn-mode-advanced')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('btn-mode-simple')).toHaveAttribute('aria-selected', 'true');
});

for (const rota of ['/alcadas/editor/ALC-102', '/alcadas/novo']) {
  test(`CA-17.2: em ${rota}, não há "Unidade" e a barra tem Departamento, Categoria, Status e Teto`, async ({
    page,
  }) => {
    await entrar(page);
    await page.goto(rota);
    const grade = page.getByTestId('flow-meta-grid');
    await expect(grade).toBeVisible();
    await expect(grade.locator('.meta-field-label')).toHaveText([
      'Departamento',
      'Categoria',
      'Status',
      'Teto calculado',
    ]);
    await expect(page.locator('label, .meta-field-label, th').filter({ hasText: /^\s*Unidade\s*$/ })).toHaveCount(0);
  });
}

for (const vp of VIEWPORTS_REFATORACAO) {
  test(`CA-48.1 / CA-17.3: em ${vp.width}×${vp.height}, título e badges ficam acima dos rótulos`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await entrar(page);
    await abrirEditor(page);

    const grade = page.getByTestId('flow-meta-grid');
    await expect(grade).toBeVisible();

    const cabecalho = page.locator('.toolbar-left-group');
    const pecas = [
      ...(await cabecalho.locator('.flow-title-edit-wrap, .flow-readonly-title').all()),
      ...(await cabecalho.locator('.flow-code-chip, .version-chip').all()),
    ];
    expect(pecas.length, 'título, código e versão do fluxo precisam existir').toBe(3);

    const rotulos = await grade.locator('.meta-field-label').all();
    for (const peca of pecas) {
      const a = await peca.boundingBox();
      expect(a).not.toBeNull();
      for (const rotulo of rotulos) {
        const b = await rotulo.boundingBox();
        expect(b).not.toBeNull();
        expect(a!.y + a!.height, 'cabeçalho precisa ficar acima dos rótulos').toBeLessThanOrEqual(b!.y);
        expect(intersecao(a!, b!), 'cabeçalho sobreposto a um rótulo da barra').toBe(0);
      }
    }

    const transborda = await page
      .locator('.flow-meta-toolbar')
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(transborda, 'o cabeçalho do editor não pode rolar na horizontal').toBe(false);
  });
}
