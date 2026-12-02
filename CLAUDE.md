# CLAUDE.md — alcadas-core

Guia curto para agentes e novos membros. A documentação completa (requisitos, ADRs, OpenAPI, DoD) está no repositório [`alcadas-docs`](https://github.com/Alcadas/alcadas-docs), publicada no GitHub Pages.

## Stack

- Monorepo **Nx** com os projetos:
    - `apps/web`: Angular 22 *zoneless*, com signals, componentes standalone e `@if`/`@for`;
    - `apps/api`: NestJS 11;
    - `apps/api-e2e`: Jest com supertest;
    - `apps/web-e2e`: Playwright;
    - `libs/shared`: `@alcadas-core/models`.
- **Firebase:** Auth e Firestore. Localmente rodam nos emuladores com o projeto `demo-alcadas`.
- **Produção** (Plano Custo Zero, ADR-011):
    - API em `https://alcadas-core.onrender.com/api`;
    - frontend em `https://alcadas-producao-f40ec.web.app`.
    - Não use `alcadas-api.onrender.com` nem `alcadas-app.web.app`: esses domínios não existem (`#153`).

## Comandos

Use **Node 24**. Com Node 22 o `npm ci` e o build falham.

```bash
npm ci
npx nx run-many -t lint --all            # igual ao CI
npx nx run-many -t test --all -- --coverage
npx nx run-many -t build --all
npx nx test api --testFile=decisoes.service.spec   # um spec só
npx firebase-tools emulators:exec --project demo-alcadas "npx nx e2e api-e2e"
npx firebase-tools emulators:exec --project demo-alcadas "npx nx e2e web-e2e"   # precisa do Chromium do Playwright
npx nx serve web    # login de desenvolvimento: dev@alcadas.com / dev123456
```

O CI (`.github/workflows/ci.yml`) roda estas etapas, e todas precisam passar:

- `gitleaks`;
- `npm audit --audit-level=critical`;
- Trivy na imagem `docker/Dockerfile.api.prod`;
- lint, build e testes unitários com cobertura;
- `api-e2e` e `web-e2e` nos emuladores.

## Regras do repositório (obrigatórias)

- **Branches:** `feat|fix|docs|chore|test/#<issue>-descricao`, sempre a partir da `develop`.
- **PRs:** vão para a `develop`. A `main` só recebe releases, e as duas são protegidas (1 aprovação e CI verde).
- **Commits:** Conventional Commits em português, com `Closes #<issue>` ou `Refs #<issue>`.
- **Descrição do PR:** preencha `.github/PULL_REQUEST_TEMPLATE.md` inteiro, inclusive o checklist da DoD.
- **Teste novo:** ligue-o a um critério de aceite citando o `CA-xx.y`.
- **Rota nova ou alterada:** atualize o `docs/api/openapi.yaml` do `alcadas-docs`. A cópia em `apps/api-e2e/contrato/openapi.yaml` é a v0.1 usada pelo teste de contrato.
- **Logs:** nada de dados pessoais (`RNF09`).
- **Telas:** tratam carregando, vazio, erro com "Tentar novamente" e sucesso (`RNF08`).

## Armadilhas conhecidas

- **Sem prettier:** o projeto não instala prettier. Não rode `npx prettier --write`, porque ele reformata o arquivo inteiro. Siga o estilo do arquivo (aspas simples, 2 espaços, cerca de 100 colunas).
- **App zoneless:** `fakeAsync` e `tick` quebram, porque precisam do `zone.js/testing`. Use `await fixture.whenStable()`.
- **`RolesGuard` libera a rota que não tem `@Roles`** (ADR-007). Toda rota de escrita precisa de `@Roles(...)`. O `#152` corrigiu `/organizacao/fluxos`.
- **Autoria:** ações do solicitante (T05 `PUT /solicitacoes/:id`, T06 `POST /solicitacoes/:id/cancelar`) conferem `solicitacao.solicitanteId === user.userId` no caso de uso, porque o papel sozinho não basta (`#154`).
- **Status:** só a `MaquinaEstadosService` muda o `status` de uma solicitação (ADR-005). Toda transição grava um elo na trilha SHA-256.
- **Firestore sem emulador:** fora do emulador, o `FirestoreService` usa um store em memória e registra o fallback em DEBUG. Os unitários dependem disso.
- **Orçamento de estilo:** o `anyComponentStyle` avisa em 36 kB e falha em 64 kB. O `rules-catalog.component.scss` está perto de 58 kB.

## Mapa rápido

| Assunto | Onde |
| :-- | :-- |
| Solicitações e decisões (T01 a T06) | `apps/api/src/app/solicitacoes/` |
| Fluxos, tenants e membros de departamento | `apps/api/src/app/alcadas/saas.controller.ts` |
| Trilha SHA-256 | `apps/api/src/app/auditoria/` |
| Galeria de Modelos de Regras (`#121`, Figma) | `apps/web/src/app/features/limits/pages/rules-catalog/` (`template-gallery.ts` tem a lógica pura) |
| Detalhes da solicitação e cancelamento (`#120`) | `apps/web/src/app/features/requests/` |
| Seeds | `scripts/seed.ts` (emulador) e `scripts/seed-producao.ts` |

## Registro de mudanças significativas

- **02/12/2026:**
    - Galeria de Modelos seguindo o Figma: página de ajuste e modal de prévia (`#121`).
    - Cancelamento lógico T06 (`#120`).
    - RBAC dos fluxos (`#152`) e domínios de produção (`#153`).
    - T05 só pelo autor (`#154`).
    - Contrato OpenAPI v0.4.0 no `alcadas-docs`.
