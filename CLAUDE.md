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
- **Autoria:** ações do solicitante (T05 `PUT /solicitacoes/:id`, T06 `POST /solicitacoes/:id/cancelar`) conferem `solicitacao.solicitanteId === user.userId` no caso de uso, porque o papel sozinho não basta (`#154`). Na tela, os botões do autor (editar, corrigir, cancelar, pedir novamente) conferem `solicitante.id === currentUser().id`. Não use `isRequestOwnedByCurrentUser()`, que libera gestores para a lista mostrar a empresa inteira (`#184`).
- **Status:** só a `MaquinaEstadosService` muda o `status` de uma solicitação (ADR-005). Toda transição grava um elo na trilha SHA-256.
- **Firestore sem emulador:** fora do emulador, o `FirestoreService` usa um store em memória e registra o fallback em DEBUG. Os unitários dependem disso.
- **Orçamento de estilo:** o `anyComponentStyle` avisa em 36 kB e falha em 64 kB. O `rules-catalog.component.scss` está perto de 58 kB, e o `requests.component.scss`, perto de 62 kB. Antes de acrescentar estilo, reaproveite classes existentes ou tire regras sem uso.
- **Regras de alçada no `localStorage`:** o `LimitsService` grava as regras no `localStorage`. Num spec que apaga ou altera regras, limpe o `localStorage` no `beforeEach` e no `afterEach`, senão o teste seguinte herda as regras do anterior.
- **Animação dos modais:** os modais abrem com `scaleIn` (0,96 → 1). No Playwright, meça largura e posição com `expect.poll`.
- **Editor de Fluxo:** não tem mais "Unidade". Todo fluxo é salvo com `company = UNIDADE_GLOBAL`, e a lista de departamentos mostra todos os do tenant. O editor lembra o último modo (`alcadas.editorFluxo.modo` no `localStorage`, via `modo-do-editor.ts`), e quem nunca escolheu abre no "Simples". Num spec que troca o modo, limpe o `localStorage` (`#196`).
- **Linguagem da tela:** os códigos da API (`APROVADOR_N2`, `CC-TI-01`, `SHA-256`) não aparecem nos rótulos. Use `rotuloDoPapel()` (`core/auth/roles.ts`) e o nome do centro de custo (`#180`).
- **Pré-aviso de aprovações:** `previaDeAprovadores()` (`libs/shared`) espelha o `totalEtapas` que a API grava. Se mudar a regra na API, mude a lib: o teste de paridade em `solicitacoes.service.spec.ts` falha se as duas se separarem (`#179`).
- **Faixa por valor:** a regra da categoria não anula a faixa (até R$ 1.000 → 1 aprovação, até R$ 5.000 → 2, acima → 3). Fluxos com nós usam `aplicarFluxo`, e os sem nós usam `totalEtapasDaRegraSemNos()`, que só deixa a regra pedir menos aprovações que a faixa (`#194`). Não reescreva a conta `valor > 5000 ? 3 : …` nos serviços.
- **Centro de custo:** `POST /solicitacoes` e a troca de centro no T05 exigem um documento em `tenants/{tenantId}/cost_centers` que não esteja inativo (`#169`). Nos testes e2e, não invente IDs. Use `criarCentroDeCustoIsolado()` (`apps/api-e2e/src/support/centros-de-custo.ts`) quando precisar de uma janela de risco só sua.
- **Andamento das aprovações:** o `ProgressoAprovacaoComponent` (`shared/components/progresso-aprovacao/`) é o mesmo nas telas do solicitante e do aprovador. A Submissão é o ponto de partida e não conta: use `montarProgresso()` para o texto "Aprovação 1 de 3", nunca `etapaAtualNumero`/`totalEtapas`, que incluem a Submissão (`#198`).
- **Painel do solicitante:** quem cria pedidos e não aprova vê o `PainelSolicitanteComponent` no lugar dos indicadores de gestão (`mostrarPainelDoSolicitante` no dashboard). O auditor e quem aprova continuam no painel de gestão. A lista abre um pedido com `/solicitacoes?abrir=<id>` (`#200`).
- **Usuários no `web-e2e`:** o CI não roda a seed (`scripts/seed.ts`), então só existe o `dev@alcadas.com`, criado pela API ao subir. Um teste que entra com outro papel cria o próprio usuário no Auth Emulator (`accounts` e `accounts:update` com `Authorization: Bearer owner`), como o `painel-solicitante.spec.ts`.
- **Telas públicas:** `/` é a landing, e só as rotas internas levam ao `/login`. O botão do login se chama "Entrar"; nos testes, use `getByRole('button', { name: 'Entrar', exact: true })`, porque existe "Entrar como Desenvolvedor" (`#170`). No primeiro login aparece o boas-vindas, que fecha em "Explorar sozinho".
- **Moeda e números:** o app registra o locale `pt-BR` (`LOCALE_ID` e `DEFAULT_CURRENCY_CODE = 'BRL'`), e o Jest transforma `@angular/common/locales/` (`#165`). Use os pipes `currency`/`number` em vez de formatar à mão.
- **"Pedir novamente":** a API não tem título; o formulário grava "Título — justificativa". O `montarPedidoRepetido()` (`features/requests/pedir-novamente.ts`) separa os dois e não copia valor nem justificativa. O aviso de 30 dias (`janelaDeFracionamento()`) repete a soma do `RiscosService` (mesmo centro e categoria, sem rejeitados, de qualquer autor). Se a regra mudar na API, mude os dois (`#202`).
- **`api-e2e` local:**
    - o `global-teardown` chama `killPort(3000)`, então a API que você deixou rodando morre no fim da suíte;
    - num emulador antigo, a janela de fracionamento de `cc-startop-01` acumula pedidos de várias execuções, e o N1 passa a receber `403`;
    - para conferir, rode como o CI, com `emulators:exec` e emuladores novos.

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
    - Conferência com o app rodando (emuladores, seed, API e web), que corrigiu:
        - `GET /saas/tenants` chamado só pelo `SUPER_USER` (`#163`);
        - locale `pt-BR` (`#165`);
        - atalhos do dashboard por papel (`#167`);
        - centro de custo inexistente recusado (`#169`);
        - `web-e2e` acompanhando a landing e o novo login (`#170`);
        - etapa de solicitação finalizada (`#173`).
    - O registro de bugs fica no `alcadas-docs` (`docs/testes/registro-bugs.md`, BUG-010 a BUG-015), com o contrato v0.4.1.
- **03/12/2026:** primeira leva da simplificação da criação e do acompanhamento, sem mudança na API:
    - layout de 360 px (`#178`);
    - formulário sem anexo fictício e sem prioridade, com contador condicional, valor por extenso e pré-aviso de aprovações (`#179`);
    - motivo do ajuste no topo do detalhe e linguagem simples (`#180`).
    - O checklist da segunda leva e o BUG-016 (`#184`) estão no `alcadas-docs` (`docs/visao-produto/segunda-leva-simplificacao.md`).
- **03/12/2026, segunda leva da simplificação:** decisões do checklist aplicadas, sem mudança na API:
    - faixa por valor dentro da regra de categoria (`#194`);
    - Editor de Fluxo sem "Unidade", lembrando o último modo (`#196`);
    - andamento das aprovações num componente único (`#198`);
    - painel inicial do solicitante (`#200`);
    - "Pedir novamente" com aviso da janela de 30 dias (`#202`). A rota de simulação ficou numa ADR proposta no `alcadas-docs`.
