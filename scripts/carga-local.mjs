#!/usr/bin/env node
/**
 * Teste de carga local para validação das metas globais de latência do Checkpoint 4 (Issue #131).
 *
 * Metas globais (Caderno B2B v2 — Gate 4):
 * - Leitura (GET /api/solicitacoes): p95 <= 800 ms (0% erro)
 * - Escrita (POST /api/solicitacoes): p95 <= 1.500 ms (0% erro)
 *
 * Uso (com a API local e emuladores Firebase rodando):
 *   npm run test:carga
 *
 * Variáveis opcionais:
 *   API_BASE_URL=http://127.0.0.1:3000/api
 *   CARGA_LEITURAS=50
 *   CARGA_ESCRITAS=20
 *   CARGA_CONCORRENCIA=5
 */

const API_BASE_URL = (process.env.API_BASE_URL || 'http://127.0.0.1:3000/api').replace(/\/$/, '');
const TOTAL_LEITURAS = Number(process.env.CARGA_LEITURAS || 50);
const TOTAL_ESCRITAS = Number(process.env.CARGA_ESCRITAS || 20);
const CONCORRENCIA = Number(process.env.CARGA_CONCORRENCIA || 5);

const META_P95_LEITURA_MS = 800;
const META_P95_ESCRITA_MS = 1500;

function validarDestinoLocal(url) {
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
  if (!isLocal && process.env.CARGA_PERMITIR_REMOTO !== 'true') {
    throw new Error(
      `Bloqueado por FinOps (ADR-011): teste de carga deve rodar contra ambiente local (recebido: ${url}). ` +
        'Defina CARGA_PERMITIR_REMOTO=true apenas se realmente desejar apontar para outro host.',
    );
  }
}

function criarTokenEmulador() {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64({ alg: 'none', typ: 'JWT' });
  const payload = b64({
    uid: 'carga-local-solicitante',
    tenantId: 'startop',
    role: 'SOLICITANTE',
    roles: ['SOLICITANTE'],
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  return `${header}.${payload}.assinatura`;
}

function percentil(valoresOrdenados, p) {
  if (valoresOrdenados.length === 0) return 0;
  const idx = Math.ceil((p / 100) * valoresOrdenados.length) - 1;
  return valoresOrdenados[Math.max(0, Math.min(idx, valoresOrdenados.length - 1))];
}

async function executarLote(total, concorrencia, fn) {
  const latencias = [];
  let erros = 0;
  let proximo = 0;

  async function worker() {
    while (true) {
      const i = proximo++;
      if (i >= total) return;
      const inicio = performance.now();
      try {
        const ok = await fn(i);
        const duracao = Math.round((performance.now() - inicio) * 100) / 100;
        latencias.push(duracao);
        if (!ok) erros += 1;
      } catch {
        erros += 1;
      }
    }
  }

  const workers = Array.from({ length: Math.min(concorrencia, total) }, () => worker());
  await Promise.all(workers);

  latencias.sort((a, b) => a - b);
  return {
    total,
    erros,
    min: latencias[0] ?? 0,
    p50: percentil(latencias, 50),
    p95: percentil(latencias, 95),
    p99: percentil(latencias, 99),
    max: latencias[latencias.length - 1] ?? 0,
  };
}

async function main() {
  validarDestinoLocal(API_BASE_URL);
  const token = criarTokenEmulador();
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // Aquecimento inicial para evitar distorção de 1ª conexão no pool HTTP
  const health = await fetch(`${API_BASE_URL}/healthz`);
  if (!health.ok) {
    throw new Error(`API local indisponível em ${API_BASE_URL}/healthz (HTTP ${health.status}).`);
  }

  // 1. Carga de Leitura (GET /api/solicitacoes)
  const leitura = await executarLote(TOTAL_LEITURAS, CONCORRENCIA, async () => {
    const res = await fetch(`${API_BASE_URL}/solicitacoes?page=1&limit=20`, { headers });
    await res.text();
    return res.status === 200;
  });

  // 2. Carga de Escrita (POST /api/solicitacoes)
  const escrita = await executarLote(TOTAL_ESCRITAS, CONCORRENCIA, async (i) => {
    const res = await fetch(`${API_BASE_URL}/solicitacoes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        centroCustoId: 'cc-startop-01',
        valor: 100 + i,
        categoria: 'MATERIAL_ESCRITORIO',
        justificativa: `Teste de carga local CP4 (p95 escrita) — requisição #${i + 1}`,
      }),
    });
    await res.text();
    return res.status === 201;
  });

  const leituraOk = leitura.erros === 0 && leitura.p95 <= META_P95_LEITURA_MS;
  const escritaOk = escrita.erros === 0 && escrita.p95 <= META_P95_ESCRITA_MS;

  console.log('\n=== Relatório de Carga Local (Checkpoint 4 — Metas p95) ===');
  console.log(`Destino: ${API_BASE_URL} | Concorrência: ${CONCORRENCIA}\n`);
  console.log('| Cenário | Requisições | Erros | p50 (ms) | p95 (ms) | p99 (ms) | Meta p95 | Status |');
  console.log('| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
  console.log(
    `| Leitura (\`GET /api/solicitacoes\`) | ${leitura.total} | ${leitura.erros} | ${leitura.p50} | **${leitura.p95}** | ${leitura.p99} | ≤ ${META_P95_LEITURA_MS} ms | ${leituraOk ? '✅ APROVADO' : '❌ REPROVADO'} |`,
  );
  console.log(
    `| Escrita (\`POST /api/solicitacoes\`) | ${escrita.total} | ${escrita.erros} | ${escrita.p50} | **${escrita.p95}** | ${escrita.p99} | ≤ ${META_P95_ESCRITA_MS} ms | ${escritaOk ? '✅ APROVADO' : '❌ REPROVADO'} |`,
  );
  console.log('===========================================================\n');

  if (!leituraOk || !escritaOk) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n✖ Erro no teste de carga local: ${err.message}\n`);
  process.exit(1);
});
