# Relatório de QA: refatoração de UI/UX

- **Data:** 2026-12-07 (revisão 2, depois de D1, D4 e D5)
- **Branch:** `refactor/regras`
- **Especificação:** [especificacao.md](./especificacao.md)
- **Decisões:** [decisoes.md](./decisoes.md) (ADR-D1 e CA-D1 a CA-D6)
- **Responsável:** Claude/QA

> **Leitura obrigatória:** "NÃO VERIFICADO (estático)" significa que o código e o teste existem e foram conferidos só por leitura. **Não é aprovação.** Nada aqui foi executado em Jest ou Playwright.

## 1. Execução da suíte

| Comando | Resultado |
|---|---|
| `python -m pytest -q --ignore=node_modules --ignore=.claude` | `no tests ran in 0.25s`, **exit 5**. O projeto não tem testes Python; o resultado não é evidência de nada |
| `npx nx run-many -t test` | **Não executado.** Fora dos comandos autorizados (D3/P-01 pendente) |
| `npx nx e2e web-e2e` | **Não executado.** Fora dos comandos autorizados (D3/P-01 pendente) |

Os testes do projeto são Jest (`apps/web`, `apps/api`) e Playwright (`apps/web-e2e`). Os runners autorizados (`python -m unittest`, `python -m pytest`, `pytest`) não cobrem nenhum deles.

**Comandos para quando a D3 for autorizada:**

```
npx nx run-many -t test
npx nx e2e web-e2e -- --grep "CA-"
```

## 2. Estado do código conferido

- Os seis componentes shared existem em `apps/web/src/app/shared/components/{table,card,alert,alerta-risco,status-badge,timeline-execucao}/`, cada um com `*.spec.ts`. **Ainda não estão no git** (ver seção 6).
- A landing existe em `features/landing/` e está ligada em `app.routes.ts:8`.
- Recuperar senha usa `recuperar-senha.scss` (`recuperar-senha.ts:11`). O arquivo antigo `recuperar-senha.css` continua na pasta, sem uso.
- D1 aplicada: `jest.preset.js:3-14` e `jest.config.ts:5-7`.
- D4 aplicada: `requests.component.spec.ts:269-279` e `approvals.component.spec.ts:67-78`.
- D5 aplicada: os seis specs agora têm o caso principal e o caso vazio/nulo, em `it` separados com nomes descritivos. As lacunas P1 e P2 da revisão foram fechadas depois dela.

## 3. Tabela de `data-testid` (especificação A6)

| Seção | `data-testid` | Onde está | Situação |
|---|---|---|---|
| 4.1 Card | `card`, `card-title` | `card.component.ts:7`, `:8` | presente |
| 4.2 Table | `table`, `table-loading`, `table-empty`, `table-row` | `table.component.ts:26`, `:39`, `:43`, `:46` | presente |
| 4.3 Drawer | `drawer`, `drawer-title`, `drawer-close` | `right-drawer.component.html:19`, `:36`, `:53` | presente |
| 4.3 Drawer | `drawer-footer` | `right-drawer.component.html:70` (só quando `showFooter()`) | presente |
| 4.4 Badge | `status-badge` | `status-badge.component.ts:20` | presente |
| 4.5 Alert | `alert` | `alert.component.ts:7` | presente |
| 4.6 Timeline | `timeline`, `timeline-empty`, `timeline-step` (+`data-estado`), `timeline-step-logs` | `timeline-execucao.component.ts:28`, `:30`, `:34`, `:44` | presente |
| 4.7 AlertaRisco | `alerta-risco` | `alerta-risco.component.ts:17` | presente |
| 5.1 Auth | `auth-shell`, `auth-card`, `auth-title`, `auth-form`, `auth-actions` | Login: `login.component.html:1`, `:10`, `:11`, `:18`, `:62`. Recuperar: `recuperar-senha.html:1`, `:10`, `:11`, `:16`, `:28` | presente nas duas telas |
| 5.2 Solicitações | `detalhe-solicitacao`, `detalhe-titulo` … `detalhe-historico` | `requests.component.html:258-264` | presente |
| 5.2 Solicitações | `detalhe-link-auditoria` | `requests.component.html:282` | presente |
| 5.3 Aprovações | `aba-pendentes`, `aba-historico` | `approvals.component.html:7`, `:9` | presente |
| 5.3 Aprovações | `acao-aprovar`, `acao-rejeitar`, `acao-ajuste` | `approvals.component.html:65-67` | presente |
| 5.3 Aprovações | `decisao-justificativa`, `decisao-erro` | `approvals.component.html:51`, `:55` e `:60` | presente |
| 5.7 Landing | `footer-link-documentacao` | `landing.component.html:54` | presente, mas com `href="#documentacao"` provisório (P-03) |

