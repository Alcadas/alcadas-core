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

// O mesmo uid do acesso de desenvolvedor (main.ts): a solicitação fica sendo dele.
const comoDev = { Authorization: `Bearer ${token({ uid: 'dev-master', role: 'SOLICITANTE' })}` };
const comoCfo = { Authorization: `Bearer ${token({ uid: 'e2e-cfo', role: 'DIRETOR_CFO' })}` };

/**
 * Centro de custo cadastrado pelo CFO para estes testes: a API recusa um centro que não existe
 * no tenant (alcadas-core#169).
 */
let centroDeCusto: string | undefined;
async function centroDosTestes(request: APIRequestContext): Promise<string> {
  if (!centroDeCusto) {
    const criado = await request.post(`${API}/centros-custo`, {
      headers: comoCfo,
      data: { name: `Centro E2E Detalhes ${Date.now()}` },
    });
    expect(criado.status()).toBe(201);
    centroDeCusto = ((await criado.json()) as { id: string }).id;
  }
  return centroDeCusto;
}

/** Cria uma solicitação do usuário dev e, se pedido, devolve para ajuste (T04). */
async function criarSolicitacao(
  request: APIRequestContext,
  marcador: string,
  emAjuste: boolean,
): Promise<{ id: string; valor: number }> {
  const valor = 100 + (Date.now() % 800);
  const criada = await request.post(`${API}/solicitacoes`, {
    headers: comoDev,
    data: {
      centroCustoId: await centroDosTestes(request),
      categoria: 'MATERIAL_ESCRITORIO',
      valor,
      justificativa: `${marcador} compra de material de escritório para o teste da tela de detalhes`,
    },
  });
  expect(criada.status()).toBe(201);
  const solicitacao = (await criada.json()) as { id: string; versao: number };

  if (emAjuste) {
    const ajuste = await request.post(`${API}/solicitacoes/${solicitacao.id}/ajuste`, {
      headers: comoCfo,
      data: { versao: solicitacao.versao, motivo: 'Anexar os três orçamentos comparativos' },
    });
    expect(ajuste.status()).toBe(200);
  }
  return { id: solicitacao.id, valor };
}

async function abrirDetalhes(page: Page, marcador: string, id: string) {
  await page.goto('/solicitacoes');
  await expect(page.getByText('Carregando…')).toHaveCount(0);
  await page.getByTestId('table-row').filter({ hasText: marcador }).click();
  const modal = page.getByRole('dialog', { name: new RegExp(id, 'i') });
  await expect(modal).toBeVisible();
  return modal;
}

