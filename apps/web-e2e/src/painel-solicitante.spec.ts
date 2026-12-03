import { APIRequestContext, expect, Page, test } from '@playwright/test';

/** Painel inicial do solicitante (#200): precisa de você, em análise e concluídos. */

const API = 'http://localhost:3000/api';

/** JWT sem assinatura (fora de produção a API aceita), igual ao de detalhes-solicitacao.spec.ts. */
function token(payload: Record<string, unknown>): string {
  const base64 = (obj: object) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const corpo = { tenantId: 'startop', exp: Math.floor(Date.now() / 1000) + 3600, ...payload };
  return `${base64({ alg: 'none', typ: 'JWT' })}.${base64(corpo)}.assinatura`;
}

// O solicitante da seed (scripts/seed.ts): os pedidos criados aqui ficam sendo dele.
const comoSolicitante = {
  Authorization: `Bearer ${token({ uid: 'startop-solicitante-01', role: 'SOLICITANTE' })}`,
};
const comoCfo = { Authorization: `Bearer ${token({ uid: 'e2e-cfo', role: 'DIRETOR_CFO' })}` };

async function entrarComoSolicitante(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill('solicitante@startop.test');
  await page.locator('#password').fill('123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  // No primeiro login o boas-vindas abre depois de 600 ms e cobre o painel.
  const explorar = page.getByRole('button', { name: 'Explorar sozinho' });
  const abriu = await explorar
    .waitFor({ state: 'visible', timeout: 3_000 })
    .then(() => true)
    .catch(() => false);
  if (abriu) await explorar.click();
}

async function criarPedido(
  request: APIRequestContext,
  marcador: string,
  emAjuste: boolean,
): Promise<string> {
  const centro = await request.post(`${API}/centros-custo`, {
    headers: comoCfo,
    data: { name: `Centro E2E Painel ${marcador}` },
  });
  expect(centro.status()).toBe(201);
  const criada = await request.post(`${API}/solicitacoes`, {
    headers: comoSolicitante,
    data: {
      centroCustoId: ((await centro.json()) as { id: string }).id,
      categoria: 'MATERIAL_ESCRITORIO',
      valor: 300,
      justificativa: `${marcador} material de escritório para o teste do painel do solicitante`,
    },
  });
  expect(criada.status()).toBe(201);
  const pedido = (await criada.json()) as { id: string; versao: number };
  if (emAjuste) {
    const ajuste = await request.post(`${API}/solicitacoes/${pedido.id}/ajuste`, {
      headers: comoCfo,
      data: { versao: pedido.versao, motivo: 'Anexar os três orçamentos comparativos' },
    });
    expect(ajuste.status()).toBe(200);
  }
  return pedido.id;
}

test.describe('#200 — Painel do solicitante', () => {
  test('CA-02.4: o pedido recém-criado aparece em "Em análise", sem indicadores de gestão', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-PAINEL-${Date.now()}`;
    await criarPedido(request, marcador, false);
    await entrarComoSolicitante(page);

    const painel = page.getByTestId('painel-solicitante');
    await expect(painel).toBeVisible();
    const emAnalise = painel.getByTestId('bloco-em-analise');
    await expect(emAnalise).toContainText(marcador);
    await expect(emAnalise.locator('button', { hasText: marcador })).toContainText(/Aprovação 1 de \d+/);
    await expect(page.locator('.dashboard-kpis-grid')).toHaveCount(0);
    await expect(page.getByText('Trilha Criptográfica')).toHaveCount(0);
  });

  test('CA-12.3: o pedido em ajuste aparece em "Precisa de você" e "Corrigir pedido" abre o detalhe', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-PAINEL-AJ-${Date.now()}`;
    const id = await criarPedido(request, marcador, true);
    await entrarComoSolicitante(page);

    const bloco = page.getByTestId('bloco-precisa-de-voce');
    const cartao = bloco.locator('.pedido', { hasText: marcador });
    await expect(cartao).toBeVisible();

    // O banner conta só os pedidos da pessoa, como o painel: a API devolve os do tenant inteiro.
    const meus = await bloco.locator('.pedido').count();
    await expect(page.getByRole('button', { name: `Ajustar Pedidos (${meus})` })).toBeVisible();

    await cartao.getByRole('button', { name: 'Corrigir pedido' }).click();

    await expect(page).toHaveURL(new RegExp(`/solicitacoes\\?abrir=${id}`));
    const modal = page.getByRole('dialog', { name: new RegExp(id, 'i') });
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('banner-ajuste')).toContainText('Anexar os três orçamentos comparativos');
  });
});
