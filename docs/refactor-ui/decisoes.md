# Decisões e pendências com o usuário: refatoração de UI/UX

- **Especificação:** [especificacao.md](./especificacao.md)
- **Regra:** um item só muda para **DECIDIDO** com a resposta explícita do usuário, registrada com a data.
- **Situação em 2026-12-07:** as perguntas foram levadas ao usuário. Nenhuma resposta foi recebida até agora.
- **Atualização em 2026-12-07 (reunião conjunta, rodada de lacunas):**
  - as tabelas da P-02 e da P-07 foram preenchidas a partir do código;
  - a P-05 ganhou uma proposta de resposta;
  - a P-06 foi marcada como resolvida;
  - a P-08 é nova.
  - Os itens com "Proposta" continuam **PENDENTE** até o usuário responder.

## Decisões já fechadas (reunião conjunta)

| ID | Decisão | Origem |
|---|---|---|
| D-01 | Tokens e componentes shared vêm primeiro, cada um com spec Jest | Ata, decisão 1 |
| D-02 | Aprovações usa uma tabela com abas Pendentes e Histórico e drawer compartilhado. O Histórico é só leitura, e as ações aparecem só para quem tem alçada | Ata, decisão 2 |
| D-03 | Endpoints e DTOs ficam preservados. A única mudança de backend permitida é a validação de justificativa, com teste | Ata, decisão 3 |
| D-04 | Dashboard, Orçamentos e Editor dependem da aprovação das listas concretas | Ata, decisão 4 |
| D-05 | A Codex edita `apps/web/src/**`, `apps/api/**` e os specs. A Claude edita só `apps/web-e2e/**` e `docs/refactor-ui/**` | Ata, decisão 6 |
| D-06 | Os e2e usam os `data-testid` definidos na especificação | Arquiteto (especificação, A6) |
| D-07 | A rota `/riscos` continua existindo. O alerta contextual é um acréscimo, não substitui a tela | Arquiteto (especificação, A4). O usuário pode reverter |

## Pendências (perguntas ao usuário)

### P-01. Autorização dos comandos de verificação: PENDENTE

Os runners autorizados (`python -m unittest`, `python -m pytest` e `pytest`) não cobrem este projeto. O `python -m pytest` coletou 0 testes e saiu com exit 5. O projeto usa Jest (`apps/web/jest.config.cts`) e Playwright (`apps/web-e2e/playwright.config.mts`).

**Pergunta:** você autoriza estes comandos como oficiais de verificação?

- `npx nx test web`, com Jest no frontend;
- `npx nx test api`, com Jest no backend, necessário para os critérios 5 e 6;
- `npx nx e2e web-e2e`, com Playwright, que sobe o app em `localhost:4200`.

**Sem autorização,** todos os 12 critérios ficam registrados como **NÃO VERIFICADO**.

**Resposta:**

---

### P-02. Lista concreta do Dashboard: PENDENTE (proposta pronta, aguardando o usuário)

**Levantamento** feito no commit `be4f021`, com base em `apps/web/src/app/features/dashboard/dashboard.component.html` (abreviado **html**) e `dashboard.component.ts` (abreviado **ts**). A tabela vale para o painel de gestão. Quem só solicita vê o `PainelSolicitanteComponent` (`html:358`, `#200`), que fica como está.