Nenhum `data-testid` da especificação está faltando no código.

## 4. Critérios de aceite

| # | Critério | Status | Evidência / justificativa |
|---|---|---|---|
| 1 | Recuperar senha = Login | **NÃO VERIFICADO (estático)** | Mesma árvore `auth-*` nas duas telas (seção 3); `.scss` em `recuperar-senha.ts:11`. Teste Jest: `recuperar-senha.spec.ts:35`; e2e: `ca01-recuperar-senha.spec.ts`. O gap `--space-3` e os viewports só se confirmam no e2e |
| 2 | Landing: link de Documentação e reduced-motion | **NÃO VERIFICADO — condicionado a P-03 e P-06** | A landing existe (`app.routes.ts:8`) e o link está em `landing.component.html:54`, mas o `href` é `#documentacao`, não a URL aprovada (P-03). A animação só roda com `prefers-reduced-motion: no-preference` (`landing.component.scss:21`). Spec: `landing.component.spec.ts:6`. O e2e `ca02` continua pulado sem `LANDING_ROTA`/`DOCS_URL` |
| 3 | Drawer de Solicitações: 7 itens na ordem e link de auditoria | **NÃO VERIFICADO (estático)** | Ordem em `requests.component.html:258-282`; link com `queryParams: { solicitacao }` em `:282`. Spec: `requests.component.spec.ts:239-248` confere a ordem e o `href` `/auditoria?solicitacao=sol-001`. Leitura de `?solicitacao=`: `audit.component.ts:58`, spec `audit.component.spec.ts:9` |
| 4 | Pendentes → Histórico, Histórico só leitura | **NÃO VERIFICADO (estático)** | Abas em `approvals.component.html:7-10`, `app-table` em `:18`. Spec: `approvals.component.spec.ts:51-65` (sai de `pending()`, entra em `history()`, `acao-aprovar` ausente). "Sem reload" só se prova no e2e `ca04-06` |
| 5 | Justificativa vazia ou só espaços rejeitada (interface + 400 no backend) | **NÃO VERIFICADO (estático)** | Front: `approvals.component.spec.ts:67-78` e `requests.component.spec.ts:269-279` testam `'   '` e 11 espaços, provando que `decide` não é chamado, que `decisao-confirmar` fica desabilitado e que a mensagem aparece. Validação: `requests.component.ts:709`, `approvals.component.ts:169`. Backend: `decisoes.service.ts:608` (trim + 10 caracteres), spec `decisoes.service.spec.ts:143` e `:155`. A regra de Aprovar segue P-04 |
| 6 | Quem não tem alçada não vê os botões | **NÃO VERIFICADO (estático)** | Front: ações só com `canDecide()` (`approvals.component.html:63-69`); spec `approvals.component.spec.ts:80-85` (SOLICITANTE) e `requests.component.spec.ts:250-260`. Backend: `@Roles(...PAPEIS_APROVADORES)` em `decisoes.controller.ts:56, 70, 84` |
| 7 | Fluxos usa a mesma Table de Solicitações | **NÃO VERIFICADO (estático)** | `app-table` em `my-limits.component.html:52`, `requests.component.html:151` e `approvals.component.html:18`. Spec: `my-limits.component.spec.ts:37` |
| 8 | Timeline com 4 estados e estado vazio | **NÃO VERIFICADO (estático)** | `data-estado` em `timeline-execucao.component.ts:34`; texto vazio em `:30`. Spec: `timeline-execucao.component.spec.ts:5-17` (os 4 estados, ordenação e logs abertos na falha) e `:19-26` (vazio). Lacuna: o spec do vazio não confere o texto "Este fluxo não possui etapas." nem a ausência de `timeline-step` |
| 9 | AlertaRisco presente e ausente, `role="alert"`, contraste AA | **NÃO VERIFICADO (estático)** | Dentro do `timeline-step`: `timeline-execucao.component.ts:42`. Spec: `alerta-risco.component.spec.ts:5-12` (com risco, `role="alert"`) e `:14-21` (nulo, fora do DOM). O contraste ≥ 4.5:1 só tem verificação no e2e `ca07-09` |
| 10 | Regras: diff só de estilos | **NÃO VERIFICADO (estático)** | No `git status` do início da sessão só `rules-catalog.component.scss` aparece alterado; o `.ts` e o `.html` não. A revisão do diff completo cabe ao revisor |
| 11 | Cada componente shared com teste Jest verde | **NÃO VERIFICADO (estático)** | Os seis specs existem e cobrem caso principal + vazio: `table.component.spec.ts:5`/`:20`, `card.component.spec.ts:5`/`:14`, `alert.component.spec.ts:5`/`:14`, `status-badge.component.spec.ts:5`/`:12`/`:21`, `alerta-risco.component.spec.ts:5`/`:14`, `timeline-execucao.component.spec.ts:5`/`:19`. "Verde" exige execução (D3) |
| 12 | `.claude/worktrees` fora da suíte | **corrigido (estático)** | `jest.preset.js:3` define `[\\/]\.claude[\\/]worktrees[\\/]` e o soma aos padrões do Nx em `testPathIgnorePatterns` (`:7-10`) e `modulePathIgnorePatterns` (`:11-14`). `jest.config.ts:5-7` filtra os projetos com os dois separadores. Nenhum `apps/{web,api,api-e2e}/jest.config.cts` sobrescreve esses campos. **Ressalva (P3 da revisão, ainda aberta):** a regex do preset não está presa à raiz; rodando o Jest de dentro de um worktree, ela ignora o próprio worktree. Confirmar o formato de caminho no Windows só com a execução |

