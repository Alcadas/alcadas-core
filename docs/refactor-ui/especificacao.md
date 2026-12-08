# Especificação técnica: refatoração de UI/UX do Alçadas

- **Status:** rascunho para execução (dez/2026)
- **Origem:** ata da reunião conjunta Claude × Codex
- **Decisões e pendências com o usuário:** [decisoes.md](./decisoes.md)

## 1. Objetivo e escopo

O objetivo é padronizar a interface do `apps/web` (Angular/Nx) para melhorar a legibilidade, a hierarquia da informação e a consistência. Isso inclui substituir o Kanban de Aprovações, reorganizar o drawer de Solicitações, criar uma timeline de execução no estilo GitHub Actions e tratar riscos como alerta contextual.

**Fora do escopo:**

- regras de negócio de alçada, SoD e anti-fracionamento;
- a lógica de criação de regras;
- endpoints e DTOs, porque os contratos ficam preservados;
- a pasta `.claude/worktrees`;
- o Editor de Fluxos, que terá entrega separada depois da aprovação das ações por etapa (ver `decisoes.md`, D-04).

## 2. Mapa do código atual

Levantamento feito em `refactor/regras`. A ata usou nomes genéricos; esta tabela fixa os caminhos reais.

| Conceito na ata | Caminho real | Observação |
|---|---|---|
| Tokens globais | `apps/web/src/styles.scss` | |
| Componentes shared | `apps/web/src/app/shared/components/` | Já existem `right-drawer`, `page-header`, `sidebar`, `notificacao` e `tour` |
| Login / Recuperar senha | `features/auth/pages/login/`, `features/auth/pages/recuperar-senha/` | Rotas `/login` e `/recuperar-senha`. Recuperar senha usa `.css`, e Login usa `.scss` |
| Solicitações | `features/requests/` | Rota `/solicitacoes`, modelo `RequestItem` em `requests.models.ts` |
| Aprovações (Kanban) | `features/approvals/` | Rota `/aprovacoes` |
| Fluxos (listagem) | `features/limits/pages/my-limits/` | Rota `/alcadas/minhas-alcadas` |
| Editor de Fluxos | `features/limits/limits.component.*` | Rotas `/alcadas/editor/:id` e `/alcadas/novo` |
| **Regras** | `features/limits/pages/rules-catalog/` | Rota `/alcadas/regras`. **A pasta `features/regras` não existe.** O critério 10 vale para este caminho |
| Auditoria | `features/audit/audit.component.ts` | Rota `/auditoria` |
| Riscos | `features/risks/risks.component.ts` | Rota `/riscos` |
| Dashboard | `features/dashboard/` | Rota `/dashboard` |
| Orçamentos (estilo IDE) | **não identificado** | Pendência P-05 |
| Landing page | **não existe** em `apps/web` | `/` redireciona para `/dashboard`. Pendência P-06 |
| Backend de decisões | `apps/api/src/app/solicitacoes/decisoes.controller.ts` e `decisoes.service.ts` | |
| E2E | `apps/web-e2e/src/` (Playwright) | |

## 3. Design system: tokens

**Arquivo:** `apps/web/src/styles.scss`. Usar custom properties CSS para que os temas continuem possíveis. Nenhum componente novo ou refatorado pode ter cor, raio ou espaçamento literal fora destes tokens. As exceções são `0` e `100%`.

| Grupo | Tokens mínimos |
|---|---|
| Cor (marca) | `--color-primary`, `--color-primary-hover`, `--color-on-primary` |
| Cor (neutros) | `--color-bg`, `--color-surface`, `--color-surface-muted`, `--color-border`, `--color-text`, `--color-text-muted` |
| Cor (semântica) | `--color-success`, `--color-warning`, `--color-danger`, `--color-info`, cada uma com variante `-bg` e `-text`. O par `-text` sobre `-bg` deve ter contraste ≥ 4.5:1 (AA) |
| Tipografia | `--font-family-base`, `--font-size-xs/sm/md/lg/xl/2xl`, `--font-weight-regular/medium/semibold`, `--line-height-base` |
| Espaçamento | `--space-1` a `--space-8`, em escala de 4px (4, 8, 12, 16, 24, 32, 40, 48) |
| Borda / raio | `--radius-sm`, `--radius-md`, `--radius-lg`, `--border-width` |
| Elevação | `--shadow-sm`, `--shadow-md` |
| Movimento | `--motion-duration-fast`, `--motion-duration-base`, `--motion-easing`. Dentro de `@media (prefers-reduced-motion: reduce)` as durações valem `0ms` |