| # | Widget atual | Onde | Proposta | Motivo |
|---|---|---|---|---|
| 1 | Banner de boas-vindas com atalhos ("Ir para Aprovações", "Ajustar Pedidos", "Nova Solicitação") | `html:38-67` | **Manter** em uma linha só, mais baixa | É o principal ponto de ação. Hoje ocupa altura de card inteiro |
| 2 | Banner "aguardando sua assinatura", com até 3 chips | `html:71-96` | **Remover** | Repete o KPI "Aguardando deliberação" (#4) e o botão "Ir para Aprovações" do banner (#1). Os dois levam ao mesmo destino. Impacto: o `dashboard.component.spec.ts:114` e o `:117` testam o `pending-signature-banner` |
| 3 | KPI "Orçamento comprometido", com barra de % | `html:102-116` | **Manter** | É um indicador principal |
| 4 | KPI "Aguardando deliberação", clicável | `html:119-148` | **Manter** | É um indicador principal e leva à fila (`kpi-pendentes`) |
| 5 | KPI "Processadas" (total, aprovadas e recusadas) | `html:151-171` | **Manter** e corrigir a cor | "recusadas" usa a classe `text-success` (`html:169`), uma cor enganosa |
| 6 | KPI "Governança · 100%" | `html:174-194` | **Remover** | O "100%" é um valor fixo (`html:188`), sem nenhuma verificação por trás. Ele também afirma uma integridade que não foi conferida. A contagem de fluxos não justifica um card próprio |
| 7 | Gráfico de valores por solicitação (`app-request-bar-chart`) | `html:198-203`, `ts:154-167` | **Remover** | Mostra só as 8 primeiras solicitações da lista e usa uma "média aceita" fixa de `45000` (`html:201`). O dado é pouco útil e ocupa a maior área da tela |
| 8 | Card "Taxa de Aprovação" com distribuição por departamento | `html:206-269` | **Manter, sem o seletor Dia/Sem/Mês** | A taxa e a distribuição são úteis. Já o seletor (`html:216-241`) só grava o `selectedPeriod` (`ts:172`, `ts:385`), e nenhum cálculo usa esse valor. Impacto: o `dashboard.component.spec.ts:121` testa o seletor |
| 9 | Tabela "Solicitações Recentes" (6 linhas), com busca | `html:274-326` | **Manter, sem a busca** | Dá acesso rápido aos pedidos. A busca (`html:280-289`) repete o filtro de `/solicitacoes` |
| 10 | "Visão por Categoria" | `html:328-354` | **Remover** | É uma segunda quebra do mesmo valor do #8. Com o #8 e o #9, o espaço vazio do grid inferior desaparece |
| 11 | Código sem uso no `.ts` | `quickCards` (`ts:235-276`), `requests`, `filteredRequests`, `approveRequest`, `setTab`, `selectedTab`, `searchQuery` (`ts:173-174`, `ts:330-391`) | **Remover** | Nada disso aparece no template. O `approveRequest` (`ts:375`) aprova direto pelo dashboard e passa por fora da tela de decisão. Mesmo sem uso, é um risco |

**Resultado proposto:** o banner (#1), uma linha com 3 KPIs (#3, #4, #5) e uma grade de duas colunas com a Taxa por departamento (#8) e as Solicitações Recentes (#9).

**Pergunta:** você aprova a coluna "Proposta" como está? Se não, diga quais linhas mudam.

**Resposta:**

---

### P-03. URL oficial da Documentação (footer da Landing): PENDENTE

**Pergunta:** qual URL o link "Documentação" deve abrir? Pode ser um site externo, uma rota interna como `/tutoriais` ou outra.

**Valor provisório (reunião conjunta de 2026-12-07):** `https://github.com/Alcadas/alcadas-docs`, o endereço citado no `CLAUDE.md`.
- Ele fica na constante `URL_DOCUMENTACAO`, em `landing.component.ts`, e é coberto pelo CA-14 (ver [especificacao.md](./especificacao.md), seção 7).
- Se a resposta indicar o GitHub Pages publicado do `alcadas-docs`, muda só o valor da constante.
- O `DOCS_URL` do e2e `ca02-landing.spec.ts` também muda, a não ser que seja sobrescrito por variável de ambiente.

**Resposta:**

---

### P-04. Justificativa obrigatória também para Aprovar? PENDENTE

**Situação atual no código:**

- Rejeitar e Pedir revisão exigem `motivo` com `trim()` e no mínimo 10 caracteres, e o backend retorna 400. A validação está em `apps/api/src/app/solicitacoes/decisoes.service.ts`, `validateDecisionReason`.
- Aprovar usa `observacao`, que é **opcional** em `DecisaoAprovacaoDto`.
- O `decisoes.service.spec.ts` testa `"Sem verba"`, que tem menos de 10 caracteres. *Atualização em 2026-12-07:* o spec já cobre o motivo só com espaços (`decisoes.service.spec.ts:143` e `:155`). O que falta é o teste equivalente no front (veja CA-D4 abaixo).

**Opções:**

- **(a) Recomendada:** manter Aprovar com justificativa opcional. A mudança de backend passa a ser só o teste novo para motivo composto só de espaços, sem alterar o contrato.
- **(b)** Tornar a observação obrigatória também em Aprovar. Isso muda o comportamento da API e quebra clientes que aprovam sem observação.

**Resposta:**

---

### P-05. Qual tela é "Orçamentos (estilo IDE)"? PENDENTE (proposta pronta, aguardando o usuário)

Nem `apps/web/src/app/app.routes.ts` nem o menu (`shared/components/sidebar/sidebar.component.ts:81-138`) têm uma rota ou um item "Orçamentos". Procurei pelos termos "Orçamento", "IDE" e "budget" nos templates e encontrei dois candidatos.

**Proposta de resposta: candidato A.** É a visão **"Fluxo & Auditoria"** do Editor de Fluxos (`features/limits/limits.component.html:463-593`), que abre pelas rotas `/alcadas/editor/:id` e `/alcadas/novo` e pela aba `btn-mode-advanced`. Motivos:
- é a única tela com um layout de IDE: lista de "execuções" à esquerda, como um explorador de arquivos, pipeline ao centro e um painel de trilha com ações embaixo;
- é a tela com mais informação junta;
- o próprio código a chama de "estilo GitHub Actions" (`limits.component.ts:65`).

**Elementos visíveis hoje no candidato A** (arquivo `limits.component.html`):

| # | Elemento | Linha | Tipo | Sugestão para simplificar (o usuário decide) |
|---|---|---|---|---|
| 1 | Botão "Voltar" | `:14-17` | ação | Manter |
| 2 | Título do fluxo, só leitura e com estilo inline | `:32-34` | campo | Manter, usando tokens |
| 3 | Chip do código, que mostra o valor fixo `#FLX-104` quando não há id | `:36` | campo | Remover o valor fixo. Em fluxo novo, não mostrar o chip |
| 4 | Seletor de modo "Fluxo & Auditoria" / "Configurar" | `:40-61` | ação | Manter |
| 5 | Chips de departamento, categoria, status e teto | `:133-140` | campos | Manter só status e teto. Departamento e categoria já estão no título e no "Configurar" |
| 6 | Cabeçalho "Execuções no Fluxo" com contador | `:468-471` | campo | Manter |
| 7 | 5 chips de filtro (Todos, Aprovados, Reprovados, Em análise, Em ajuste) | `:473-479` | ações | Trocar por um `select` ou por 3 abas (Em andamento, Concluídos, Todos) |
| 8 | Item "Estrutura do Fluxo" | `:482-494` | ação | Manter |
| 9 | Item de execução: código, status, título, solicitante e valor | `:496-517` | campos | Deixar só código, status e título. Solicitante e valor vão para o detalhe |
| 10 | Vazio: "Nenhuma execução encontrada neste filtro." | `:518-520` | estado | Manter (RNF08) |
| 11 | Pipeline `app-workflow-actions-pipeline` | `:526-533` | visual | Manter. É o centro da tela |
| 12 | Título "Trilha de Auditoria SHA-256 · código" | `:539` | campo | Trocar por "Trilha de auditoria". Pelo `#180`, o "SHA-256" não aparece em rótulos |
| 13 | Texto de ajuda sobre clicar na etapa | `:540-546` | texto | Remover. Vira `title` ou tooltip |
| 14 | Botão "Verificar integridade" | `:549-558` | ação | Manter |
| 15 | Botões "JSON" e "CSV" | `:559-566` | ações | Juntar num menu "Exportar" |
| 16 | Faixa com o resultado da verificação | `:570-575` | estado | Manter, usando `app-alert` |
| 17 | "Carregando trilha criptográfica…" | `:577-578` | estado | Manter, com texto simples: "Carregando trilha…" |
| 18 | Grafo `app-audit-trail-graph` | `:580-587` | visual | Manter |

Hoje são 18 elementos visíveis. Com as sugestões, sobram 13, e só 3 deles são botões de ação no painel da trilha.

**Candidato B:** a lista de departamentos em Configurações › Organização. Cada departamento mostra o teto orçamentário mensal (`features/settings/pages/organization/organization.component.html:446-448`), com "Editar" e "Remover" (`:450-464`) e o campo "Orçamento Mensal" no formulário (`:357`). Esta é a única tela onde o termo "orçamento" aparece como dado editável, mas o layout não tem nada de IDE.

**Pergunta:** "Orçamentos (estilo IDE)" é o candidato A (recomendado), o B ou outra tela? Se for o A, você aprova a coluna de sugestões?
- Atenção: o candidato A fica dentro do Editor de Fluxos (D-04).
- Se for confirmado, a simplificação da visão "Fluxo & Auditoria" entra junto com a entrega do Editor ou vem antes dela, num PR próprio. Diga qual das duas prefere.

**Resposta:**

---

### P-06. Landing page: criar ou existe em outro lugar? RESOLVIDO (`#170`)

**Resolvida sem precisar perguntar ao usuário.** O `CLAUDE.md` ("Telas públicas", `#170`) registra que `/` é a landing e que só as rotas internas levam ao `/login`. O código confirma:
- a rota `''` com `pathMatch: 'full'` carrega o `LandingComponent` sem `authGuard` (`apps/web/src/app/app.routes.ts:5-13`);
- `/inicio` redireciona para `/` (`app.routes.ts:14-18`).

A afirmação anterior, de que "`/` redireciona para `/dashboard`", estava desatualizada (ver o achado técnico 4). Para a landing, só resta a P-03 (URL da Documentação).

---

### P-07. Ações por etapa no Editor de Fluxos: PENDENTE (proposta pronta, aguardando o usuário)

**Como o editor funciona hoje** (`features/limits/limits.component.*`, commit `be4f021`):
- O fluxo é uma lista de nós do tipo `NodeType` (`limits.models.ts:3`): `TRIGGER`, `CONDITION_VALUE`, `APPROVER`, `RISK_CHECK`, `SLA_TIMER` e `TERMINAL`.
- O template **não edita nó por nó.** Os métodos `selectNode`, `addNode`, `deleteNode`, `moveNode`, `updateConfig`, `startInsertBetween` e `unlinkSelectedNodeFromCatalog` (`limits.component.ts:474-627` e `:812`) não aparecem em nenhum `.html` de `features/limits`. Uma busca encontrou zero ocorrências.
- Toda a edição acontece no modo "Configurar" (`editorMode() === 'simple'`, `limits.component.html:278-461`). Ele trabalha com **faixas** e **controles globais** e reconstrói os nós com `construirNosDeFaixas()` (`limits.component.ts:765-802`).

**Ações disponíveis hoje e proposta** (arquivo `limits.component.html`, salvo indicação):

| Tipo de etapa | Ações na tela hoje | Onde | Ações que não existem | Proposta (o usuário decide) |
|---|---|---|---|---|
| `TRIGGER` (Gatilho) | Definir o departamento e a categoria do fluxo | `:82-92`, `:97-106`, sincronizado por `syncTriggerNodeWithMeta` (`limits.component.ts:931`) | Remover, reordenar | Manter. O gatilho é fixo, sempre a primeira etapa, e não pode ser removido |
| `CONDITION_VALUE` + `APPROVER` (uma **faixa**) | Adicionar faixa; remover faixa (só se houver mais de uma); definir "De", "Até" (vazio é sem limite) e "Quem aprova" | `:340-343` (`addSimpleFaixa`, `ts:833`), `:390-399` (`removeSimpleFaixa`, `ts:853`), `:350-359`, `:363-373`, `:377-387` (papéis vindos de `PAPEIS_APROVADOR_REGRA`, `ts:254`) | Reordenar (a ordem vem dos valores); quórum por faixa | Manter. A reordenação continua implícita pelo valor. **Pergunta:** o quórum continua global ou passa a ser por faixa? Ver a observação 1 abaixo |
| Quórum (atributo do `APPROVER`) | Ligar ou desligar a "Dupla aprovação", que vale para **todas** as faixas | `:412-417` (`setSimpleDuplaAprovacao`, `ts:859`) | Quórum por faixa | Manter global nesta entrega |
| `RISK_CHECK` | Ligar ou desligar o "Bloquear fracionamento (30 dias)" | `:425-430` (`setSimpleAntiFracionamento`, `ts:869`) | Mudar a janela (fixa em 30 dias); escolher entre duplicidade e fracionamento | Manter como liga/desliga. A janela de 30 dias é regra do `RiscosService` (`#202`) e fica fora do escopo |
| `SLA_TIMER` | "Sem SLA" ou 12, 24, 48 e 72 h | `:439-442` (`setSimpleSlaHours`, `ts:864`, presets em `ts:255`) | Escolher para quem escalonar (`escalateTo` fixo) | Manter |
| `TERMINAL` (Conclusão) | Nenhuma | sempre a última etapa (`ts:537`) | Todas | Manter sem ações |
| Fluxo inteiro | Renomear (`:22-29`), mudar o status (`:111-122`), salvar (`:64-72`), excluir (`:447-459`) e simular um valor (`:290-312`) | | | Manter. Ao reformular, juntar "Salvar" e "Excluir" num rodapé fixo |

**Observações para a decisão:**
1. **Quórum por faixa:** muda o que `construirNosDeFaixas()` (`libs/shared`) gera e pode mudar o `totalEtapas` calculado pela API e por `previaDeAprovadores()` (`#179`). Isso é lógica de alçada e está **fora do escopo** desta refatoração. Se você quiser, vira uma issue separada.
2. **Código sem uso:** os métodos de edição nó a nó (`ts:474-627`) e o array de exemplo com 6 nós (`ts:382-462`) podem ser removidos na entrega do Editor. Não fazem parte da tela atual.
3. **Proposta de layout:** as etapas passam a aparecer em ordem vertical, iguais à `app-timeline-execucao`:
   - Gatilho, Riscos, Faixas, SLA e Conclusão;
   - cada etapa com seus controles ao lado.
   - Isso substitui as três seções soltas (simulador, faixas e controles) de hoje. As ações continuam as mesmas da tabela, sem nenhuma ação nova.

**Pergunta:** você aprova a coluna "Proposta"? E o quórum continua global?

**Resposta:**

---

### P-08. Como a `refactor/regras` vira PR? PENDENTE

**Contexto:**
- O commit `be4f021` e as correções desta rodada (CA-13 a CA-17) estão na branch `refactor/regras`.
- O nome dela não segue o padrão do `CLAUDE.md` (`feat|fix|docs|chore|test/#<issue>-descricao`, a partir da `develop`).
- Pela regra registrada na memória do projeto, push e PR só acontecem com ordem explícita sua, um passo por vez.

**Opções:**
- **(a) Vários PRs.** A branch é dividida em PRs menores, cada um com sua issue e uma branch `feat/#<issue>-...`, nesta ordem:
  1. tokens e shared;
  2. autenticação e landing;
  3. Solicitações;
  4. Aprovações;
  5. trilha, fluxos e riscos.
  - Prós: revisão menor e mais fácil de reverter.
  - Contras: dá trabalho separar os commits, e os PRs dependem uns dos outros.
- **(b) Um PR único.** A branch é renomeada para `feat/#<issue>-refatoracao-ui` e vira um PR para a `develop`, com uma issue-mãe que referencia as entregas.
  - Prós: rápido e sem risco de conflito na separação.
  - Contras: o diff fica grande para uma revisão só.

**Recomendação:**
- **(b)**, porque o trabalho já está num commit integrado.
- Dashboard, Orçamentos (P-05) e Editor (P-07) ficam para PRs próprios depois.

**Pergunta:** (a) ou (b)? Você cria as issues, ou quer que elas sejam preparadas para sua revisão antes de abrir?

**Resposta:**

## Achados técnicos (não exigem decisão, mas afetam os critérios)

1. **`features/regras` não existe.** O critério 10 passa a valer para `apps/web/src/app/features/limits/pages/rules-catalog/`.
2. **`.claude/worktrees` existe** no workspace, e nem `jest.config.ts`, nem `jest.preset.js`, nem `apps/web/jest.config.cts` têm `testPathIgnorePatterns` ou `modulePathIgnorePatterns` para esse caminho. A Codex precisa adicionar a exclusão para cumprir o critério 12. A forma da correção está decidida em **ADR-D1** abaixo.
3. **O E2E é Playwright**, não Cypress. Já existem `apps/web-e2e/src/solicitacoes.spec.ts` e `primeiro-acesso.spec.ts`, além dos e2e de aceite `ca01` a `ca09` em `apps/web-e2e/src/refactor-ui/`.
4. **Landing (correção de 2026-12-07).** A versão anterior deste achado e da especificação dizia que o `apps/web` não tem landing e que `/` redireciona para `/dashboard`. **Isso está errado.** No código atual:
   - `/` carrega o `LandingComponent` (`app.routes.ts:5-13`, `features/landing/`), conforme o `#170`;
   - o footer tem links de rolagem (`landing.component.html:295-298`), mas ainda não tem o link "Documentação". Isso é coberto pelo CA-14.
5. **Componentes versionados (correção de 2026-12-07).** Os componentes shared, a landing, as abas de Aprovações, a timeline, o alerta de risco e os e2e `ca01` a `ca09` **já estão versionados** no commit `be4f021` da `refactor/regras`. Não estão "fora do git".

## Retomada do veredito ALTERACOES (reunião conjunta de 2026-12-07)

Esta seção é o **contrato** para a revisão (revisor Claude) e para o QA (D2). Ela vem do veredito **ALTERACOES** em [relatorio-qa.md](./relatorio-qa.md).

**Responsáveis por arquivo (cada arquivo tem um único dono):**

| Ação | Dono | Arquivos |
|---|---|---|
| D1 | Codex (implementador) | `jest.preset.js`, `jest.config.ts` |
| D4 | Codex (testador) | `apps/web/src/app/features/requests/requests.component.spec.ts`, `apps/web/src/app/features/approvals/approvals.component.spec.ts` |
| D5 | Codex (testador) | `apps/web/src/app/shared/components/{table,card,alert,alerta-risco,status-badge,timeline-execucao}/*.spec.ts` |
| D2 | Claude (QA) | `docs/refactor-ui/relatorio-qa.md` |
| Revisão | Claude (revisor) | só lê, não edita |
| D3 | Usuário | autoriza a execução (P-01) |

**Ordem:** D1 → D4 e D5 em paralelo → revisão → D2 → D3.

### ADR-D1. Excluir `.claude/worktrees` da descoberta do Jest

**Contexto.**
- `jest.config.ts:5` monta `projects` com `getJestProjectsAsync()`, sem filtro. Essa função pode encontrar os `jest.config.cts` copiados em `.claude/worktrees/*/apps/*`, e cada cópia vira um projeto Jest a mais.
- `jest.preset.js:3` exporta só `{ ...nxPreset }`. Não há `testPathIgnorePatterns` nem `modulePathIgnorePatterns`.
- `apps/web`, `apps/api` e `apps/api-e2e` usam `preset: '../../jest.preset.js'` em `jest.config.cts:3` e **não definem `rootDir`**. Então, nos padrões herdados do preset, `<rootDir>` vale o diretório do projeto (`apps/web/`, por exemplo), e não a raiz do repositório.
- O ambiente é Windows, então os caminhos podem chegar ao Jest com `\` ou com `/`.

**Opções consideradas.**

| Opção | Descrição | Avaliação |
|---|---|---|
| A | `'<rootDir>/.claude/worktrees/'` no preset | **Descartada.** `<rootDir>` vira `apps/<projeto>/`, e o padrão não casa com nada. Também não impede que a raiz descubra projetos dentro dos worktrees. |
| B | Regex sem `<rootDir>` no preset | Necessária, mas sozinha não basta: protege a busca de arquivos dentro de cada projeto, mas não a descoberta de projetos na raiz. |
| C | Filtro em `projects` no `jest.config.ts` | Necessária, mas sozinha não basta: protege a descoberta de projetos, mas não protege um projeto cuja árvore inclua o caminho, nem o mapa de módulos (haste). |
| **B + C** | Regex no preset e filtro na raiz | **Escolhida.** |

**Escolha.** B + C.
1. **Preset:** acrescentar a regex `[\\/]\.claude[\\/]worktrees[\\/]` a `testPathIgnorePatterns` e a `modulePathIgnorePatterns`. Os valores que já vêm do `nxPreset` precisam ser **concatenados**, não substituídos. Se o `nxPreset` não definir algum dos campos, parte-se de `[]`. No código JS, a string literal fica `'[\\\\/]\\.claude[\\\\/]worktrees[\\\\/]'`.
2. **Raiz:** em `jest.config.ts`, filtrar o resultado de `getJestProjectsAsync()`, descartando toda entrada que contenha `.claude/worktrees` ou `.claude\worktrees`. A forma recomendada é testar a mesma regex ou normalizar `\` para `/` antes de comparar.

**Consequências.**
- **Positivas:** cobre os dois pontos de entrada (descoberta de projetos e busca dentro de cada projeto), custa duas mudanças pequenas de config e não altera nenhum `jest.config.cts` de projeto.
- **Riscos e custo de mudança:**
  - Se um projeto vier a definir `testPathIgnorePatterns` ou `modulePathIgnorePatterns` no próprio `jest.config.cts`, ele **substitui** o valor do preset e a proteção some. Por isso o CA-D3 é uma regra permanente, não só uma checagem desta entrega.
  - O formato exato do caminho que `getJestProjectsAsync()` devolve no Windows só se confirma executando o Jest (depende de D3/P-01). A regex com os dois separadores reduz esse risco, mas não o elimina.
  - Se o diretório de worktrees mudar de nome ou de lugar, os dois padrões precisam mudar juntos.

### Critérios de aceite desta retomada

Cada critério é verificável por leitura ou por busca. Enquanto o usuário não autorizar a execução (D3/P-01), o QA registra o resultado como **"NÃO VERIFICADO (estático)"**, ou **"corrigido (estático)"** no caso do CA-12. Nenhum desses status equivale a **APROVADO**.

| CA | Critério | Como verificar |
|---|---|---|
| CA-D1 | `jest.preset.js` tem um padrão de worktree em `testPathIgnorePatterns` **e** em `modulePathIgnorePatterns`. O padrão aceita `/` e `\` como separador, e os valores do `nxPreset` continuam presentes (concatenados). | Busca por `worktrees` em `jest.preset.js`: duas ocorrências, uma em cada campo. A leitura confirma a classe `[\\/]` e o espalhamento (`...`) dos valores do `nxPreset`. |
| CA-D2 | `jest.config.ts` exclui de `projects` todo caminho que contenha `.claude/worktrees` ou `.claude\worktrees`. | Leitura de `jest.config.ts`: há um `.filter(...)` sobre o retorno de `getJestProjectsAsync()` que trata os dois separadores. |
| CA-D3 | Nenhum `apps/*/jest.config.cts` define `testPathIgnorePatterns` nem `modulePathIgnorePatterns`. | Busca por esses dois nomes em `apps/*/jest.config.cts`: zero ocorrências. Situação em 2026-12-07: zero. |
| CA-D4 | `requests.component.spec.ts` e `approvals.component.spec.ts` têm, cada um, um caso com motivo `'   '` em uma ação que exige motivo. O caso prova que o serviço de decisão (`decide` / `requestsService.decide`) **não** é chamado. | Busca por `'   '` nos dois specs, e a leitura mostra `expect(...decide).not.toHaveBeenCalled()` no mesmo caso. A validação testada está em `requests.component.ts:709` e `approvals.component.ts:169`. |
| CA-D5 | Os seis specs (`table`, `card`, `alert`, `alerta-risco`, `status-badge`, `timeline-execucao`) cobrem o caso principal **e** a entrada vazia ou `null`. | Leitura de cada spec: pelo menos um `it` com dados válidos e um `it` com lista vazia, `''`, `null` ou `undefined`, conforme a API do componente. |
| CA-D6 | `relatorio-qa.md` mostra o status de CA-1 a CA-12 com evidência `arquivo:linha`. O que não foi executado aparece como **"NÃO VERIFICADO (estático)"**, o CA-12 aparece como **"corrigido (estático)"** só depois que CA-D1, CA-D2 e CA-D3 passarem, o CA-2 continua condicionado a P-03 e P-06, e o relatório **não** emite APROVADO sem a D3. | Leitura do relatório: cada linha de CA tem status e referência `arquivo:linha`. |

**Para sair de "estático" para aprovado** (depende de D3/P-01): `npx nx run-many -t test` termina sem erro e a lista de suítes executadas não tem nenhum caminho com `.claude/worktrees`. Depois disso, `npx nx e2e web-e2e` passa.

**Fora de escopo:** o CA-2 aguarda só a P-03, porque a P-06 foi resolvida pelo `#170`. Enquanto isso, o CA-14 cobre o link com a URL provisória. Os componentes e specs já estão versionados no `be4f021` (achado técnico 5). Commit, push e PR dependem de ordem explícita do usuário (P-08).
