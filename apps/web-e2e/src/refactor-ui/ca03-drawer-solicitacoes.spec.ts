import { expect, test } from '@playwright/test';
import { criarSolicitacao, entrar, testIdsFilhos, VIEWPORTS } from './apoio';

/** Critério 3: drawer de Solicitações com os 7 itens na ordem e link para a trilha de auditoria. */

const ORDEM = [
  'detalhe-titulo',
  'detalhe-solicitante',
  'detalhe-valor',
  'detalhe-categoria',
  'detalhe-fluxo',
  'detalhe-historico',
  'detalhe-link-auditoria',
];

for (const vp of VIEWPORTS) {
  test.describe(`CA-3 Drawer de Solicitações (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('o drawer mostra os 7 itens exatamente na ordem pedida', async ({ page, request }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto('/solicitacoes');

      await page.getByTestId('table-row').filter({ hasText: codigo }).click();
      await expect(page.getByTestId('drawer')).toBeVisible();

      expect(await testIdsFilhos(page, 'detalhe-solicitacao')).toEqual(ORDEM);
      for (const id of ORDEM) await expect(page.getByTestId(id)).toBeVisible();
    });

    test('o Histórico do drawer usa a timeline compacta, e o AlertaRisco não vira item novo na lista', async ({
      page,
      request,
    }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto('/solicitacoes');
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();

      await expect(page.getByTestId('detalhe-historico').getByTestId('timeline')).toBeVisible();
      const filhos = await testIdsFilhos(page, 'detalhe-solicitacao');
      expect(filhos).not.toContain('alerta-risco');
      expect(filhos).toHaveLength(7);
    });

    test('o link de auditoria leva a /auditoria?solicitacaoId=<id> e abre a trilha daquele pedido', async ({
      page,
      request,
    }) => {
      const { id, codigo } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto('/solicitacoes');
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();

      const link = page.getByTestId('detalhe-link-auditoria');
      const destino = link.locator('xpath=self::a | .//a').first();
      await destino.click();
      await expect(page).toHaveURL(new RegExp(`/auditoria\\?solicitacaoId=${id}$`));
      await expect(page.getByTestId('timeline')).toBeVisible();
    });

    test('o drawer cabe na largura da tela', async ({ page, request }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto('/solicitacoes');
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();
      const caixa = await page.getByTestId('drawer').boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.width).toBeLessThanOrEqual(vp.width);
    });
  });
}