## 4. Contratos dos componentes shared

Regras comuns a todos:

- componente `standalone`;
- API com signals (`input()`/`output()`), como o `right-drawer` atual;
- prefixo `app-`;
- um `*.spec.ts` ao lado de cada componente (critério 11);
- atributos `data-testid` estáveis, listados abaixo, para o e2e. Os testes e2e usam esses atributos e não classes CSS.

Pasta: `apps/web/src/app/shared/components/<nome>/`.

### 4.1 Card: `app-card`

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `title` | `string \| undefined` | `undefined` |
| input | `subtitle` | `string \| undefined` | `undefined` |
| input | `padding` | `'none' \| 'sm' \| 'md' \| 'lg'` | `'md'` |
| input | `variant` | `'default' \| 'muted' \| 'outlined'` | `'default'` |
| slots | `[card-actions]`, conteúdo padrão, `[card-footer]` | | |

`data-testid`: `card`, `card-title`.

### 4.2 Table: `app-table`

```ts
export interface TableColumn<T> {
  key: string;                    // identificador único da coluna
  header: string;
  cell?: (row: T) => string;      // texto simples; para conteúdo rico, usar template por key
  align?: 'start' | 'end' | 'center';
  width?: string;
  sortable?: boolean;
}
export type TableState = 'loading' | 'ready' | 'error' | 'empty';
```

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `columns` | `TableColumn<T>[]` | obrigatório |
| input | `rows` | `T[]` | `[]` |
| input | `trackBy` | `(row: T) => string` | obrigatório |
| input | `state` | `TableState` | `'ready'` |
| input | `emptyMessage` | `string` | `'Nenhum registro encontrado.'` |
| input | `selectedId` | `string \| null` | `null` |
| output | `rowClick` | `T` | |
| output | `sortChange` | `{ key: string; direction: 'asc' \| 'desc' }` | |
| content | `ng-template` com `appTableCell="<key>"` para célula customizada | | |

Regras:

- Quando `state === 'ready'` e `rows` está vazio, a tabela mostra o estado vazio.
- A linha é focável e responde a Enter, com o mesmo efeito do clique.

`data-testid`: `table`, `table-row`, `table-empty`, `table-loading`.

### 4.3 Drawer: `app-right-drawer` (evolução do existente)

O contrato atual em `shared/components/right-drawer/right-drawer.component.ts` é mantido. Acréscimos:

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| slot | `[drawer-footer]` | barra de ações fixa no rodapé | |
| input | `ariaLabel` | `string \| undefined` | usa `title` |

Comportamento:

- Esc e clique no backdrop emitem `closed`. Já é assim hoje e deve continuar.
- Ao abrir, o foco vai para o título.
- Ao fechar, o foco volta ao elemento que abriu o drawer.

`data-testid`: `drawer`, `drawer-title`, `drawer-close`, `drawer-footer`.

### 4.4 Badge de status: `app-status-badge`

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `variant` | `'primary' \| 'success' \| 'warning' \| 'danger' \| 'neutral' \| 'info'` | `'neutral'` |
| input | `label` | `string` | obrigatório |
| input | `icon` | `string \| undefined` | `undefined` |

Regras:

- Reaproveitar `DrawerBadgeVariant`, acrescentando `info`.
- O mapeamento `StatusSolicitacao → variant` fica numa função pura exportada, `statusToBadgeVariant(status)`, com teste.

`data-testid`: `status-badge`.

