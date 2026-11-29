# Relatório de Teste de Carga Local — Metas p95 (Checkpoint 4 / Issue #131)

> **Rastreabilidade:** Issue #131 (`Alcadas/alcadas-core`), Gate 4 (Testes — Carga local & Metas Globais: `p95 leitura ≤ 800 ms`, `p95 escrita ≤ 1,5 s`), `ADR-011` (Plano Custo Zero)  
> **Script Reproduzível:** [`scripts/carga-local.mjs`](../../scripts/carga-local.mjs) (`npm run test:carga`)  
> **Data da Execução:** 28/11/2026  

---

## 1. Metodologia e Ambiente

- **Ambiente:** API NestJS compilada (`dist/apps/api/main.js`) conectada aos emuladores locais oficiais do Firebase (`Auth` na porta `9099`, `Firestore` na porta `8080`, projeto `demo-alcadas`, carregado via `npm run seed`).
- **Proteção FinOps:** O script bloqueia por padrão execuções contra URLs remotas para evitar consumo indevido de cotas em produção.
- **Concorrência:** 5 workers simultâneos.
  - **Leitura:** 50 requisições autenticadas em `GET /api/solicitacoes?page=1&limit=20` (tenant `startop`).
  - **Escrita:** 20 requisições autenticadas em `POST /api/solicitacoes` (criação de solicitação + avaliação de fluxo + gravação do elo gênese SHA-256 no Firestore).

---

## 2. Resultado Obtido (Evidência Real)

| Cenário | Requisições | Erros | p50 (ms) | p95 (ms) | p99 (ms) | Meta Gate 4 (p95) | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Leitura** (`GET /api/solicitacoes`) | 50 | 0 (0%) | 25,85 | **69,85** | 74,26 | ≤ 800 ms | ✅ **APROVADO** |
| **Escrita** (`POST /api/solicitacoes`) | 20 | 0 (0%) | 96,83 | **109,30** | 111,64 | ≤ 1.500 ms | ✅ **APROVADO** |

- **Leitura:** `p95 = 69,85 ms` (**91% abaixo** do limite máximo de 800 ms), sem falhas.
- **Escrita:** `p95 = 109,30 ms` (**92% abaixo** do limite máximo de 1.500 ms), incluindo persistência no Firestore e geração criptográfica do elo gênese SHA-256, sem falhas.

---

## 3. Como Reproduzir

Com o Docker Compose (`npm run docker:up`) ou com a API + emuladores locais ativos na porta `3000`:

```bash
npm run test:carga
```

Para customizar volume ou concorrência:

```bash
CARGA_LEITURAS=100 CARGA_ESCRITAS=40 CARGA_CONCORRENCIA=10 npm run test:carga
```
