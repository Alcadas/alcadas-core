import { expect, Locator, Page, test } from '@playwright/test';
import { aguardarCarga, criarSolicitacao, entrar } from './apoio';

/**
 * CA-14.3 (especificação, Parte II, seção 10.4): o Stepper da trilha fica na horizontal em 1440 px
 * e empilhado em 360 px, no detalhe de /solicitacoes e no painel de /aprovacoes.
 * Os estados e rótulos (CA-14.1/14.2) têm spec Jest no ProgressoAprovacaoComponent.
 */

type Caixa = { left: number; top: number; right: number };

async function caixasDasEtapas(progresso: Locator): Promise<Caixa[]> {
  return progresso.getByTestId('progresso-etapa').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right };
    }),
  );
}

async function abrirStepper(page: Page, rota: string, codigo: string): Promise<Locator> {
  await page.goto(rota);
  await aguardarCarga(page);
  await page.getByTestId('table-row').filter({ hasText: codigo }).first().click();
  const progresso = page.getByTestId('progresso-aprovacao').first();
  await expect(progresso).toBeVisible();
  await progresso.scrollIntoViewIfNeeded();
  return progresso;
}

for (const rota of ['/solicitacoes', '/aprovacoes']) {
  test(`CA-14.3: em 1440×950, as etapas do Stepper em ${rota} ficam na horizontal`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 950 });
    const { codigo } = await criarSolicitacao(request, { valor: 6000, solicitanteUid: 'dev-master' });
    await entrar(page);
    const progresso = await abrirStepper(page, rota, codigo);

    // O drawer abre com animação: mede depois que as posições param de mudar.
    await expect.poll(async () => (await caixasDasEtapas(progresso)).length).toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => {
        const c = await caixasDasEtapas(progresso);
        const mesmaLinha = c.every((e) => Math.abs(e.top - c[0].top) <= 2);
        const crescente = c.every((e, i) => i === 0 || e.left > c[i - 1].left);
        return mesmaLinha && crescente;
      })
      .toBe(true);
  });

  test(`CA-14.3: em 360×780, as etapas do Stepper em ${rota} ficam empilhadas e cabem na tela`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const { codigo } = await criarSolicitacao(request, { valor: 6000, solicitanteUid: 'dev-master' });
    await entrar(page);
    const progresso = await abrirStepper(page, rota, codigo);

    await expect
      .poll(async () => {
        const c = await caixasDasEtapas(progresso);
        const empilhado = c.every((e, i) => i === 0 || e.top > c[i - 1].top);
        const cabe = c.every((e) => e.right <= 360);
        return c.length >= 2 && empilhado && cabe;
      })
      .toBe(true);
  });
}

test('CA-14.1/14.2: no detalhe, a etapa atual tem aria-current e nenhum papel aparece como código', async ({
  page,
  request,
}) => {
  const { codigo } = await criarSolicitacao(request, { valor: 6000, solicitanteUid: 'dev-master' });
  await entrar(page);
  const progresso = await abrirStepper(page, '/solicitacoes', codigo);

  const estados = await progresso
    .getByTestId('progresso-etapa')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-estado')));
  expect(estados.every((e) => ['concluida', 'atual', 'ajuste', 'rejeitada', 'pendente'].includes(e ?? ''))).toBe(
    true,
  );
  await expect(progresso.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(progresso.locator('[aria-current="step"]')).toHaveAttribute('data-estado', 'atual');
  await expect(progresso.getByTestId('progresso-resumo')).toHaveText(/^Aprovação 1 de \d+$/);
  await expect(progresso).not.toContainText(/APROVADOR_N[123]/);
});