### 4.5 Alert: `app-alert`

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `severity` | `'info' \| 'success' \| 'warning' \| 'danger'` | `'info'` |
| input | `title` | `string \| undefined` | |
| input | `dismissible` | `boolean` | `false` |
| output | `dismissed` | `void` | |
| conteúdo | corpo do alerta | | |

Regras:

- `role="alert"` para `warning` e `danger`, `role="status"` para `info` e `success`.
- A cor nunca é o único sinal: o alerta sempre tem ícone e texto.

`data-testid`: `alert`.

### 4.6 TimelineExecucao: `app-timeline-execucao` (estilo GitHub Actions)

```ts
export type EstadoEtapa = 'pendente' | 'em_execucao' | 'sucesso' | 'falha';

export interface EtapaExecucao {
  id: string;
  ordem: number;                 // 1..n, define a ordem de exibição
  nome: string;                  // ex.: "Aprovação N1"
  responsavel?: string;          // nome ou papel
  estado: EstadoEtapa;
  inicio?: string;               // ISO-8601
  fim?: string;                  // ISO-8601
  logs: LogEtapa[];              // pode ser vazio
  risco?: RiscoEtapa;            // quando presente, renderiza AlertaRisco na etapa
}

export interface LogEtapa {
  timestampUtc: string;
  mensagem: string;
  autor?: string;
  hash?: string;                 // hashAtual do EloAuditoriaDto, quando houver
}
```

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `etapas` | `EtapaExecucao[]` | `[]` |
| input | `expandirFalhas` | `boolean` | `true` |
| input | `compacto` | `boolean` | `false` (o drawer usa `true`) |
| output | `etapaToggle` | `{ id: string; expandida: boolean }` | |

Regras visuais:

1. A lista é vertical e linear, ordenada por `ordem`, com uma linha conectora entre as etapas.
2. Cada estado tem ícone e rótulo textual próprios:

   | Estado | Ícone | Rótulo | Cor (token) |
   |---|---|---|---|
   | `pendente` | círculo vazio | "Pendente" | `--color-text-muted` |
   | `em_execucao` | spinner (estático com reduced-motion) | "Em execução" | `--color-info` |
   | `sucesso` | check | "Concluída" | `--color-success` |
   | `falha` | X | "Falhou" | `--color-danger` |

3. Cada etapa mostra nome, responsável e duração (`fim - inicio`, quando houver as duas datas).
4. Os logs ficam num painel recolhível em fonte monoespaçada. Etapas com `falha` abrem expandidas quando `expandirFalhas` está ligado.
5. **Estado vazio:** quando `etapas` está vazio, a timeline mostra "Este fluxo não possui etapas." e nenhuma linha conectora.

Adaptadores (funções puras, com teste):

- `etapasDeFluxo(f: WorkflowDestination): EtapaExecucao[]`, com o mapeamento `CONCLUIDA→sucesso`, `EM_ANALISE→em_execucao`, `PENDENTE→pendente`, `REJEITADA→falha` e `AJUSTE→falha`;
- `logsDeTrilha(elos: EloAuditoriaDto[]): LogEtapa[]`.

`data-testid`:

- `timeline`, `timeline-empty`;
- `timeline-step`, com `data-estado="<EstadoEtapa>"`;
- `timeline-step-logs`.

### 4.7 AlertaRisco: `app-alerta-risco`

```ts
export interface RiscoEtapa {
  tipo: 'FRACIONAMENTO' | 'DUPLICIDADE' | 'ACIMA_DO_LIMITE' | 'OUTRO';
  severidade: 'warning' | 'danger';
  mensagem: string;              // texto legível, sem códigos internos
  detalhe?: string;              // ex.: soma da janela de 30 dias formatada
}
```

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `risco` | `RiscoEtapa \| null \| undefined` | `null` |
| input | `etapaNome` | `string \| undefined` | |

Regras:

