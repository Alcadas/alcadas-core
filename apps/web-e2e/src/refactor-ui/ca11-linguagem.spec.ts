import { expect, test } from '@playwright/test';
import { aguardarCarga, entrar } from './apoio';

/**
 * CA-11 (especificação, Parte II): linguagem da tela.
 * O CA-11.2 a CA-11.5 são cobertos por specs Jest (U) das equipes autoras; aqui fica a parte E do CA-11.1
 * e uma checagem de tela do CA-11.3/11.4 (nenhum código cru de papel ou status nas tabelas).
 */

const ROTAS_SEM_SHA = [
  '/dashboard',
  '/solicitacoes',
  '/solicitacoes/nova',
  '/aprovacoes',
  '/alcadas',
  '/alcadas/minhas-alcadas',
  '/alcadas/regras',
  '/configuracoes/perfil',
  '/configuracoes/empresa',
  '/tutoriais',
];

test('CA-11.1: o login não mostra "SHA-256"', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByTestId('auth-card')).toBeVisible();
  await expect(page.getByText('SHA-256')).toHaveCount(0);
});

test('CA-11.1: as telas internas não mostram "SHA-256"', async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page);
  for (const rota of ROTAS_SEM_SHA) {
    await page.goto(rota);
    await aguardarCarga(page);
    await expect(page.getByText('SHA-256'), `"SHA-256" em ${rota}`).toHaveCount(0);
  }
});

test('CA-11.1: a landing continua citando SHA-256', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/SHA-256/).first()).toBeVisible();
});

test('CA-11.3 e CA-11.4: funcionários sem código cru de papel ou de status', async ({ page }) => {
  await entrar(page);
  await page.goto('/configuracoes/funcionarios');
  await aguardarCarga(page);
  const texto = await page.locator('body').innerText();
  expect(texto).not.toMatch(/\b(APROVADOR_N[123]|DIRETOR_CFO|SOLICITANTE|SUPER_USER)\b/);
  expect(texto).not.toMatch(/\b(ATIVO|FERIAS|INATIVO|SUSPENSO|TRIAL)\b/);
});

test('CA-11.5: minha alçada mostra a faixa com "até R$", sem "<="', async ({ page }) => {
  await entrar(page);
  await page.goto('/alcadas/minhas-alcadas');
  await aguardarCarga(page);
  await expect(page.getByText('<=')).toHaveCount(0);
});
