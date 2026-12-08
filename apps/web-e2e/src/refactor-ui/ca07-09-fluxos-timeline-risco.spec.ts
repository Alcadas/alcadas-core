import { expect, test } from '@playwright/test';
import { contraste, criarSolicitacao, entrar, VIEWPORTS } from './apoio';

/**
 * Critério 7: listagem de Fluxos usa o mesmo app-table de Solicitações.
 * Critério 8: TimelineExecucao com 4 estados e estado vazio (o spec Jest cobre os 4 estados com dados
 *             controlados; aqui o e2e confere o que aparece na tela real).
 * Critério 9: AlertaRisco presente (dentro da etapa atual, role=alert, contraste AA) e ausente.
 */

const ESTADOS = ['pendente', 'em_execucao', 'sucesso', 'falha'];
const ROTULOS: Record<string, RegExp> = {
  pendente: /Pendente/,
  em_execucao: /Em execução/,
  sucesso: /Concluída/,
  falha: /Falhou/,
};

for (const vp of VIEWPORTS) {
  test.describe(`CA-7 Fluxos usa a Table (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('/alcadas/minhas-alcadas e /solicitacoes renderizam o mesmo componente app-table', async ({ page }) => {
      await entrar(page);
      await page.goto('/alcadas/minhas-alcadas');
      await expect(page.locator('app-table [data-testid="table"]')).toHaveCount(1);

      await page.goto('/solicitacoes');
      await expect(page.locator('app-table [data-testid="table"]')).toHaveCount(1);
    });

    test('a tabela de Fluxos tem as colunas Nome, Categoria, Faixas, Etapas, Status e Atualizado em', async ({
      page,
    }) => {
      await entrar(page);
      await page.goto('/alcadas/minhas-alcadas');
      const cabecalho = page.getByTestId('table').getByRole('columnheader');
      for (const nome of ['Nome', 'Categoria', 'Faixas', 'Etapas', 'Status', 'Atualizado em']) {
        await expect(cabecalho.filter({ hasText: nome })).toHaveCount(1);
      }
    });
  });

  test.describe(`CA-8 TimelineExecucao (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('cada etapa tem data-estado válido e o rótulo textual correspondente', async ({ page, request }) => {
      const { id } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto(`/auditoria?solicitacaoId=${id}`);

      const etapas = page.getByTestId('timeline-step');
      await expect(etapas.first()).toBeVisible();
      const total = await etapas.count();
      for (let i = 0; i < total; i++) {
        const estado = await etapas.nth(i).getAttribute('data-estado');
        expect(ESTADOS).toContain(estado);
        await expect(etapas.nth(i)).toContainText(ROTULOS[estado!]);
      }
    });

    test('uma solicitação recém-criada tem a etapa atual em execução ou pendente, nunca concluída', async ({
      page,
      request,
    }) => {
      const { id } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto(`/auditoria?solicitacaoId=${id}`);
      const primeira = page.getByTestId('timeline-step').first();
      await expect(primeira).toHaveAttribute('data-estado', /^(em_execucao|pendente)$/);
    });

    test('estado vazio: timeline-empty com o texto fixo e nenhum timeline-step', async ({ page }) => {
      // Depende de um fluxo sem etapas na base; quando não houver, o critério fica coberto só pelo spec Jest.
      await entrar(page);
      await page.goto('/alcadas/minhas-alcadas');
      const vazio = page.getByTestId('timeline-empty');
      test.skip((await vazio.count()) === 0, 'sem fluxo sem etapas na base: coberto pelo spec Jest do componente');
      await expect(vazio).toHaveText('Este fluxo não possui etapas.');
      await expect(vazio.locator('xpath=ancestor::*[@data-testid="timeline"][1]').getByTestId('timeline-step')).toHaveCount(0);
    });
  });

  test.describe(`CA-9 AlertaRisco (${vp.nome} ${vp.width}px)`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('sem risco, alerta-risco não existe no DOM', async ({ page, request }) => {
      const { codigo } = await criarSolicitacao(request);
      await entrar(page);
      await page.goto('/solicitacoes');
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();
      await expect(page.getByTestId('detalhe-historico').getByTestId('timeline-step').first()).toBeVisible();
      await expect(page.getByTestId('alerta-risco')).toHaveCount(0);
    });

    test('com risco (duplicidade), alerta-risco aparece dentro da etapa atual, com role=alert e contraste AA', async ({
      page,
      request,
    }) => {
      // Duas solicitações iguais (mesmo centro de custo, valor e fornecedor) disparam suspiciousDuplicate/splitSuspected.
      const primeira = await criarSolicitacao(request, { valor: 4_900, fornecedor: 'Fornecedor RUI' });
      const { codigo } = await criarSolicitacao(request, {
        valor: 4_900,
        fornecedor: 'Fornecedor RUI',
        centroCustoId: primeira.centroCustoId,
      });
      await entrar(page);
      await page.goto('/solicitacoes');
      await page.getByTestId('table-row').filter({ hasText: codigo }).click();

      const alerta = page.getByTestId('alerta-risco');
      await expect(alerta).toHaveCount(1);
      await expect(alerta).toBeVisible();
      const historico = page.getByTestId('detalhe-historico');
      await expect(historico.getByTestId('timeline-step').filter({ has: alerta })).toHaveCount(1);

      const comRole = alerta.locator('xpath=self::*[@role="alert"] | .//*[@role="alert"]');
      await expect(comRole.first()).toBeAttached();

      const cores = await alerta.evaluate((el) => {
        const fundoDe = (n: Element | null): string => {
          while (n) {
            const bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
            n = n.parentElement;
          }
          return 'rgb(255, 255, 255)';
        };
        const alvo = (el.querySelector('[role="alert"]') as Element) ?? el;
        return { texto: getComputedStyle(alvo).color, fundo: fundoDe(alvo) };
      });
      expect(contraste(cores.texto, cores.fundo)).toBeGreaterThanOrEqual(4.5);
    });
  });
}
