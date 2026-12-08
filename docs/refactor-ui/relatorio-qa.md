# Relatório de QA: refatoração de UI/UX

- **Data:** 2026-12-07 (revisão 3, depois da reunião conjunta e da rodada CA-13 a CA-17)
- **Branch:** `refactor/regras` (commit base `be4f021`, mais as mudanças não commitadas desta rodada)
- **Especificação:** [especificacao.md](./especificacao.md) (seção 7.1 traz os CA-13 a CA-17)
- **Decisões:** [decisoes.md](./decisoes.md)
- **Responsável:** Claude/QA

> **Leitura obrigatória:** "NÃO VERIFICADO (estático)" significa que o código e o teste foram conferidos só por leitura. **Não é aprovação.** "FALHA (estática)" significa que a leitura do código atual já mostra que o critério não é atendido. Nada aqui foi executado em Jest ou Playwright.

## 1. Execução da suíte

| Comando | Resultado |
|---|---|
| `python -m pytest -q --ignore=node_modules --ignore=.claude` | `no tests ran in 0.19s`, **exit 5**. O projeto não tem testes Python; não é evidência de nada |
| `npx nx run-many -t test` | **Bloqueado.** Erro exato: `This PowerShell command contains multiple operations. The following part requires approval: npx nx run-many -t test` |
| `npx nx e2e web-e2e` | **Bloqueado.** Erro exato: `This PowerShell command contains multiple operations. The following part requires approval: npx nx e2e web-e2e` |

Sem contorno, como manda o plano. Comandos para quando a P-01 for autorizada (ou valer o CI):

```
npx nx run-many -t test --all -- --coverage
npx firebase-tools emulators:exec --project demo-alcadas "npx nx e2e web-e2e -- --grep CA-"
```

## 2. Correção da revisão 2

- **Versionamento:** a revisão 2 dizia que os componentes shared, os specs, a landing e o `request-execution.ts` estavam "fora do git". **Estava errado:** eles já estão versionados no commit `be4f021`. Commit e push continuam só com ordem do usuário.
- **Linhas citadas:** as referências `requests.component.html:258-282` e `approvals.component.html:7-10/:18/:51-67` da revisão 2 não valem mais. O commit `be4f021` ("integra ajustes de interface e trilha de solicitações") reescreveu essas telas; ver seção 3.

## 3. Estado do código conferido agora (leitura)

| Ponto | Situação | Evidência |
|---|---|---|
| Componentes shared (`table`, `card`, `alert`, `alerta-risco`, `status-badge`, `timeline-execucao`) | presentes, cada um com spec | `apps/web/src/app/shared/components/*/` |
| Landing em `/` e link Documentação | presente; `URL_DOCUMENTACAO` exportada; link com `target="_blank"` e `rel="noopener"` | `landing.component.ts:6`, `landing.component.html:299` |
| `data-testid="footer-link-documentacao"` (contrato 5.7) | **ausente** | `landing.component.html:299` não tem o atributo |
| Painel de Aprovações: 7 `detalhe-*` + ações depois do link | presente, na ordem | `approvals.component.html:574-836` |
| Link de auditoria de Aprovações | usa `?solicitacaoId=` (Solicitações usava `?solicitacao=`); a auditoria aceita os dois | `approvals.component.html:797`, `audit.component.ts:574-575` |
| Abas de Aprovações | só existem como botões gerados por `headerTabs()`, **sem** `data-testid="aba-pendentes"`/`"aba-historico"` | `approvals.component.html:30-47` |
| Lista de Aprovações | **Kanban continua** (padrão em Pendentes) e a lista usa `<table class="group-table">`, **não** `app-table` (sem `table`/`table-row`) | `approvals.component.html:63-88`, `:284-417`, `:451`; spec `approvals.component.spec.ts:481` "inicia no modo kanban por padrão" |
| Decisão no painel de Aprovações | modais próprios, **sem** `decisao-justificativa`, `decisao-erro`, `decisao-confirmar` | `approvals.component.html:912-1029` |
| Painel de Solicitações | **sem nenhum `detalhe-*`** e sem `detalhe-link-auditoria` (há `link-ver-trilha`) | `requests.component.html` (testids: `:704`…`:1376`) |
| Solicitações e Fluxos com `app-table` | só `my-limits` usa `app-table` | `my-limits.component.html:133`; `requests.component.html` não tem `<app-table` |
| Timeline em Solicitações | presente | `requests.component.html:899` |
| `recuperar-senha` | aponta para o **`.css`**, não para o `.scss`; o `.css` existe | `recuperar-senha.ts:11` |
| `jest.preset.js` | regex montada a partir de `path.resolve(__dirname, '.claude', 'worktrees')`, com `^`, os dois separadores e os padrões do Nx concatenados | `jest.preset.js:4-22` |

## 4. Testes e2e alterados nesta rodada