- É composto sobre `app-alert`.
- Usa `role="alert"` e contraste AA (texto sobre fundo ≥ 4.5:1).
- **Não renderiza nada no DOM** quando `risco` é nulo.
- Adaptador puro `riscoDeSolicitacao(r: RequestItem): RiscoEtapa | null`, derivado de `alertaRisco`, `splitSuspected`, `suspiciousDuplicate` e `somaJanela30Dias`, sem chamada nova à API.
- Na timeline, o alerta aparece dentro da etapa atual (`etapaAtualNumero`).

`data-testid`: `alerta-risco`.

## 5. Telas

### 5.1 Login e Recuperar senha

- Recuperar senha passa a usar o mesmo esqueleto de containers do Login, com as mesmas classes de layout, e passa a ser `.scss`.
- Os botões ficam empilhados com o espaçamento `--space-3`.
- Os testes usam os `data-testid` `auth-shell`, `auth-card`, `auth-title`, `auth-form` e `auth-actions`, presentes nas duas telas.

### 5.2 Solicitações

- A tela usa `app-table` na listagem. O clique na linha abre `app-right-drawer`.
- **A ordem dos 7 itens do drawer é obrigatória e testada** (critério 3):

| # | Item | Fonte (`RequestItem`) | `data-testid` |
|---|---|---|---|
| 1 | Título da solicitação | `titulo` (código `codigo` como apoio) | `detalhe-titulo` |
| 2 | Solicitante | `solicitante.nome`, `solicitante.cargo` | `detalhe-solicitante` |
| 3 | Valor | `valor` (BRL) | `detalhe-valor` |
| 4 | Categoria | `categoriaLabel` | `detalhe-categoria` |
| 5 | Fluxo submetido | `fluxoDestinado.nome` e etapa atual | `detalhe-fluxo` |
| 6 | Histórico | `app-timeline-execucao` (compacto) a partir de `fluxoDestinado.etapas` | `detalhe-historico` |
| 7 | Link para a trilha de auditoria | `routerLink` para `/auditoria` com `queryParams: { solicitacao: id }` | `detalhe-link-auditoria` |

- Os 7 itens são irmãos diretos de um contêiner com `data-testid="detalhe-solicitacao"`, e a ordem no DOM é a da tabela acima.
- `AlertaRisco`, quando existir, aparece dentro do Histórico, na etapa afetada, e não cria um item novo na lista.
- A rota de auditoria precisa ler `?solicitacao=` e abrir a trilha daquele pedido. Mudar só o frontend basta, porque `GET /api/solicitacoes/:id/trilha` já existe.

### 5.3 Aprovações (substitui o Kanban)

- A tela usa `app-table` com abas `Pendentes` e `Histórico` (`data-testid`: `aba-pendentes` e `aba-historico`). O drawer é o mesmo de Solicitações, com o slot `[drawer-footer]` para as ações.
- **Pendentes:** solicitações que aguardam decisão do usuário logado.
- **Histórico:** solicitações em que o usuário já decidiu. É só leitura, e o rodapé de ações não é renderizado.
- **Ações** no rodapé: Aprovar, Rejeitar e Pedir revisão (`acao-aprovar`, `acao-rejeitar`, `acao-ajuste`).
  - As ações só aparecem se o item estiver em Pendentes e o usuário puder decidir na etapa atual. A regra usa a mesma informação que a tela atual já usa, sem endpoint novo.
  - Quem não tem alçada não vê o rodapé (critério 6). O backend continua barrando com 403/422 via `RolesGuard` e as checagens de alçada e SoD.
- **Justificativa** (campo `decisao-justificativa`, mensagem `decisao-erro`). Contrato atual dos DTOs:
  - Rejeitar: `DecisaoRejeicaoDto.motivo`, obrigatório, `trim()` e no mínimo 10 caracteres. **O backend já valida** (`decisoes.service.ts`, `validateDecisionReason`), com 400.
  - Pedir revisão: `DecisaoAjusteDto.motivo`, com a mesma regra e a mesma validação.
  - Aprovar: `DecisaoAprovacaoDto.observacao`, **opcional** no contrato atual. Ver a pendência P-04.
  - Na interface, o botão de confirmar fica desabilitado e `decisao-erro` mostra a mensagem enquanto `motivo.trim().length < 10`.
