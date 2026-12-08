# Decisões e pendências com o usuário: refatoração de UI/UX

- **Especificação:** [especificacao.md](./especificacao.md)
- **Regra:** um item só muda para **DECIDIDO** com a resposta explícita do usuário, registrada com a data.
- **Situação em 2026-12-07:** as perguntas foram levadas ao usuário. Nenhuma resposta foi recebida até agora.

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

### P-02. Lista concreta do Dashboard: PENDENTE (aguardando proposta da Codex)

A Codex ainda não entregou a lista de widgets mantidos e removidos. Ela deve ser anexada aqui antes de ir ao usuário. Formato esperado:

| Widget atual | Manter / Remover | Motivo |
|---|---|---|
| | | |

**Resposta:**

---

### P-03. URL oficial da Documentação (footer da Landing): PENDENTE

**Pergunta:** qual URL o link "Documentação" deve abrir? Pode ser um site externo, uma rota interna como `/tutoriais` ou outra.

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

### P-05. Qual tela é "Orçamentos (estilo IDE)"? PENDENTE

Não existe rota ou componente "Orçamentos" em `apps/web/src/app/app.routes.ts`. O candidato mais provável é o editor `features/limits/limits.component.*` (rotas `/alcadas/editor/:id` e `/alcadas/novo`), que tem 760 linhas de template. Mas esse é o Editor de Fluxos, que já está fora desta entrega.

**Pergunta:** a qual tela ou rota você se refere? Depois disso, a Codex entrega a lista de campos e ações visíveis.

**Resposta:**

---

### P-06. Landing page: criar ou existe em outro lugar? PENDENTE

`apps/web` não tem landing. A rota `/` redireciona para `/dashboard`, e os usuários sem sessão caem em `/login`.

**Opções:**

- **(a)** Criar a rota pública `/` com a landing. O `authGuard` passa a valer só para as rotas internas, o que muda o redirecionamento atual.
- **(b)** A landing está em outro repositório ou site, e fica fora do escopo deste repositório.

**Resposta:**

---

### P-07. Ações por etapa no Editor de Fluxos: PENDENTE (aguardando proposta da Codex)

Esta lista é necessária para a entrega separada do Editor. Formato esperado: para cada tipo de etapa, as ações disponíveis (adicionar, remover, reordenar, definir papel, definir quórum, definir faixa).

**Resposta:**

## Achados técnicos (não exigem decisão, mas afetam os critérios)

1. **`features/regras` não existe.** O critério 10 passa a valer para `apps/web/src/app/features/limits/pages/rules-catalog/`.
2. **`.claude/worktrees` existe** no workspace, e nem `jest.config.ts`, nem `jest.preset.js`, nem `apps/web/jest.config.cts` têm `testPathIgnorePatterns` ou `modulePathIgnorePatterns` para esse caminho. A Codex precisa adicionar a exclusão para cumprir o critério 12. A forma da correção está decidida em **ADR-D1** abaixo.
3. **O E2E é Playwright**, não Cypress. Já existem `apps/web-e2e/src/solicitacoes.spec.ts` e `primeiro-acesso.spec.ts`.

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

**Fora de escopo:** CA-2 (aguarda P-03 e P-06) e o versionamento dos componentes e specs novos, que ainda não estão no git. Commit e push dependem de ordem explícita do usuário.