| Arquivo | Teste | CA |
|---|---|---|
| `apps/web-e2e/src/refactor-ui/ca02-landing.spec.ts` | `CA-14 o footer tem um único link de Documentação, com href = URL_DOCUMENTACAO` | CA-14 |
| idem | `CA-14 o link de Documentação abre em nova aba com target=_blank e rel=noopener` | CA-14 |
| idem | `CA-2 com prefers-reduced-motion…` e `CA-2 a landing não transborda…` (não são mais pulados) | CA-2 |
| `apps/web-e2e/src/refactor-ui/ca04-06-aprovacoes.spec.ts` | `CA-13 em Pendentes, o painel mostra os 7 itens detalhe-* na ordem de Solicitações e as ações vêm depois deles` | CA-13 |
| idem | `CA-13 no Histórico, o painel mostra os 7 itens detalhe-* na mesma ordem e nenhum acao-*` | CA-13 |

Mudanças no `ca02`: a rota é fixa em `/`; `DOCS_URL` vale `https://github.com/Alcadas/alcadas-docs` por padrão e pode ser sobrescrito por variável de ambiente. Saiu o `request.get` para a URL externa, porque o teste não deve depender de rede fora do app.

No `ca04-06`, a ordem é lida com `querySelectorAll` dentro de `detalhe-solicitacao` (os itens de Aprovações não são filhos diretos, então `testIdsFilhos()` não serve). O SOLICITANTE sem ações já é coberto pelo teste do CA-6 no mesmo arquivo.

**Aviso:** os dois testes do CA-13 e o do CA-14 dependem de seletores que o código atual não tem (`aba-pendentes`, `aba-historico`, `table-row`, `footer-link-documentacao`). Do jeito que o código está, eles **falhariam no seletor**, não no comportamento. O contrato desses `data-testid` está nas seções 5.3 e 5.7 da especificação; quem precisa mudar é o código (Codex), não o teste.

## 5. Critérios de aceite

| # | Critério | Status | Evidência / justificativa |
|---|---|---|---|
| 1 | Recuperar senha = Login | **NÃO VERIFICADO (estático)** | Árvore `auth-*` em `recuperar-senha.html:1/:12/:17/:24/:48`. Spec Jest `recuperar-senha.spec.ts:37-39`; e2e `ca01`. Ressalva: o estilo vem de `recuperar-senha.css` (`recuperar-senha.ts:11`), não do `.scss` que a revisão 2 citou |
| 2 | Landing: link de Documentação e reduced-motion | **NÃO VERIFICADO (estático)** | Rota `/` (P-06 resolvida pelo `#170`). e2e `ca02` agora roda sem variáveis. A URL definitiva ainda depende da P-03 |
| 3 | Painel de Solicitações: 7 itens na ordem e link de auditoria | **FALHA (estática)** | `requests.component.html` não tem nenhum `detalhe-*` nem `detalhe-link-auditoria` (seção 3). Nenhum spec Jest procura `detalhe-` em Solicitações. O e2e `ca03` falharia |
| 4 | Pendentes → Histórico, Histórico só leitura, sem Kanban | **FALHA (estática)** | O Kanban continua como padrão em Pendentes (`approvals.component.html:63-88`, `:284`; spec `:481`). Faltam `aba-pendentes`, `aba-historico` e `table-row`, então o e2e `ca04-06` falha no primeiro seletor. A parte "Histórico sem ações" está no código: `podeDeliberar()` exige `currentTab() === 'pendentes'` (`approvals.component.ts:334-343`) |
| 5 | Justificativa vazia ou só espaços rejeitada | **NÃO VERIFICADO (estático)**, com risco no e2e | Lógica: `reason.length < motivoMinimo` em `approvals.component.ts:999` e `:1024`; botões desabilitados por `trim().length` (`approvals.component.html:959`, `:1020`); spec `approvals.component.spec.ts:268`. Mas o e2e `ca04-06` usa `decisao-justificativa`/`decisao-erro`, que não existem mais em Aprovações. Backend: `decisoes.service.ts` (trim + 10 caracteres). Aprovar segue a P-04 |
| 6 | Sem alçada não vê os botões | **NÃO VERIFICADO (estático)** | `podeDeliberar()` devolve falso para SOLICITANTE (`approvals.component.ts:340`); botões só com `podeDeliberar(req)` (`approvals.component.html:804`). Backend: `@Roles(...PAPEIS_APROVADORES)` em `decisoes.controller.ts` |
| 7 | Fluxos usa a mesma Table de Solicitações | **FALHA (estática)** | Só `my-limits.component.html:133` usa `app-table`; Solicitações e Aprovações não usam (seção 3). Não há "mesma tabela" para comparar |
| 8 | Timeline com 4 estados e estado vazio | **NÃO VERIFICADO (estático)** | Spec `timeline-execucao.component.spec.ts:6` (4 estados, ordem, logs na falha), `:21` (texto "Este fluxo não possui etapas.") e `:32` (zero `timeline-step`). Usada em `requests.component.html:899` |
| 9 | AlertaRisco presente/ausente, `role="alert"`, contraste AA | **NÃO VERIFICADO (estático)** | Spec `alerta-risco.component.spec.ts:5`/`:14`. O componente só aparece dentro da timeline (não há `<app-alerta-risco` em `features/`). Contraste só no e2e `ca07-09` |
| 10 | Regras: diff só de estilos | **NÃO VERIFICADO (estático)** | Sem `git diff` aqui (só `pytest` é permitido). O `git status` do início da sessão não lista `rules-catalog.*` como alterado; o diff de `be4f021` cabe ao revisor (`revisao-codigo.md`) |
| 11 | Cada componente shared com teste Jest verde | **NÃO VERIFICADO (estático)** | Os seis specs existem (seção 3). "Verde" exige execução (P-01) |
| 12 | `.claude/worktrees` fora da suíte | **NÃO VERIFICADO (estático)** | Ver CA-16 |
| 13 | Painel de Aprovações = Solicitações, sem `acao-*` no Histórico | **NÃO VERIFICADO (estático)**, com ressalva | Ordem dos 7 `detalhe-*` e ações depois do link: `approvals.component.html:574-836`. Specs Jest `approvals.component.spec.ts:54`, `:61`, `:72`, `:91`; e2e novo em `ca04-06` (seção 4). **Ressalvas:** (a) "mesma ordem de Solicitações" não se sustenta enquanto Solicitações não tiver os `detalhe-*` (CA-3); (b) o e2e depende de `aba-*` e `table-row`, ausentes; (c) não achei spec Jest que confira zero `acao-*` no Histórico pelo DOM, só a filtragem (`:61`) |
| 14 | `href` = `URL_DOCUMENTACAO`, nova aba | **NÃO VERIFICADO (estático)**, com ressalva | `landing.component.ts:6`, `landing.component.html:299` (`[href]="urlDocumentacao"`, `target="_blank"`, `rel="noopener"`). Specs Jest `landing.component.spec.ts:72-87` (acham o link pelo texto). e2e novo em `ca02`. **Ressalva:** falta `data-testid="footer-link-documentacao"` (contrato 5.7), então o e2e falha no seletor |
| 15 | Specs de `timeline-execucao`, `alert` e `status-badge` completos | **NÃO VERIFICADO (estático)** | Timeline: `:21` e `:32`. Alert: `role="status"` para `info`/`success` (`alert.component.spec.ts:33`) e `dismissed` (`:42`). Status-badge: desconhecido → neutro (`status-badge.component.spec.ts:13`). Todos com `whenStable`, sem `fakeAsync`. O codex/testador ainda pode estar editando esses arquivos |
| 16 | Regex do `jest.preset.js` presa à raiz | **NÃO VERIFICADO (estático)** | `jest.preset.js:6-11`: caminho absoluto de `__dirname` + `.claude/worktrees`, escapado, com `^` e `[\\/]`. Rodando de dentro de um worktree, o `__dirname` é o do worktree, então ele não se exclui. Concatena os padrões do Nx (`:15-22`). Só a execução no Windows confirma o formato do caminho |
| 17 | `recuperar-senha.css` removido e sem referência | **FALHA (estática)** | O arquivo existe e é a folha de estilo ativa: `recuperar-senha.ts:11` tem `styleUrl: './recuperar-senha.css'`. Remover exige trocar essa linha para o `.scss`, e o `.ts` não está na lista do implementador (o arquiteto já avisou) |

