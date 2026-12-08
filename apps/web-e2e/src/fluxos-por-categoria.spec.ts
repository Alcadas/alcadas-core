import { expect, Page, test } from '@playwright/test';

async function entrar(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill('dev@alcadas.com');
  await page.locator('#password').fill('dev123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('Fluxos de alçada automáticos por categoria', () => {
  test('gestor cria fluxo pelo questionário (teto R$ 10.000) e pedidos acima/abaixo do teto seguem a regra', async ({
    page,
  }) => {
    await entrar(page);
    await page.goto('/alcadas/minhas-alcadas');

    // Abre o questionário de criação
    await page.locator('[data-testid="btn-nova-alcada"]').click();
    await expect(page.locator('[data-testid="fq-step-1"]')).toBeVisible();

    const nomeFluxo = `Equipamentos E2E ${Date.now()}`;
    await page.locator('#fq-nome').fill(nomeFluxo);
    await page.locator('#fq-cat').selectOption('EQUIPAMENTOS');
    await page.locator('[data-testid="fq-next-btn"]').click();

    // Passo 2: teto de R$ 10.000
    await expect(page.locator('[data-testid="fq-step-2"]')).toBeVisible();
    await page.locator('#fq-teto').fill('10000');
    await page.locator('[data-testid="fq-next-btn"]').click();

    // Passo 3: revisão + simulador
    await expect(page.locator('[data-testid="fq-step-3"]')).toBeVisible();
    await page.locator('#fq-sim-valor').fill('12000');
    await expect(page.locator('[data-testid="fq-simulator"]')).toContainText('EM AJUSTE');

    await page.locator('#fq-sim-valor').fill('8000');
    await expect(page.locator('[data-testid="fq-simulator"]')).toContainText('Gerência');

    // Cria como rascunho ou ativo conforme disponibilidade de conflito no ambiente
    const btnAtivar = page.locator('[data-testid="fq-save-active-btn"]');
    if (await btnAtivar.isEnabled()) {
      await btnAtivar.click();
    } else {
      await page.locator('[data-testid="fq-save-draft-btn"]').click();
    }

    // Abre o editor na visualização estática Fluxo & Auditoria e alterna para Configurar com simulador ao vivo
    await expect(page).toHaveURL(/\/alcadas\/editor\//);
    await expect(page.locator('[data-testid="flow-actions-audit-view"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-actions-pipeline"]')).toBeVisible();
    await page.locator('[data-testid="btn-mode-simple"]').click();
    await expect(page.locator('[data-testid="flow-meta-grid"]')).toBeVisible();
    await expect(page.locator('[data-testid="flow-simple-editor"]')).toBeVisible();
    await expect(page.locator('[data-testid="editor-live-simulator"]')).toBeVisible();
    await expect(page.getByText('Modelos Prontos')).toHaveCount(0);
  });
});