- **Depois de decidir:** o item sai de Pendentes sem recarregar a página e aparece em Histórico com o status novo.

### 5.4 Fluxos e Trilhas

- A listagem de fluxos em `my-limits` passa a usar `app-table`, com as colunas Nome, Categoria, Faixas, Etapas, Status e Atualizado em.
- A auditoria em `/auditoria` usa `app-timeline-execucao`, com `logsDeTrilha` preenchendo os logs.
- O Editor de Fluxos fica de fora desta entrega (D-04).

### 5.5 Regras (`features/limits/pages/rules-catalog/`)

- A mudança é só visual: tokens, `app-card` e `app-status-badge` aplicados por SCSS ou por classes no template.
- O `.ts` não muda, exceto para adicionar `imports` de componentes visuais.

### 5.6 Dashboard e Orçamentos

- Bloqueados até a aprovação das listas concretas (P-02 e P-05).

### 5.7 Landing

- Ver a pendência P-06, sobre a existência e a rota da landing, e a P-03, sobre a URL da Documentação.
- Seções mínimas, depois da definição:
  - hero;
  - "Como funciona", em 3 passos;
  - benefícios;
  - segurança e auditoria;
  - CTA;
  - footer com `data-testid="footer-link-documentacao"`.
- As animações usam os tokens de movimento e são desligadas com `prefers-reduced-motion`.

## 6. Decisões de arquitetura

| # | Contexto | Opções consideradas | Escolha | Consequência |
|---|---|---|---|---|
| A1 | Várias telas com estilos divergentes | Refatorar tela a tela; tokens e shared primeiro | Tokens e shared primeiro, cada um com spec | As telas dependem da estabilidade dos componentes shared. Uma mudança de contrato depois disso fica cara |
| A2 | O Kanban perde utilidade depois da decisão | Kanban com colunas só leitura; fila de cartões; tabela com abas | Tabela com abas Pendentes e Histórico, reaproveitando o drawer | Um único padrão de tabela e drawer no sistema |
| A3 | A trilha aparece em dois lugares | Um componente para cada lugar; um componente único com adaptadores | `TimelineExecucao` única, com os adaptadores `etapasDeFluxo` e `logsDeTrilha` | O formato `EtapaExecucao` passa a ser um contrato interno. Mudar esse formato afeta as duas telas |
| A4 | Riscos ficam numa tela isolada | Manter a tela; alerta contextual | `AlertaRisco` na etapa afetada, derivado de campos já existentes no `RequestItem` | Nenhuma mudança de API. A tela `/riscos` continua existindo (D-07) |
| A5 | A validação de justificativa no backend | Criar uma validação nova; reaproveitar a existente | Reaproveitar `validateDecisionReason`, que já faz trim e exige 10 caracteres. Só acrescentar teste se faltar cobertura | A "única mudança de backend" pode ser zero. Ver P-04 |
| A6 | Testes e2e frágeis a CSS | Seletores por classe; `data-testid` | `data-testid` estáveis, definidos nesta especificação | O implementador precisa colocar exatamente esses ids |

## 7. Critérios de aceite

Cada critério indica como deve ser verificado. Enquanto não houver autorização para Jest e e2e (P-01), o status de todos é **NÃO VERIFICADO**.

