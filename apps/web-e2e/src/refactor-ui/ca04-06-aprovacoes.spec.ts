import { expect, Page, test } from '@playwright/test';
import { criarSolicitacao, entrar, SEM_ALCADA, VIEWPORTS } from './apoio';

/**
 * Critérios 4, 5 (interface) e 6 (interface): Aprovações com abas Pendentes/Histórico.
 * O decisor é o acesso de desenvolvedor (SUPER_USER, aprovador em PAPEIS_APROVADORES).
 */

const ACOES = ['acao-aprovar', 'acao-rejeitar', 'acao-ajuste'];

async function abrirPendente(page: Page, codigo: string): Promise<void> {
  await page.goto('/aprovacoes');
  await page.getByTestId('aba-pendentes').click();
  await page.getByTestId('table-row').filter({ hasText: codigo }).click();
  await expect(page.getByTestId('drawer')).toBeVisible();
}

for (const vp of VIEWPORTS) {
  test.describe(`CA-4 Pendentes → Histórico (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('o Kanban não existe mais: a tela tem as abas Pendentes e Histórico', async ({ page }) => {
      await entrar(page);
      await page.goto('/aprovacoes');
      await expect(page.getByTestId('aba-pendentes')).toBeVisible();
      await expect(page.getByTestId('aba-historico')).toBeVisible();
      await expect(page.getByTestId('table')).toBeVisible();
    });

    test('depois de aprovar, a linha sai de Pendentes sem recarregar e aparece em Histórico', async ({
      page,
      request,
    }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await abrirPendente(page, codigo);

      // Marca a janela: se a página recarregar, a marca some.
      await page.evaluate(() => ((window as unknown as { __semReload: boolean }).__semReload = true));

      await page.getByTestId('acao-aprovar').click();
      const confirmar = page.getByRole('button', { name: /Confirmar/i });
      if (await confirmar.isVisible().catch(() => false)) await confirmar.click();

      await expect(page.getByTestId('table-row').filter({ hasText: codigo })).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __semReload?: boolean }).__semReload)).toBe(true);

      await page.getByTestId('aba-historico').click();
      await expect(page.getByTestId('table-row').filter({ hasText: codigo })).toHaveCount(1);
    });

    test('no Histórico o drawer é só leitura: as ações não existem no DOM', async ({ page, request }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await abrirPendente(page, codigo);
      await page.getByTestId('acao-aprovar').click();
      const confirmar = page.getByRole('button', { name: /Confirmar/i });
      if (await confirmar.isVisible().catch(() => false)) await confirmar.click();
      await page.getByTestId('drawer-close').click().catch(() => undefined);

      await page.getByTestId('aba-historico').click();
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();
      await expect(page.getByTestId('drawer')).toBeVisible();
      for (const acao of ACOES) await expect(page.getByTestId(acao)).toHaveCount(0);
    });
  });

  test.describe(`CA-5 Justificativa obrigatória na interface (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const [acao, caso, valor] of [
      ['acao-rejeitar', 'vazia', ''],
      ['acao-rejeitar', 'só com espaços', '          '],
      ['acao-rejeitar', 'com 9 caracteres após o trim', '  Sem verba  '],
      ['acao-ajuste', 'só com espaços', '            '],
    ] as const) {
      test(`${acao}: justificativa ${caso} mantém o confirmar desabilitado e mostra decisao-erro`, async ({
        page,
        request,
      }) => {
        const { codigo } = await criarSolicitacao(request);
        await entrar(page);
        await abrirPendente(page, codigo);
        await page.getByTestId(acao).click();

        const campo = page.getByTestId('decisao-justificativa');
        await campo.fill(valor);
        await campo.blur();
        await expect(page.getByTestId('decisao-erro')).toBeVisible();
        await expect(page.getByRole('button', { name: /Confirmar/i })).toBeDisabled();
      });
    }

    test('acao-rejeitar: justificativa com 10+ caracteres úteis habilita o confirmar e esconde o erro', async ({
      page,
      request,
    }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await abrirPendente(page, codigo);
      await page.getByTestId('acao-rejeitar').click();
      await page.getByTestId('decisao-justificativa').fill('Fora do orçamento');
      await expect(page.getByTestId('decisao-erro')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Confirmar/i })).toBeEnabled();
    });
  });

  test.describe(`CA-6 Sem alçada não vê as ações (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('usuário SOLICITANTE (approvalLimit 0) não vê acao-aprovar, acao-rejeitar nem acao-ajuste', async ({
      page,
      request,
    }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page, SEM_ALCADA);
      await page.goto('/aprovacoes');

      // Ou a solicitação nem aparece para ele, ou aparece sem as ações.
      const linha = page.getByTestId('table-row').filter({ hasText: codigo });
      if ((await linha.count()) > 0) {
        await linha.click();
        await expect(page.getByTestId('drawer')).toBeVisible();
      }
      for (const acao of ACOES) await expect(page.getByTestId(acao)).toHaveCount(0);
    });
  });
}