## 5. Lacunas e perguntas

1. **Critérios sem teste executável hoje:** todos, porque Jest e Playwright dependem da D3. O CA-2 depende ainda de P-03 e P-06; o CA-10 é revisão de diff.
2. **Lacunas nos specs (não bloqueiam a D2, mas convém fechar):**
   - `timeline-execucao.component.spec.ts:19-26`: conferir o texto do estado vazio e a ausência de `timeline-step` (CA-8 pede os dois).
   - `alert.component.spec.ts`: não testa `role="status"` para `info`/`success` nem a emissão de `dismissed`.
   - `status-badge.component.spec.ts:5-10`: não testa o caso padrão de `statusToBadgeVariant` (status fora do mapeamento → `neutral`).
3. **Comportamentos que nenhum critério cobre:**
   - foco no título ao abrir o drawer e retorno ao fechar (especificação 4.3);
   - "Em execução" com spinner estático sob reduced-motion (4.6);
   - o drawer de Aprovações não usa a estrutura `detalhe-solicitacao` de Solicitações (`approvals.component.html:38-42`), embora a seção 5.3 diga que "o drawer é o mesmo";
   - Dashboard e Orçamentos (P-02, P-05) e o Editor de Fluxos (D-04).
4. **Arquivo morto:** `recuperar-senha.css` não é mais referenciado e pode ser removido.
5. **Perguntas mantidas da revisão 1:** usuário que decide a etapa 1 no e2e do CA-4; gatilho de risco usado no e2e do CA-9.

## 6. Pendências

- **D3 / P-01 (usuário):** autorizar `npx nx run-many -t test` e o e2e. Sem isso, nenhum critério passa de "NÃO VERIFICADO (estático)".
- **P3 da revisão (Codex):** ancorar a regex do `jest.preset.js` à raiz do workspace.
- **P-03 e P-06:** URL da Documentação e rota final da landing (CA-2).
- **Versionamento:** componentes shared, specs, landing e `request-execution.ts` estão fora do git. Commit só com ordem do usuário.

## 7. Veredito

D1, D4 e D5 foram entregues e conferidas por leitura. O CA-12 passa a **corrigido (estático)**, com a ressalva P3. Os CA-1 e CA-3 a CA-11 têm código e teste, mas estão **NÃO VERIFICADO (estático)**. O CA-2 segue condicionado a P-03 e P-06. Nenhum teste do projeto foi executado, então não há aprovação.

VEREDITO: ALTERACOES