1. **Recuperar senha = Login.** As duas telas têm `auth-shell > auth-card > (auth-title, auth-form, auth-actions)`, com as mesmas classes de layout. Em `auth-actions`, o gap entre botões vem de `--space-3`. *Verificação:* e2e compara a árvore de `data-testid` e as classes do contêiner nas duas rotas, em viewports de 1280px e 375px.
2. **Landing.** `footer-link-documentacao` existe, tem `href` igual à URL aprovada em P-03 e responde com status menor que 400. Com `prefers-reduced-motion: reduce`, nenhum elemento animado tem `animation-duration` ou `transition-duration` maior que 0. *Verificação:* e2e com `page.emulateMedia({ reducedMotion: 'reduce' })`.
3. **Drawer de Solicitações.** Os filhos de `detalhe-solicitacao` aparecem exatamente na ordem `detalhe-titulo`, `detalhe-solicitante`, `detalhe-valor`, `detalhe-categoria`, `detalhe-fluxo`, `detalhe-historico`, `detalhe-link-auditoria`. O link leva a `/auditoria?solicitacao=<id>`. *Verificação:* spec de componente e e2e.
4. **Aprovações: Pendentes → Histórico.** Depois de uma decisão bem-sucedida, a linha sai de `aba-pendentes` sem reload e aparece em `aba-historico`. No Histórico, `acao-aprovar`, `acao-rejeitar` e `acao-ajuste` não existem no DOM. *Verificação:* e2e e spec.
5. **Justificativa.**
   - Na interface, com `motivo` vazio, só com espaços ou com menos de 10 caracteres depois do trim, o botão de confirmar fica desabilitado e `decisao-erro` fica visível.
   - No backend, `POST /api/solicitacoes/:id/rejeitar` e `POST /api/solicitacoes/:id/ajuste` com `motivo: "   "` retornam 400.
   - Para aprovar, aplica-se a regra decidida em P-04.
   - *Verificação:* spec do componente e teste do `decisoes.service.spec.ts`.
6. **Alçada.** Para quem não pode decidir na etapa atual, `drawer-footer` não renderiza as ações. A chamada direta ao endpoint sem alçada retorna 403/422. *Verificação:* spec do componente e teste de backend.
7. **Fluxos usa a Table.** A listagem em `/alcadas/minhas-alcadas` renderiza `app-table`, com `data-testid="table"`, que é o mesmo componente de `/solicitacoes`. *Verificação:* spec e e2e.
8. **TimelineExecucao.** Para cada `EstadoEtapa` (`pendente`, `em_execucao`, `sucesso`, `falha`), a etapa tem `data-estado` correspondente, ícone e rótulo textual. Com `etapas = []`, aparece `timeline-empty` com o texto "Este fluxo não possui etapas." e nenhum `timeline-step`. *Verificação:* spec.
9. **AlertaRisco.**
   - Com risco, `alerta-risco` aparece dentro do `timeline-step` da etapa atual, com `role="alert"` e contraste ≥ 4.5:1.
   - Sem risco, o elemento não existe no DOM.
   - *Verificação:* spec e e2e com checagem de contraste (axe, se já houver no projeto; senão, cálculo sobre os tokens).
10. **Regras só com estilo.** `git diff main -- apps/web/src/app/features/limits/pages/rules-catalog/` só altera `.scss` e `.html`, e no `.html` só classes, contêineres ou tags de componentes visuais. Nenhuma linha de lógica muda no `.ts` além de `imports`. *Verificação:* revisão do diff pelo revisor.
11. **Shared testados.** Cada componente da seção 4 tem `*.spec.ts`, e a suíte `npx nx test web` fica verde. *Verificação:* execução do Jest, que depende de P-01.
12. **Worktrees fora.** Nenhum teste coletado e nenhum arquivo revisado fica sob `.claude/worktrees/`. *Verificação:* conferir que `testPathIgnorePatterns` ou `exclude` cobrem esse caminho, e o relatório da suíte.

## 8. Ordem de entrega e definição de pronto

| Ordem | Entrega | Situação |
|---|---|---|
| 1 | Tokens e componentes shared (seção 4) | Sem bloqueio |
| 2 | Login e Recuperar senha | Sem bloqueio |
| 3 | Solicitações e Aprovações | Sem bloqueio |
| 4 | Fluxos e Trilhas (listagem e auditoria) | Sem bloqueio |
| 5 | Dashboard e Orçamentos | Bloqueada por P-02 e P-05 |
| 6 | Landing | Bloqueada por P-03 e P-06 |
| 7 | Editor de Fluxos | Bloqueado por D-04, em entrega separada |

**Definição de pronto por tela:**

- critérios correspondentes verdes no Jest ou no e2e;
- nenhum endpoint ou DTO alterado;
- critério 10 respeitado;
- layout conferido em 1280px e 375px.
