import { expect, Page, test } from '@playwright/test';

/**
 * Editor de Fluxo (#196, US-01): cabeçalho sem sobreposição, sem o campo "Unidade"
 * e abrindo no último modo usado.
 */

async function entrar(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill('dev@alcadas.com');
  await page.locator('#password').fill('dev123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function abrirEditor(page: Page): Promise<void> {
  await page.goto('/alcadas/editor/ALC-102');
  await expect(page.locator('[data-testid="flow-actions-audit-view"]')).toBeVisible();
}

for (const largura of [1366, 360]) {
  test(`CA-01.1: em ${largura} px, o título do fluxo fica acima dos rótulos e não há "Unidade"`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    await entrar(page);
    await abrirEditor(page);
    await page.locator('[data-testid="btn-mode-simple"]').click();
    await expect(page.locator('[data-testid="flow-meta-grid"]')).toBeVisible();

    const grade = page.locator('[data-testid="flow-meta-grid"]');
    await expect(grade.locator('.meta-field-label')).toHaveText([
      'Departamento',
      'Categoria',
      'Status',
      'Teto calculado',
    ]);
    await expect(page.locator('#flowCompSelect')).toHaveCount(0);

    const titulo = await page.locator('.toolbar-left-group').boundingBox();
    const primeiroRotulo = await grade.locator('.meta-field-label').first().boundingBox();
    expect(titulo).not.toBeNull();
    expect(primeiroRotulo).not.toBeNull();
    if (!titulo || !primeiroRotulo) return;
    // Pelo menos 8 px de respiro entre o grupo do título e os rótulos da grade
    expect(titulo.y + titulo.height + 8).toBeLessThanOrEqual(primeiroRotulo.y);
  });
}

test('CA-01.1: o editor reabre no último modo escolhido', async ({ page }) => {
  await entrar(page);
  await abrirEditor(page);
  await expect(page.locator('[data-testid="flow-actions-audit-view"]')).toBeVisible();

  await page.locator('[data-testid="btn-mode-simple"]').click();
  await expect(page.locator('[data-testid="flow-simple-editor"]')).toBeVisible();

  await page.reload();
  await expect(page.locator('[data-testid="flow-simple-editor"]')).toBeVisible();
  await expect(page.locator('[data-testid="btn-mode-simple"]')).toHaveAttribute('aria-selected', 'true');

  await page.locator('[data-testid="btn-mode-advanced"]').click();
  await page.reload();
  await expect(page.locator('[data-testid="flow-actions-audit-view"]')).toBeVisible();
});
