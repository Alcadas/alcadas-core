#!/usr/bin/env node
/**
 * Smoke test pós-deploy contra o ambiente de produção (Checkpoint 4 / Checkpoint 5).
 * Valida: Frontend SPA, /api/healthz, /api/readyz (Firestore real) e guarda 401 sem token.
 *
 * Uso:
 *   node scripts/smoke-prod.mjs
 *   API_BASE_URL=https://alcadas-core.onrender.com/api WEB_URL=https://alcadas-producao-f40ec.web.app node scripts/smoke-prod.mjs
 */

const WEB_URL = (process.env.WEB_URL || 'https://alcadas-producao-f40ec.web.app').replace(/\/$/, '');
const API_BASE_URL = (process.env.API_BASE_URL || 'https://alcadas-core.onrender.com/api').replace(/\/$/, '');
const MAX_TENTATIVAS_COLD_START = 4;
const ESPERA_RETRY_MS = 15_000;

async function fetchComTimeout(url, timeoutMs = 45_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const inicio = performance.now();
  try {
    const res = await fetch(url, { signal: controller.signal });
    const texto = await res.text();
    const duracaoMs = Math.round(performance.now() - inicio);
    return { status: res.status, texto, duracaoMs };
  } finally {
    clearTimeout(timer);
  }
}

async function esperarApiAcordar() {
  const url = `${API_BASE_URL}/healthz`;
  for (let tentativa = 1; tentativa <= MAX_TENTATIVAS_COLD_START; tentativa++) {
    try {
      const r = await fetchComTimeout(url, 60_000);
      if (r.status === 200) {
        const json = JSON.parse(r.texto);
        if (json.status === 'ok') {
          return { ...r, tentativa, commit: json.commit ?? 'n/a' };
        }
      }
      console.log(`[smoke] Tentativa ${tentativa}/${MAX_TENTATIVAS_COLD_START} em ${url}: HTTP ${r.status}`);
    } catch (err) {
      console.log(`[smoke] Tentativa ${tentativa}/${MAX_TENTATIVAS_COLD_START} em ${url} falhou: ${err.message}`);
    }
    if (tentativa < MAX_TENTATIVAS_COLD_START) {
      await new Promise((resolve) => setTimeout(resolve, ESPERA_RETRY_MS));
    }
  }
  throw new Error(`API não respondeu HTTP 200 saudável em ${url} após ${MAX_TENTATIVAS_COLD_START} tentativas.`);
}

async function executar() {
  const resultados = [];

  // 1. Frontend SPA (rota profunda /login)
  const web = await fetchComTimeout(`${WEB_URL}/login`, 30_000);
  if (web.status !== 200) {
    throw new Error(`Frontend ${WEB_URL}/login retornou HTTP ${web.status} (esperado 200).`);
  }
  resultados.push({ check: 'Frontend SPA (/login)', status: web.status, duracaoMs: web.duracaoMs, detalhe: 'OK' });

  // 2. API Liveness (/api/healthz) com retry para cold start do Render Free
  const healthz = await esperarApiAcordar();
  resultados.push({
    check: 'API Liveness (/api/healthz)',
    status: healthz.status,
    duracaoMs: healthz.duracaoMs,
    detalhe: `commit=${String(healthz.commit).slice(0, 7)} (tentativa ${healthz.tentativa})`,
  });

  // 3. API Readiness (/api/readyz) — valida conexão com Cloud Firestore real
  const readyz = await fetchComTimeout(`${API_BASE_URL}/readyz`, 30_000);
  if (readyz.status !== 200) {
    throw new Error(`Readiness ${API_BASE_URL}/readyz retornou HTTP ${readyz.status}: ${readyz.texto}`);
  }
  const readyJson = JSON.parse(readyz.texto);
  if (readyJson.status !== 'ok' || readyJson.firestore !== 'ok') {
    throw new Error(`Readiness inesperado: ${readyz.texto}`);
  }
  resultados.push({
    check: 'API Readiness (/api/readyz)',
    status: readyz.status,
    duracaoMs: readyz.duracaoMs,
    detalhe: 'firestore=ok',
  });

  // 4. Guarda de autenticação em rota administrativa (sem token -> 401)
  const saas = await fetchComTimeout(`${API_BASE_URL}/saas/tenants`, 30_000);
  if (saas.status !== 401) {
    throw new Error(`Rota protegida /saas/tenants sem token retornou HTTP ${saas.status} (esperado 401).`);
  }
  resultados.push({
    check: 'Proteção RBAC sem token (/api/saas/tenants)',
    status: saas.status,
    duracaoMs: saas.duracaoMs,
    detalhe: '401 Unauthorized confirmado',
  });

  console.log('\n=== Smoke Test de Produção (Alçadas) ===');
  for (const item of resultados) {
    console.log(`✔ ${item.check} -> HTTP ${item.status} (${item.duracaoMs} ms) [${item.detalhe}]`);
  }
  console.log('========================================\n');
}

executar().catch((err) => {
  console.error(`\n✖ Smoke test falhou: ${err.message}\n`);
  process.exit(1);
});
