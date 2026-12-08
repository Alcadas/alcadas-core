import { APIRequestContext, expect, Page } from '@playwright/test';

/**
 * Apoio dos testes de aceite da refatoração de UI/UX (docs/refactor-ui/especificacao.md).
 * Os seletores usam só os data-testid definidos na especificação (decisão A6), nunca classes CSS.
 */

export const API = 'http://localhost:3000/api';

/** Viewports exigidos pela definição de pronto (especificação, seção 8). */
export const VIEWPORTS = [
  { nome: 'desktop', width: 1280, height: 800 },
  { nome: 'mobile', width: 375, height: 812 },
] as const;

/** Viewports da Parte II da especificação (CA-13 a CA-19, seção 14). */
export const VIEWPORTS_REFATORACAO = [
  { nome: 'desktop', width: 1440, height: 950 },
  { nome: 'mobile', width: 360, height: 780 },
] as const;

export const DEV = { email: 'dev@alcadas.com', senha: 'dev123456' };

const AUTH_ADMIN = 'http://localhost:9099/identitytoolkit.googleapis.com/v1/projects/demo-alcadas';

/**
 * Cria (ou regrava) um usuário no Auth Emulator com o papel pedido. O CI não roda a seed:
 * só o dev@alcadas.com existe, então quem entra com outro papel cria o próprio usuário.
 */
export async function garantirUsuario(
  request: APIRequestContext,
  role: string,
): Promise<{ email: string; senha: string }> {
  const uid = `e2e-rui-${role.toLowerCase()}`;
  const usuario = { email: `${uid}@e2e.test`, senha: 'e2e-123456' };
  const dono = { Authorization: 'Bearer owner' };
  // Na segunda execução o usuário já existe e o emulador responde 400; as claims são regravadas.
  await request.post(`${AUTH_ADMIN}/accounts`, {
    headers: dono,
    data: { localId: uid, email: usuario.email, password: usuario.senha },
  });
  const claims = await request.post(`${AUTH_ADMIN}/accounts:update`, {
    headers: dono,
    data: {
      localId: uid,
      displayName: `E2E ${role}`,
      customAttributes: JSON.stringify({ tenantId: 'startop', role, roles: [role], name: `E2E ${role}` }),
    },
  });
  expect(claims.status()).toBe(200);
  return usuario;
}

/** Espera a tela sair do "Carregando…" antes de medir. */
export async function aguardarCarga(page: Page): Promise<void> {
  await expect(page.getByText('Carregando…')).toHaveCount(0, { timeout: 15_000 });
}

export function semRolagemHorizontal(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

/** Interseção (área em px²) entre duas caixas de getBoundingClientRect/boundingBox. */
export function intersecao(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const largura = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const altura = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, largura) * Math.max(0, altura);
}
/** Ana Clara Souza: papel SOLICITANTE, approvalLimit 0, ou seja, sem alçada (seed do settings.service). */
export const SEM_ALCADA = { email: 'ana.souza@startop.com.br', senha: '123456' };

export async function entrar(page: Page, usuario: { email: string; senha: string } = DEV): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(usuario.email);
  await page.locator('#password').fill(usuario.senha);
  // O botão se chama "Entrar" e existe "Entrar como Desenvolvedor" ao lado (#170).
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  // Fecha o boas-vindas do primeiro acesso (#109), se aparecer, para não cobrir a tela.
  const boasVindas = page.getByRole('dialog', { name: /Bem-vindo ao Alçadas/ });
  if (await boasVindas.isVisible({ timeout: 1_500 }).catch(() => false)) {
    await boasVindas.getByRole('button', { name: 'Explorar sozinho' }).click();
  }
}

/** JWT sem assinatura (aceito fora de produção), como em solicitacoes.spec.ts. */
export function token(role: string, uid = `e2e-${role.toLowerCase()}`): string {
  const base64 = (obj: object) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = { uid, tenantId: 'startop', role, roles: [role], exp: Math.floor(Date.now() / 1000) + 3600 };
  return `${base64({ alg: 'none', typ: 'JWT' })}.${base64(payload)}.assinatura`;
}

export function auth(role: string): Record<string, string> {
  return { Authorization: `Bearer ${token(role)}` };
}

/** Cria um centro de custo e uma solicitação PENDENTE pela API; devolve o id e um código único para achar a linha. */
export async function criarCentroCusto(request: APIRequestContext): Promise<string> {
  const sufixo = Date.now();
  const code = `RUI${sufixo % 100000}`;
  const cc = await request.post(`${API}/centros-custo`, {
    headers: auth('ADMIN'),
    data: { name: `CC refactor-ui ${sufixo}`, code },
  });
  expect(cc.status()).toBe(201);
  const corpo = await cc.json().catch(() => ({}));
  return (corpo?.id as string) ?? code;
}

export async function criarSolicitacao(
  request: APIRequestContext,
  opcoes: { valor?: number; centroCustoId?: string; fornecedor?: string; solicitanteUid?: string } = {},
): Promise<{ id: string; codigo: string; centroCustoId: string }> {
  const sufixo = Date.now();
  const valor = opcoes.valor ?? 400;
  const centroCustoId = opcoes.centroCustoId ?? (await criarCentroCusto(request));

  const codigo = `RUI-${sufixo}-${Math.floor(Math.random() * 1000)}`;
  const criada = await request.post(`${API}/solicitacoes`, {
    // solicitanteUid 'dev-master' faz o pedido ser do dev@alcadas.com (o uid do acesso de desenvolvedor).
    headers: { Authorization: `Bearer ${token('SOLICITANTE', opcoes.solicitanteUid)}` },
    data: {
      centroCustoId,
      valor,
      categoria: 'MATERIAL_ESCRITORIO',
      justificativa: `${codigo} compra de material para o teste de aceite da refatoração`,
      ...(opcoes.fornecedor ? { fornecedor: opcoes.fornecedor } : {}),
    },
  });
  expect(criada.status()).toBeLessThan(300);
  const corpo = await criada.json();
  return { id: (corpo.id ?? corpo.solicitacao?.id) as string, codigo, centroCustoId };
}

/** data-testid dos itens de detalhe de um contêiner, na ordem do DOM. */
export async function testIdsFilhos(page: Page, testIdPai: string): Promise<string[]> {
  return page
    .getByTestId(testIdPai)
    .first()
    .evaluate((el) =>
      Array.from(el.querySelectorAll('[data-testid^="detalhe-"]'))
        .map((c) => c.getAttribute('data-testid'))
        .filter((v): v is string => !!v),
    );
}

/** Contraste WCAG entre duas cores CSS rgb()/rgba(). */
export function contraste(corA: string, corB: string): number {
  const lum = (cor: string) => {
    const [r, g, b] = (cor.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [l1, l2] = [lum(corA), lum(corB)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}