## 6. Lacunas e perguntas

1. **Critérios sem teste executável hoje:** todos, por causa da P-01.
2. **Regressões a corrigir no código (Codex):**
   - recolocar os 7 `detalhe-*` e o `detalhe-link-auditoria` no painel de Solicitações (CA-3, base do CA-13);
   - `data-testid="aba-pendentes"`/`"aba-historico"` nas abas e `app-table` (com `table-row`) em Aprovações; remover o Kanban (CA-4, CA-7);
   - `decisao-justificativa`, `decisao-erro` e `decisao-confirmar` nos modais de decisão de Aprovações (CA-5);
   - `data-testid="footer-link-documentacao"` no link do rodapé (CA-14);
   - trocar `recuperar-senha.ts:11` para o `.scss` e remover o `.css` (CA-17), com autorização do moderador.
3. **Pergunta:** o link de auditoria deve usar `?solicitacao=` (Solicitações) ou `?solicitacaoId=` (Aprovações)? A auditoria aceita os dois, mas o contrato deveria ser um só.
4. **Comportamentos sem critério:** foco no título ao abrir e fechar o drawer; spinner estático sob reduced-motion; Dashboard, Orçamentos e Editor (P-02, P-05, P-07).

## 7. Pendências

- **P-01 (usuário):** autorizar `npx nx run-many -t test` e o `web-e2e`, ou valer o CI.
- **P-03:** URL definitiva da Documentação.
- **P-08:** forma dos PRs.

## 8. Veredito

Nenhum teste do projeto foi executado: os dois comandos do Nx foram bloqueados. Além disso, a leitura do código atual mostra **quatro falhas**: CA-3 (Solicitações sem `detalhe-*`), CA-4 (Kanban continua e as abas não têm `data-testid`), CA-7 (Solicitações e Aprovações sem `app-table`) e CA-17 (`.css` ainda referenciado). CA-13 e CA-14 estão implementados na lógica, mas os seletores de contrato faltam. O restante está NÃO VERIFICADO (estático).

VEREDITO: ALTERACOES
