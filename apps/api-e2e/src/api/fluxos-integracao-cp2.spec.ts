import axios from 'axios';
import { criarCentroDeCustoIsolado } from '../support/centros-de-custo';

function criarTokenTeste(payload: {
  uid: string;
  tenantId: string;
  role: string;
  level?: string;
  maxApprovalLimit?: number | null;
}): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      roles: [payload.role],
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url');
  return `${header}.${body}.signature`;
}

const TOKEN_SOLICITANTE = criarTokenTeste({
  uid: 'usr-solicitante-cp2',
  tenantId: 'startop',
  role: 'SOLICITANTE',
});

const TOKEN_COORDENADOR_N1 = criarTokenTeste({
  uid: 'usr-coord-cp2',
  tenantId: 'startop',
  role: 'APROVADOR_N1',
  level: 'N1',
  maxApprovalLimit: 1000,
});

const TOKEN_GERENTE_N2 = criarTokenTeste({
  uid: 'usr-gerente-cp2',
  tenantId: 'startop',
  role: 'APROVADOR_N2',
  level: 'N2',
  maxApprovalLimit: 5000,
});

describe('Integração Ponta a Ponta: Fluxos ↔ Solicitações ↔ Aprovações (Issue #66 - DEB-CP2)', () => {
  let solicitacaoMultinivelId: string;
  let solicitacaoAjusteId: string;
  // Centros só desta suíte: a API recusa um centro inexistente no tenant (#169), e o teste 6 precisa
  // de uma janela de fracionamento própria.
  let centroDaSuite: string;
  let centro109: string;

  beforeAll(async () => {
    centroDaSuite = await criarCentroDeCustoIsolado('CC Integração CP2');
    centro109 = await criarCentroDeCustoIsolado('CC Reenvio 109');
  });

  it('1. Fluxos -> Solicitações: cria solicitação e vincula automaticamente ao fluxo compatível (tier-n2, 2 etapas)', async () => {
    const res = await axios.post(
      '/api/solicitacoes',
      {
        centroCustoId: centroDaSuite,
        valor: 2500,
        categoria: 'SERVICOS_TERCEIROS',
        justificativa: 'Contratação de assessoria especializada de integração contínua',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
      },
    );

    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({
      status: 'PENDENTE',
      versao: 1,
      valor: 2500,
      fluxoId: 'tier-n2',
      fluxoNome: 'Alçada N2 — Gerência',
      totalEtapas: 2,
      etapaAtual: 1,
      aprovadorEsperadoPapel: 'APROVADOR_N1',
      aprovadorEsperadoNivel: 'N1',
    });

    solicitacaoMultinivelId = res.data.id;
  });

  it('2. Solicitações -> Aprovações: N2 é bloqueado ao tentar aprovar antes da deliberação da Etapa 1 (N1)', async () => {
    const res = await axios.post(
      `/api/solicitacoes/${solicitacaoMultinivelId}/aprovar`,
      { versao: 1, observacao: 'Tentativa prematura de N2' },
      {
        headers: { Authorization: `Bearer ${TOKEN_GERENTE_N2}` },
        validateStatus: () => true,
      },
    );

    expect(res.status).toBe(403);
    expect(res.data.message).toContain('Apenas o aprovador da etapa corrente');
  });

  it.each(['rejeitar', 'ajuste'])('N04 / SEC-01: %s exige o aprovador da etapa corrente', async (acao) => {
    const res = await axios.post(
      `/api/solicitacoes/${solicitacaoMultinivelId}/${acao}`,
      { versao: 1, motivo: 'Conferir as condições da contratação' },
      {
        headers: { Authorization: `Bearer ${TOKEN_GERENTE_N2}` },
        validateStatus: () => true,
      },
    );

    expect(res.status).toBe(403);
    expect(res.data.message).toContain('Apenas o aprovador da etapa corrente');
  });

  it('3. Aprovações -> Fluxos (Avanço de Etapa): N1 aprova e a solicitação avança para a Etapa 2 (permanece PENDENTE)', async () => {
    const res = await axios.post(
      `/api/solicitacoes/${solicitacaoMultinivelId}/aprovar`,
      { versao: 1, observacao: 'Triagem operacional N1 aprovada com sucesso' },
      {
        headers: { Authorization: `Bearer ${TOKEN_COORDENADOR_N1}` },
      },
    );

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      status: 'PENDENTE',
      versao: 2,
      etapaAtual: 2,
      totalEtapas: 2,
      aprovadorEsperadoPapel: 'APROVADOR_N2',
      aprovadorEsperadoNivel: 'N2',
    });

    // Confere se o evento de avanço de etapa foi registrado na trilha SHA-256
    const trilhaRes = await axios.get(`/api/solicitacoes/${solicitacaoMultinivelId}/trilha`, {
      headers: { Authorization: `Bearer ${TOKEN_GERENTE_N2}` },
    });

    expect(trilhaRes.status).toBe(200);
    const elos = trilhaRes.data;
    expect(elos.length).toBeGreaterThanOrEqual(2);
    expect(elos[elos.length - 1]).toMatchObject({
      tipoEvento: 'APROVACAO',
      authorId: 'usr-coord-cp2',
    });
    expect(elos[elos.length - 1].payload).toMatchObject({
      etapaAprovada: 1,
      proximaEtapa: 2,
      avancoFluxo: true,
    });
  });

  it('4. Aprovação Final: N2 aprova a Etapa 2 e a solicitação atinge o status APROVADA com trilha íntegra', async () => {
    const res = await axios.post(
      `/api/solicitacoes/${solicitacaoMultinivelId}/aprovar`,
      { versao: 2, observacao: 'Aprovação financeira final N2 homologada' },
      {
        headers: { Authorization: `Bearer ${TOKEN_GERENTE_N2}` },
      },
    );

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      status: 'APROVADA',
      versao: 3,
      etapaAtual: 2,
      totalEtapas: 2,
    });

    // Verificação criptográfica determinística da cadeia SHA-256
    const verifRes = await axios.post(
      `/api/solicitacoes/${solicitacaoMultinivelId}/trilha/verificar`,
      {},
      {
        headers: { Authorization: `Bearer ${TOKEN_GERENTE_N2}` },
      },
    );

    expect(verifRes.status).toBe(200);
    expect(verifRes.data).toMatchObject({
      status: 'INTEGRA',
      eloInconsistente: null,
    });
  });

  it('5. Ciclo de Ajuste / Rejeição: pedido de ajuste move para EM_AJUSTE e reenvio reseta a esteira para Etapa 1', async () => {
    // 5.1 Solicitante cria pedido
    const criaRes = await axios.post(
      '/api/solicitacoes',
      {
        centroCustoId: centroDaSuite,
        valor: 850,
        categoria: 'MATERIAL_ESCRITORIO',
        justificativa: 'Compra emergencial de papelaria e suprimentos administrativos',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
      },
    );
    expect(criaRes.status).toBe(201);
    solicitacaoAjusteId = criaRes.data.id;

    // 5.2 Aprovador pede ajuste
    const ajusteRes = await axios.post(
      `/api/solicitacoes/${solicitacaoAjusteId}/ajuste`,
      { versao: 1, motivo: 'Favor anexar ao menos 2 orçamentos comparativos' },
      {
        headers: { Authorization: `Bearer ${TOKEN_COORDENADOR_N1}` },
      },
    );
    expect(ajusteRes.status).toBe(200);
    expect(ajusteRes.data.status).toBe('EM_AJUSTE');

    // 5.3 Solicitante corrige e reenvia
    const reenvioRes = await axios.put(
      `/api/solicitacoes/${solicitacaoAjusteId}`,
      {
        justificativa: 'Compra com 3 orçamentos comparativos devidamente anexados',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
      },
    );
    expect(reenvioRes.status).toBe(200);
    expect(reenvioRes.data).toMatchObject({
      status: 'PENDENTE',
      etapaAtual: 1,
      aprovadorEsperadoPapel: 'APROVADOR_N1',
    });

    // 5.4 Aprovador aprova solicitação corrigida
    const aprovaRes = await axios.post(
      `/api/solicitacoes/${solicitacaoAjusteId}/aprovar`,
      { versao: reenvioRes.data.versao },
      {
        headers: { Authorization: `Bearer ${TOKEN_COORDENADOR_N1}` },
      },
    );
    expect(aprovaRes.status).toBe(200);
    expect(aprovaRes.data.status).toBe('APROVADA');
  });

  it('N04 / SEC-01: o aprovador da etapa corrente rejeita com justificativa', async () => {
    const centroCustoId = await criarCentroDeCustoIsolado('CC Rejeição N04');
    const criada = await axios.post('/api/solicitacoes', {
      centroCustoId,
      valor: 850,
      categoria: 'MATERIAL_ESCRITORIO',
      justificativa: 'Compra de suprimentos para o teste de rejeição autorizada',
    }, { headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` } });
    expect(criada.status).toBe(201);
    expect(criada.data.aprovadorEsperadoPapel).toBe('APROVADOR_N1');

    const motivo = 'Compra fora do orçamento vigente';
    const rejeitada = await axios.post(
      `/api/solicitacoes/${criada.data.id}/rejeitar`,
      { versao: criada.data.versao, motivo },
      { headers: { Authorization: `Bearer ${TOKEN_COORDENADOR_N1}` } },
    );
    expect(rejeitada.status).toBe(200);
    expect(rejeitada.data).toMatchObject({ status: 'REJEITADA', motivoDecisao: motivo });
  });

  it('6. Bloqueio de Reenvio Acima do Limite (Issue #109 / US-11): R$ 10 mil -> ajuste -> R$ 20 mil (bloqueado 422 e registrado na trilha) -> R$ 9 mil (aceito 200)', async () => {
    const tokenAprovador10k = criarTokenTeste({
      uid: 'usr-coord-10k',
      tenantId: 'startop',
      role: 'APROVADOR_N1',
      level: 'N1',
      maxApprovalLimit: 10000,
    });

    // 6.1 Solicitante cria solicitação de R$ 10.000
    const criaRes = await axios.post(
      '/api/solicitacoes',
      {
        centroCustoId: centro109,
        valor: 10000,
        categoria: 'EQUIPAMENTOS',
        justificativa: 'Aquisição de equipamentos homologados dentro do limite de R$ 10 mil',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
      },
    );
    expect(criaRes.status).toBe(201);
    const id = criaRes.data.id;

    // 6.2 Aprovador solicita ajuste (status -> EM_AJUSTE)
    const ajusteRes = await axios.post(
      `/api/solicitacoes/${id}/ajuste`,
      { versao: 1, motivo: 'Detalhar especificações técnicas e prazo de entrega' },
      {
        headers: { Authorization: `Bearer ${tokenAprovador10k}` },
      },
    );
    expect(ajusteRes.status).toBe(200);
    expect(ajusteRes.data.status).toBe('EM_AJUSTE');

    // 6.3 Solicitante edita o valor para R$ 20.000 e tenta reenviar -> Bloqueado com HTTP 422
    const bloqueioRes = await axios.put(
      `/api/solicitacoes/${id}`,
      {
        valor: 20000,
        justificativa: 'Tentativa de reenviar com valor elevado para R$ 20 mil',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
        validateStatus: () => true,
      },
    );
    expect(bloqueioRes.status).toBe(422);
    expect(bloqueioRes.data.message).toContain('valor acima do limite');

    // Confere que o status permaneceu EM_AJUSTE e o bloqueio foi registrado na trilha
    const detalheAposBloqueio = await axios.get(`/api/solicitacoes/${id}`, {
      headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
    });
    expect(detalheAposBloqueio.status).toBe(200);
    expect(detalheAposBloqueio.data.status).toBe('EM_AJUSTE');

    const trilhaAposBloqueio = await axios.get(`/api/solicitacoes/${id}/trilha`, {
      headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
    });
    expect(trilhaAposBloqueio.status).toBe(200);
    const ultimoElo = trilhaAposBloqueio.data[trilhaAposBloqueio.data.length - 1];
    expect(ultimoElo).toMatchObject({
      tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
      authorId: 'usr-solicitante-cp2',
    });

    // 6.4 Solicitante ajusta o valor para R$ 9.000 (dentro do limite) e reenvia -> Aceito com HTTP 200
    const aceitoRes = await axios.put(
      `/api/solicitacoes/${id}`,
      {
        valor: 9000,
        justificativa: 'Valor renegociado para R$ 9.000 com especificações completas anexas',
      },
      {
        headers: { Authorization: `Bearer ${TOKEN_SOLICITANTE}` },
      },
    );
    expect(aceitoRes.status).toBe(200);
    expect(aceitoRes.data).toMatchObject({
      status: 'PENDENTE',
      valor: 9000,
      etapaAtual: 1,
    });
  });
});
