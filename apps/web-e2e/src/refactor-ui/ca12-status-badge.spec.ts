import { expect, test } from '@playwright/test';
import { aguardarCarga, criarSolicitacao, entrar } from './apoio';

/**
 * CA-12 (especificação, Parte II, seção 10.2): o <app-status-badge> nas telas.
 * O mapa (CA-12.1/12.2) e o componente isolado (CA-12.3/12.4) têm spec Jest; aqui se confere
 * que as telas usam o badge, com variante válida e sem o código cru da API.
 */

const VARIANTES = ['primary', 'success', 'warning', 'danger', 'neutral', 'info'];
const CODIGO_CRU = /^(PENDENTE|EM_AJUSTE|APROVADA|REJEITADA|ATIVO|FERIAS|INATIVO|SUSPENSO|TRIAL|ACTIVE|DRAFT|COMPLETED|INACTIVE)$/;

for (const rota of ['/solicitacoes', '/aprovacoes', '/dashboard', '/configuracoes/funcionarios']) {
  test(`CA-12.3/12.5: em ${rota}, os status saem do <app-status-badge> com rótulo legível`, async ({
    page,
    request,
  }) => {
    await criarSolicitacao(request);
    await entrar(page);
    await page.goto(rota);
    await aguardarCarga(page);

    const badges = page.getByTestId('status-badge');
    await expect.poll(() => badges.count(), { message: `nenhum status-badge em ${rota}` }).toBeGreaterThan(0);

    const lidos = await badges.evaluateAll((els) =>
      els.map((el) => ({ texto: (el.textContent ?? '').trim(), variante: el.getAttribute('data-variante') })),
    );
    for (const { texto, variante } of lidos) {
      expect(VARIANTES, `data-variante inválido em ${rota}`).toContain(variante);
      expect(texto, `código cru no badge em ${rota}`).not.toMatch(CODIGO_CRU);
      expect(texto, `badge vazio em ${rota}`).not.toBe('');
    }
  });
}

test('CA-12.3: uma solicitação recém-criada aparece como "Pendente" com variante warning', async ({
  page,
  request,
}) => {
  const { codigo } = await criarSolicitacao(request);
  await entrar(page);
  await page.goto('/solicitacoes');
  await aguardarCarga(page);
  const linha = page.getByTestId('table-row').filter({ hasText: codigo });
  const badge = linha.getByTestId('status-badge');
  await expect(badge).toHaveText(/Pendente/);
  await expect(badge).toHaveAttribute('data-variante', 'warning');
});
