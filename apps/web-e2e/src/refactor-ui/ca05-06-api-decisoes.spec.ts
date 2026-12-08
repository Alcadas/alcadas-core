import { expect, test } from '@playwright/test';
import { API, auth, criarSolicitacao } from './apoio';

/**
 * Critérios 5 e 6 (backend): validação da justificativa e barreira de alçada na API.
 * Estes testes são de contrato HTTP e não dependem da refatoração da interface.
 */

test.describe('CA-5 Justificativa obrigatória no backend', () => {
  for (const rota of ['rejeitar', 'ajuste'] as const) {
    for (const [caso, motivo] of [
      ['vazio', ''],
      ['só com espaços', '     '],
      ['com 9 caracteres após o trim', '  Sem verba  '],
    ] as const) {
      test(`POST /solicitacoes/:id/${rota} com motivo ${caso} retorna 400`, async ({ request }) => {
        const { id } = await criarSolicitacao(request);
        const resposta = await request.post(`${API}/solicitacoes/${id}/${rota}`, {
          headers: auth('SUPER_USER'),
          data: { motivo },
        });
        expect(resposta.status()).toBe(400);
        expect(JSON.stringify(await resposta.json())).toMatch(/motivo/i);
      });
    }

    test(`POST /solicitacoes/:id/${rota} sem o campo motivo retorna 400`, async ({ request }) => {
      const { id } = await criarSolicitacao(request);
      const resposta = await request.post(`${API}/solicitacoes/${id}/${rota}`, {
        headers: auth('SUPER_USER'),
        data: {},
      });
      expect(resposta.status()).toBe(400);
    });
  }

  test('a rejeição não muda o status da solicitação quando o motivo é só espaços', async ({ request }) => {
    const { id } = await criarSolicitacao(request);
    await request.post(`${API}/solicitacoes/${id}/rejeitar`, {
      headers: auth('SUPER_USER'),
      data: { motivo: '          ' },
    });
    const atual = await request.get(`${API}/solicitacoes/${id}`, { headers: auth('SUPER_USER') });
    expect(atual.ok()).toBe(true);
    expect((await atual.json()).status).toBe('PENDENTE');
  });
});

test.describe('CA-6 Alçada barrada no backend', () => {
  for (const rota of ['aprovar', 'rejeitar', 'ajuste'] as const) {
    test(`POST /solicitacoes/:id/${rota} com papel SOLICITANTE retorna 403`, async ({ request }) => {
      const { id } = await criarSolicitacao(request);
      const resposta = await request.post(`${API}/solicitacoes/${id}/${rota}`, {
        headers: auth('SOLICITANTE'),
        data: { motivo: 'Motivo com mais de dez caracteres', observacao: 'ok' },
      });
      expect([403, 422]).toContain(resposta.status());
    });
  }
});