test.describe('#120 — Tela de detalhes da solicitação (modal)', () => {
  test('abre como modal, mostra os destaques vindos da API e fecha com Esc', async ({ page, request }) => {
    const marcador = `E2E-DET-${Date.now()}`;
    const { id } = await criarSolicitacao(request, marcador, false);
    await entrar(page);

    const modal = await abrirDetalhes(page, marcador, id);

    await expect(modal).toContainText(`#${id.toUpperCase()}`);
    await expect(modal.getByRole('button', { name: /Copiar código/ })).toBeVisible();
    // Rótulos do modal reorganizado no #151 (card do fluxo) e em linguagem simples no #180 (histórico).
    for (const rotulo of ['Valor', 'Solicitante', 'Categoria', 'Fluxo em Andamento', 'Histórico do pedido']) {
      await expect(modal).toContainText(rotulo);
    }
    await expect(modal).toContainText(marcador);
    // Nada inventado: a API não guarda anexos, então o arquivo de exemplo não pode aparecer.
    await expect(modal).not.toContainText('Cotacao_Orcamento_Fornecedor.pdf');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
  });

  test('autor cancela a solicitação EM_AJUSTE com confirmação e ela fica REJEITADA na API (T06)', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-CANC-${Date.now()}`;
    const { id } = await criarSolicitacao(request, marcador, true);
    await entrar(page);

    const modal = await abrirDetalhes(page, marcador, id);

    await modal.getByRole('button', { name: 'Cancelar solicitação' }).click();
    await expect(modal).toContainText('Nada é apagado');
    // "Voltar" desiste sem mudar nada.
    await modal.getByRole('button', { name: 'Voltar' }).click();
    await expect(modal.getByRole('button', { name: 'Confirmar cancelamento' })).toHaveCount(0);

    await modal.getByRole('button', { name: 'Cancelar solicitação' }).click();
    await modal.getByLabel('Motivo (opcional)').fill('Compra não é mais necessária');
    await modal.getByRole('button', { name: 'Confirmar cancelamento' }).click();

    await expect(page.getByText(/cancelada\. O registro continua na trilha/)).toBeVisible();
    await expect(modal.getByRole('button', { name: 'Cancelar solicitação' })).toHaveCount(0);

    // Exclusão lógica: a solicitação continua existindo, agora REJEITADA, e o evento está na trilha.
    const atual = await request.get(`${API}/solicitacoes/${id}`, { headers: comoCfo });
    expect(atual.status()).toBe(200);
    expect(await atual.json()).toMatchObject({ status: 'REJEITADA', decididoPorId: 'dev-master' });

    const trilha = await request.get(`${API}/solicitacoes/${id}/trilha`, { headers: comoCfo });
    const elos = (await trilha.json()) as Array<{ tipoEvento: string; payload: Record<string, unknown> }>;
    expect(elos[elos.length - 1]).toMatchObject({
      tipoEvento: 'REJEICAO',
      payload: { transicao: 'T06', desistencia: true },
    });
  });
});

test.describe('#180 — Pedido devolvido para ajuste (US-11)', () => {
  test('CA-12.3: o autor vê o motivo do aprovador no topo e "Corrigir pedido" abre a edição', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-AJ-${Date.now()}`;
    const { id } = await criarSolicitacao(request, marcador, true);
    await entrar(page);

    const modal = await abrirDetalhes(page, marcador, id);

    const banner = modal.getByTestId('banner-ajuste');
    await expect(banner).toContainText('O que precisa ser corrigido');
    await expect(banner).toContainText('Anexar os três orçamentos comparativos');
    // O papel aparece pelo nome, não pelo código da API (DIRETOR_CFO).
    await expect(banner).toContainText('Pedido por Diretoria / CFO');
    await expect(modal).not.toContainText('DIRETOR_CFO');
    await expect(modal).not.toContainText('SHA-256');

    await banner.getByRole('button', { name: 'Corrigir pedido' }).click();
    await expect(page.getByRole('dialog', { name: new RegExp(`Editar Solicitação #${id}`, 'i') })).toBeVisible();
  });

  test('CA-03.3: o andamento mostra a aprovação atual aguardando ajuste e as seguintes pendentes', async ({
    page,
    request,
  }) => {
    const marcador = `E2E-AND-${Date.now()}`;
    const { id } = await criarSolicitacao(request, marcador, true);
    await entrar(page);

    const modal = await abrirDetalhes(page, marcador, id);
    const progresso = modal.getByTestId('progresso-aprovacao');
    await progresso.scrollIntoViewIfNeeded();

    // A Submissão é o ponto de partida: a contagem começa na primeira aprovação.
    await expect(progresso.getByTestId('progresso-resumo')).toHaveText(/^Aprovação 1 de \d+$/);
    await expect(modal.getByTestId('resumo-andamento')).toHaveText(/^Aprovação 1 de \d+$/);

    const estados = await progresso.getByTestId('progresso-estado').allTextContents();
    expect(estados[0]).toBe('Enviado');
    expect(estados[1]).toBe('Aguardando ajuste');
    expect(estados.slice(2).every((e) => e === 'Pendente')).toBe(true);

    // Stepper da refatoração (CA-14.1): o estado também vem em data-estado, para o estilo e o teste.
    const dataEstado = await progresso
      .getByTestId('progresso-etapa')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-estado')));
    expect(dataEstado[0]).toBe('concluida');
    expect(dataEstado[1]).toBe('ajuste');
    expect(dataEstado.slice(2).every((e) => e === 'pendente')).toBe(true);

    const atual = progresso.locator('[aria-current="step"]');
    await expect(atual).toHaveCount(1);
    await expect(atual).toContainText('Aguardando ajuste');
    await expect(atual.getByTestId('progresso-parado')).toContainText('Parado há');
  });

  test('CA-03.3: em 360 px as etapas ficam empilhadas, sem rolagem horizontal', async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const marcador = `E2E-AND360-${Date.now()}`;
    const { id } = await criarSolicitacao(request, marcador, true);
    await entrar(page);

    const modal = await abrirDetalhes(page, marcador, id);
    const progresso = modal.getByTestId('progresso-aprovacao');
    await progresso.scrollIntoViewIfNeeded();

    const passos = progresso.getByTestId('progresso-etapa');
    const primeira = await passos.nth(0).boundingBox();
    const segunda = await passos.nth(1).boundingBox();
    expect(primeira && segunda).toBeTruthy();
    if (!primeira || !segunda) return;
    expect(segunda.y).toBeGreaterThan(primeira.y + primeira.height - 1);

    const transborda = await progresso.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(transborda).toBe(false);
  });
});
