import { APIRequestContext, expect, Page, test } from '@playwright/test';

const API = 'http://localhost:3000/api';

async function entrar(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill('dev@alcadas.com');
  await page.locator('#password').fill('dev123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** JWT sem assinatura (fora de produção a API aceita), igual ao de solicitacoes.spec.ts. */
function token(payload: Record<string, unknown>): string {
  const base64 = (obj: object) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const corpo = { tenantId: 'startop', exp: Math.floor(Date.now() / 1000) + 3600, ...payload };
  return `${base64({ alg: 'none', typ: 'JWT' })}.${base64(corpo)}.assinatura`;
}

// O mesmo uid do acesso de desenvolvedor (main.ts): os pedidos ficam sendo dele.
const comoDev = { Authorization: `Bearer ${token({ uid: 'dev-master', role: 'SOLICITANTE' })}` };
const comoCfo = { Authorization: `Bearer ${token({ uid: 'e2e-cfo', role: 'DIRETOR_CFO' })}` };

/** Centro só deste teste, para a janela de 30 dias não somar pedidos de outros specs (#169). */
async function criarCentro(request: APIRequestContext): Promise<{ id: string; nome: string }> {
  const nome = `Centro E2E Repetir ${Date.now()}`;
  const criado = await request.post(`${API}/centros-custo`, { headers: comoCfo, data: { name: nome } });
  expect(criado.status()).toBe(201);
  return { id: ((await criado.json()) as { id: string }).id, nome };
}

async function criarPedido(
  request: APIRequestContext,
  centroCustoId: string,
  valor: number,
  justificativa: string,
): Promise<{ id: string; versao: number }> {
  const criada = await request.post(`${API}/solicitacoes`, {
    headers: comoDev,
    data: { centroCustoId, categoria: 'MATERIAL_ESCRITORIO', valor, justificativa },
  });
  expect(criada.status()).toBe(201);
  return (await criada.json()) as { id: string; versao: number };
}

test.describe('#202 — Pedir novamente', () => {
  test('CA-02.1: repete título, centro e categoria; valor e justificativa voltam em branco e o pedido novo vai para a API', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-REP-${Date.now()}`;
    const centro = await criarCentro(request);

    // Um pedido em análise no mesmo centro e categoria entra no aviso de 30 dias (RF05).
    await criarPedido(request, centro.id, 300, `Outro pedido ${marcador} — compra do mesmo material de escritório`);

    // O pedido de origem termina rejeitado: devolvido para ajuste e cancelado pelo autor (T06).
    const origem = await criarPedido(
      request,
      centro.id,
      250,
      `${marcador} — Reposição mensal de papel e toner da recepção`,
    );
    const ajuste = await request.post(`${API}/solicitacoes/${origem.id}/ajuste`, {
      headers: comoCfo,
      data: { versao: origem.versao, motivo: 'Faltou a cotação' },
    });
    expect(ajuste.status()).toBe(200);
    const cancelado = await request.post(`${API}/solicitacoes/${origem.id}/cancelar`, {
      headers: comoDev,
      data: { versao: origem.versao + 1, motivo: 'Vou pedir de novo no mês que vem' },
    });
    expect(cancelado.status()).toBe(200);

    await entrar(page);
    await page.goto('/solicitacoes');
    await expect(page.getByText('Carregando…')).toHaveCount(0);
    await page.getByTestId('table-row').filter({ hasText: `${marcador} — Reposição` }).click();
    const detalhe = page.getByRole('dialog', { name: new RegExp(origem.id, 'i') });
    await detalhe.getByTestId('btn-pedir-novamente').click();

    const modal = page.getByRole('dialog', { name: 'Pedir novamente' });
    await expect(modal).toBeVisible();
    await expect(modal.locator('#createTituloInput')).toHaveValue(marcador);
    await expect(modal.locator('#createCcSelect')).toHaveValue(centro.id);
    await expect(modal.locator('#createCategoriaSelect')).toHaveValue('MATERIAL_ESCRITORIO');
    await expect(modal.locator('#createValorInput')).toHaveValue('');
    await expect(modal.locator('#createJustificativaInput')).toHaveValue('');
    await expect(modal.getByTestId('justificativa-anterior')).toContainText(
      'Reposição mensal de papel e toner da recepção',
    );
    // O rejeitado não conta; o outro pedido em análise, sim (CA-06.2).
    await expect(modal.getByTestId('aviso-fracionamento')).toContainText('1 pedido neste centro');
    await expect(modal.getByTestId('aviso-fracionamento')).toContainText('R$ 300,00');

    // Em branco, o envio é bloqueado como num pedido novo (CA-02.1).
    await modal.getByRole('button', { name: 'Submeter para Aprovação' }).click();
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Informe a justificativa');

    await modal.locator('#createJustificativaInput').fill('Reposição de dezembro, com a cotação anexada por e-mail');
    await modal.locator('#createValorInput').pressSequentially('28000'); // R$ 280,00
    await modal.getByRole('button', { name: 'Submeter para Aprovação' }).click();
    await expect(modal).toBeHidden();

    // O pedido novo é outro documento, com o título de volta na frente da justificativa.
    const lista = await request.get(`${API}/solicitacoes?status=PENDENTE&page=1&limit=50`, { headers: comoCfo });
    expect(lista.status()).toBe(200);
    const pedidos = (await lista.json()) as Array<{
      id: string;
      justificativa: string;
      centroCustoId: string;
      categoria: string;
      valor: number;
    }>;
    const novo = pedidos.find((p) => p.justificativa.startsWith(`${marcador} — Reposição de dezembro`));
    expect(novo).toMatchObject({ centroCustoId: centro.id, categoria: 'MATERIAL_ESCRITORIO', valor: 280 });
  });
});
