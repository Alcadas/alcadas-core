import { expect, test } from '@playwright/test';
import { entrar } from './apoio';

/**
 * CA-16 (especificação, Parte II, seção 10.5): "Tentar novamente" repete a carga sem recarregar a página.
 * A API falha enquanto `falhar` for true; depois do clique, a mesma tela carrega sem nova navegação.
 * A contagem exata de chamadas ao método de carga (2) é do spec Jest (CA-16.1).
 */

const ROTAS = [
  '/delegacoes',
  '/alcadas/minhas-alcadas',
  '/alcadas/regras',
  '/configuracoes/perfil',
  '/configuracoes/empresa',
  '/configuracoes/departamentos',
  '/configuracoes/funcionarios',
];

for (const rota of ROTAS) {
  test(`CA-16.1/16.2: em ${rota}, "Tentar novamente" recarrega os dados sem recarregar a página`, async ({
    page,
  }) => {
    await entrar(page);

    let falhar = true;
    let chamadas = 0;
    await page.route('http://localhost:3000/api/**', async (rotaApi) => {
      // Só as leituras falham: o login e as escritas não fazem parte do teste.
      if (rotaApi.request().method() !== 'GET') return rotaApi.continue();
      chamadas += 1;
      if (falhar) return rotaApi.fulfill({ status: 503, body: '{"message":"indisponível"}' });
      return rotaApi.continue();
    });

    await page.goto(rota);
    await expect(page.getByTestId('estado-erro').first()).toBeVisible({ timeout: 15_000 });
    const botao = page.getByTestId('tentar-novamente').first();
    await expect(botao).toHaveText(/Tentar novamente/);

    let navegacoes = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navegacoes += 1;
    });
    const antes = chamadas;
    falhar = false;
    await botao.click();

    await expect(page.getByTestId('estado-erro')).toHaveCount(0, { timeout: 15_000 });
    expect(chamadas, 'o botão precisa chamar a API de novo').toBeGreaterThan(antes);
    expect(navegacoes, 'o botão não pode recarregar nem navegar').toBe(0);
    await expect(page).toHaveURL(new RegExp(`${rota.replace(/\//g, '\\/')}$`));
  });
}
