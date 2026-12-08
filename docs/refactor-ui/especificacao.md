# Especificação técnica: refatoração de UI/UX do Alçadas

- **Status:** rascunho para execução (dez/2026). Atualizado em 2026-12-07 com os CA-13 a CA-17 (seção 7.1) e o contrato do painel lateral de Aprovações (seção 5.3.1). Atualizado em 2026-12-08 com a **Parte II** (seções 9 a 14): refatoração visual Alfa/Beta, contratos congelados e os `CA-10.x` a `CA-19.x`.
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
| Orçamentos (estilo IDE) | **a confirmar.** Proposta: visão "Fluxo & Auditoria" de `features/limits/limits.component.html:463-593` | Pendência P-05, com a lista de elementos em `decisoes.md` |
| Landing page | `features/landing/` | Rota pública `/` (`app.routes.ts:5-13`), sem `authGuard` (`#170`). P-06 resolvida. Correção de 2026-12-07: a versão anterior dizia que a landing não existia |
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
- **A ordem dos itens do drawer é obrigatória e testada** (CA-3):

| # | Item | Fonte (`RequestItem`) | `data-testid` |
|---|---|---|---|
| 1 | Título da solicitação | `titulo` (código `codigo` como apoio) | `detalhe-titulo` |
| 2 | Solicitante | `solicitante.nome`, `solicitante.cargo` | `detalhe-solicitante` |
| 3 | Valor | `valor` (BRL) | `detalhe-valor` |
| 4 | Categoria | `categoriaLabel` | `detalhe-categoria` |
| 5 | Fluxo submetido | `fluxoDestinado.nome` e etapa atual | `detalhe-fluxo` |
| 6 | Histórico | `app-timeline-execucao` (compacto) a partir de `fluxoDestinado.etapas` | `detalhe-historico` |
| 7 | Link para a trilha de auditoria | `routerLink` para `/auditoria` com `queryParams: { solicitacaoId: id }`, quando o usuário tem acesso à rota | `detalhe-link-auditoria` |

- Os itens ficam dentro do contêiner `data-testid="detalhe-solicitacao"`, na ordem da tabela. Quem tem acesso a `/auditoria` vê sete itens. Quem não tem essa permissão vê os seis primeiros.
- `AlertaRisco`, quando existir, aparece dentro do Histórico, na etapa afetada, e não cria um item novo na lista.
- O link usa `?solicitacaoId=` para abrir a trilha do pedido selecionado.

- O fonte `requests.component.scss` mede 55.416 bytes. A folha concentra os estilos do painel, dos formulários e do Kanban opcional, cuja remoção depende de decisão de produto. O tamanho de `anyComponentStyle` fica pendente de medição no build.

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

#### 5.3.1 Contrato do painel lateral de Aprovações (reunião conjunta de 2026-12-07, CA-13)

O painel lateral de Aprovações usa **a mesma estrutura e os mesmos `data-testid`** do painel de Solicitações (seção 5.2). Não há ids novos nem variações.

1. **Contêiner:** `data-testid="detalhe-solicitacao"`.
2. **Itens na ordem do DOM:** `detalhe-titulo`, `detalhe-solicitante`, `detalhe-valor`, `detalhe-categoria`, `detalhe-fluxo`, `detalhe-historico`, `detalhe-link-auditoria` quando houver acesso à rota.
   - As fontes de dados são as mesmas da tabela da seção 5.2.
   - O link leva a `/auditoria?solicitacaoId=<id>`.
3. **Ações:**
   - `acao-aprovar`, `acao-rejeitar` e `acao-ajuste` vêm depois do último item visível do painel, o link de auditoria ou o Histórico.
   - Elas só são renderizadas quando as três condições valem ao mesmo tempo:
     - a aba ativa é Pendentes;
     - o item está pendente;
     - o usuário pode decidir na etapa atual.
   - No Histórico, e para quem não tem alçada (por exemplo, o `SOLICITANTE`), não existe nenhum elemento `[data-testid^="acao-"]` no DOM. Não basta esconder com CSS.
4. **Na API, nada muda.** As decisões continuam passando pelos endpoints atuais, e o `status` só muda pela `MaquinaEstadosService` (ADR-005).
5. **Andamento:** o texto "Aprovação X de Y" dentro de `detalhe-fluxo` ou `detalhe-historico` vem de `montarProgresso()`, e não de `etapaAtualNumero`/`totalEtapas` (`#198`).

### 5.4 Fluxos e Trilhas

- A listagem de fluxos em `my-limits` passa a usar `app-table`, com as colunas Nome, Categoria, Faixas, Etapas, Status e Atualizado em.
- A auditoria em `/auditoria` usa `app-timeline-execucao`, com `logsDeTrilha` preenchendo os logs.
- O Editor de Fluxos fica de fora desta entrega (D-04).

### 5.5 Regras (`features/limits/pages/rules-catalog/`)

- A mudança é só visual: tokens, `app-card` e `app-status-badge` aplicados por SCSS ou por classes no template.
- O `.ts` não muda, exceto para adicionar `imports` de componentes visuais.

### 5.6 Dashboard e Orçamentos

- Continuam bloqueados até o usuário aprovar as listas concretas.
- As propostas, com `arquivo:linha`, estão em `decisoes.md`:
  - **P-02:** widgets do dashboard;
  - **P-05:** identificação da tela "Orçamentos" e dos seus elementos.
- Os critérios dessas telas só são escritos depois da resposta.

### 5.7 Landing

- **Rota:** `/` é pública e carrega `features/landing/` (`#170`). A P-06 foi resolvida.
- **URL da Documentação:**
  - fica na constante exportada `URL_DOCUMENTACAO`, em `features/landing/landing.component.ts`;
  - o valor provisório é `'https://github.com/Alcadas/alcadas-docs'` até a resposta à P-03;
  - o link do footer usa essa constante, com `target="_blank"` e `rel="noopener"`, e não usa um endereço fixo no template (CA-14).
- Seções mínimas:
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
2. **Landing.** `footer-link-documentacao` existe, tem `href` igual à URL aprovada em P-03 e responde com status menor que 400. Até a resposta à P-03, o `href` é verificado pelo CA-14. Com `prefers-reduced-motion: reduce`, nenhum elemento animado tem `animation-duration` ou `transition-duration` maior que 0. *Verificação:* e2e com `page.emulateMedia({ reducedMotion: 'reduce' })`.
3. **Drawer de Solicitações.** Os itens de `detalhe-solicitacao` seguem a ordem da seção 5.2. Para quem pode acessar a auditoria, o sétimo item leva a `/auditoria?solicitacaoId=<id>`. Para os demais usuários, a sequência termina no Histórico. *Verificação:* spec de componente e e2e.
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

### 7.1 Critérios da rodada de lacunas (reunião conjunta de 2026-12-07)

**Regras desta rodada:**
- Cada critério cita o teste que o cobre.
- O nome do `it`/`test` contém o id do critério (por exemplo, `CA-13: ...`).
- Sem execução autorizada (P-01) ou CI verde, o status é **NÃO VERIFICADO (estático)**.

| CA | Critério | Teste que cobre | Dono do teste |
|---|---|---|---|
| **CA-13** | O painel lateral de Aprovações segue a ordem da seção 5.3.1. O link de auditoria aparece como sétimo item para quem tem acesso à rota. Em Pendentes, com alçada, as ações vêm depois do último item visível. No Histórico e para o `SOLICITANTE`, o painel é somente leitura. | Spec `features/approvals/approvals.component.spec.ts` e e2e `apps/web-e2e/src/refactor-ui/ca04-06-aprovacoes.spec.ts` | Spec: Codex (testador)<br>E2e: Claude (QA) |
| **CA-14** | (a) `landing.component.ts` exporta `URL_DOCUMENTACAO`, com o valor provisório `'https://github.com/Alcadas/alcadas-docs'` até a resposta à P-03.<br>(b) O `href` de `[data-testid="footer-link-documentacao"]` é igual a `URL_DOCUMENTACAO`.<br>(c) O link tem `target="_blank"` e um `rel` que contém `noopener`.<br>(d) O template não tem a URL escrita à mão, e nenhum link de Documentação aponta para `#documentacao`. | Spec: `features/landing/landing.component.spec.ts`, que importa a constante<br>E2e: `ca02-landing.spec.ts`, com `DOCS_URL` padrão igual ao valor provisório e sobrescrito por variável de ambiente | Spec: Codex (testador)<br>E2e: Claude (QA) |
| **CA-15** | Os specs dos componentes shared cobrem estes casos, cada um num `it` próprio:<br>(a) `timeline-execucao`: com `etapas = []`, `timeline-empty` mostra "Este fluxo não possui etapas." e há zero `timeline-step`;<br>(b) `alert`: `role="status"` para `info` e `success`, e clicar no botão de fechar emite `dismissed` quando o alerta é `dismissible`;<br>(c) `status-badge`: um status fora do mapeamento faz `statusToBadgeVariant()` devolver `'neutral'`. | `shared/components/timeline-execucao/timeline-execucao.component.spec.ts`, `alert/alert.component.spec.ts` e `status-badge/status-badge.component.spec.ts` | Codex (testador) |
| **CA-16** | `jest.preset.js`:<br>(a) o padrão de worktree começa com `^` e é montado a partir de `path.resolve(__dirname, '.claude', 'worktrees')`, com cada segmento escapado para regex;<br>(b) aceita `/` e `\` como separador;<br>(c) fica em `testPathIgnorePatterns` **e** em `modulePathIgnorePatterns`, concatenado aos valores do `nxPreset`;<br>(d) consequência: rodar o Jest de dentro de um worktree (`<raiz>/.claude/worktrees/x/`) não ignora os testes do próprio worktree, só os worktrees aninhados nele. | **Leitura:** o revisor confere (a), (b) e (c).<br>**Execução (depende da P-01):** num worktree, `npx nx test web` lista suítes cujo caminho contém `.claude/worktrees/<x>/apps/web/`. | Codex (implementador), conferido pelo revisor |
| **CA-17** | (a) `recuperar-senha.css` não existe mais.<br>(b) `recuperar-senha.ts` usa `styleUrl: './recuperar-senha.scss'`, porque o `.scss` já existe na pasta.<br>(c) Uma busca por `recuperar-senha.css` em `apps/` e em `docs/` não encontra nenhuma referência no código.<br>(d) O build do `web` continua passando.<br>**Atenção:** hoje o `.css` **ainda está referenciado** em `recuperar-senha.ts:11`. Só apagar o arquivo quebra o build. Por isso o `recuperar-senha.ts` precisa entrar na lista de arquivos do implementador. | Leitura e busca, mais `npx nx build web` (depende da P-01 ou do CI) | Codex (implementador) |

## 8. Ordem de entrega e definição de pronto

| Ordem | Entrega | Situação |
|---|---|---|
| 1 | Tokens e componentes shared (seção 4) | Sem bloqueio |
| 2 | Login e Recuperar senha | Sem bloqueio |
| 3 | Solicitações e Aprovações | Sem bloqueio |
| 4 | Fluxos e Trilhas (listagem e auditoria) | Sem bloqueio |
| 5 | Dashboard e Orçamentos | Bloqueada pela resposta à P-02 e à P-05. As propostas estão prontas em `decisoes.md` |
| 6 | Landing | P-06 resolvida (`#170`). O link usa a URL provisória (CA-14) até a resposta à P-03 |
| 7 | Editor de Fluxos | Bloqueado pela D-04 e pela resposta à P-07, em entrega separada. A tabela de ações por etapa está pronta em `decisoes.md` |
| — | Lacunas da `refactor/regras` (CA-13 a CA-17) | Em andamento. A forma de virar PR depende da P-08 |

**Definição de pronto por tela:**

- critérios correspondentes verdes no Jest ou no e2e;
- nenhum endpoint ou DTO alterado;
- critério 10 respeitado;
- layout conferido em 1280px e 375px.

---

# Parte II: refatoração visual Alfa/Beta (reunião conjunta de 2026-12-08)

## 9. Objetivo, escopo e numeração

**Objetivo.** Padronizar a camada visual do `apps/web` sem mudar regra de negócio:

- tokens da marca (`--color-primary: #644ef3`);
- rótulos legíveis;
- moeda pelo pipe;
- barra de filtros e badge de status únicos;
- Stepper da trilha;
- SCSS mais leve;
- layout de 360 px;
- "Tentar novamente" (RNF08).

**Fora do escopo:**

- API, DTOs e `MaquinaEstadosService` (ADR-005);
- a conta da faixa por valor (`#194`);
- as regras de autoria (`#154`, `#184`);
- `.claude/worktrees/`.

**Numeração.**

- Os critérios desta parte **sempre têm ponto** (`CA-13.2`). Os da seção 7 (`CA-10` a `CA-17`) nunca têm, e continuam valendo para o ciclo anterior.
- O nome do `it`/`test` começa com o id completo, por exemplo `test('CA-13.2: limpar filtros restaura a lista', …)`.
- Os e2e ficam em `apps/web-e2e/src/refactor-ui/ca1N-<assunto>.spec.ts`, um arquivo por grupo `CA-1N`, e são da QA Claude.

### 9.1 Fatos conferidos no repositório em 2026-12-08 (branch `refactor/regras`)

| Fato | Valor medido | Consequência |
|---|---|---|
| `requests.component.scss` | 55.416 B | Meta < 45 kB (46.080 B) |
| `limits.component.scss` | 42.349 B | Meta < 36 kB (36.864 B) |
| `rules-catalog.component.scss` | 4.876 B | O CLAUDE.md (≈ 58 kB) está desatualizado |
| `approvals.component.scss` / `dashboard.component.scss` / `_settings-form.scss` | 29.346 / 19.756 / 11.664 B | Linha de base: não podem crescer |
| Hex índigo do Tailwind em `apps/web/src/app` | 78 ocorrências em 28 arquivos (inclui `landing`, `shared/` e `audit.component.ts`) | Meta: 0 (CA-10.1) |
| `style="`, `[style.`, `[ngStyle]` ou `styles: [` fora de spec | 110 ocorrências em 31 arquivos (o pedido fala em 99) | Meta por PR: a contagem nos arquivos tocados vai a 0 (CA-10.4) |
| "SHA-256" em `.html` | 20 ocorrências em 11 arquivos, incluindo `digital-signature-modal` e `audit-trail-graph` | CA-11.1 |
| Modo inicial do Editor de Fluxo | `lerModoDoEditor()` já devolve `'advanced'` para quem nunca escolheu (commit `ebdb53c`, "inicia em Fluxograma") | **A D4 partiu de uma premissa errada.** Ver a seção 13, DV-1 |
| "Unidade" no Editor | Já removida (`#196`, `UNIDADE_GLOBAL` em `modo-do-editor.ts`) | Só é conferida (CA-17.2) |
| `/recuperar-senha`, `/verificarCodigo`, `/novaSenha` | Existem (`app.routes.ts:36-58`) | Correção visual, não tela nova |
| `formatarReais()` | Existe em `libs/shared/models/src/lib/modelos-regras.ts:163`, **mas não é exportado** | A Alfa exporta no PR 1 (seção 10.1), porque a Beta não edita `libs/shared` |
| `<app-filter-bar>` e `status.ts` | Já criados pela Alfa no workspace, ainda sem commit | O contrato abaixo congela e completa o que já existe |

## 10. Contratos congelados (PR 1 da Alfa)

Depois do merge do PR 1, mudar qualquer assinatura desta seção exige nova rodada com as duas equipes. Acrescentar código ao mapa de status **não** exige.

### 10.1 `libs/shared/models/src/lib/status.ts` (exportado em `index.ts`)

```ts
export type VarianteStatus = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'info';
export const ROTULO_STATUS_DESCONHECIDO = 'Outro';

export function rotuloDoStatus(status: string | null | undefined): string;
export function varianteDoStatus(status: string | null | undefined): VarianteStatus;
```

**Regras:**

1. Uma tabela única guarda código, rótulo e variante. Nenhuma tela repete esse mapa nem escreve "Férias" ou "Suspenso" à mão para traduzir um código.
2. A busca usa o código depois de `trim().toUpperCase()`.
3. `null`, `undefined`, `''` e códigos fora da tabela devolvem `'Outro'` e `'neutral'`. O código cru nunca é devolvido.
4. As funções são puras, sem Angular, para servirem também à API no futuro.
5. Acrescentar `export { formatarReais }` (hoje privado em `modelos-regras.ts`), sem mudar a implementação, porque o Beta-1 usa a função em `limits.component.ts`.

**Tabela mínima obrigatória.** Ela cobre os códigos que as telas das duas equipes vão passar ao badge:

| Código | Rótulo | Variante | Origem |
|---|---|---|---|
| `PENDENTE` | Pendente | `warning` | `StatusSolicitacao`, `ApprovalStepStatus` |
| `EM_AJUSTE` | Em ajuste | `info` | `StatusSolicitacao` |
| `APROVADA` | Aprovada | `success` | `StatusSolicitacao` |
| `REJEITADA` | Rejeitada | `danger` | `StatusSolicitacao`, `ApprovalStepStatus` |
| `ATIVO` | Ativo | `success` | `EmployeeStatusType`, `SaasTenantStatus` |
| `FERIAS` | Férias | `info` | `EmployeeStatusType` |
| `INATIVO` | Inativo | `neutral` | `EmployeeStatusType` |
| `SUSPENSO` | Suspenso | `danger` | `SaasTenantStatus` |
| `TRIAL` | Em teste | `info` | `SaasTenantStatus` |
| `ACTIVE` | Ativa | `success` | `LimitRuleStatus` (regras e fluxos) |
| `DRAFT` | Rascunho | `neutral` | `LimitRuleStatus` |
| `COMPLETED` | Concluída | `success` | `LimitRuleStatus` |
| `INACTIVE` | Inativa | `neutral` | `LimitRuleStatus` |

O que o `status.ts` atual ainda não tem: os quatro códigos de `LimitRuleStatus`, o `TRIAL`, o `trim().toUpperCase()` e a aceitação de `null`/`undefined`.

**Os estados das etapas da trilha** (`CONCLUIDA`, `EM_ANALISE`, `AJUSTE`) **não** entram nesta tabela. Eles já têm rótulo em `montarProgresso()` (`#198`), e o Stepper usa esse rótulo (seção 10.4).

### 10.2 `<app-status-badge>` (`shared/components/status-badge/`)

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `status` | `string \| null \| undefined` | `undefined` |
| input | `label` | `string \| undefined` | `undefined` |
| input | `variant` | `VarianteStatus` | `'neutral'` |
| input | `icon` | `string \| undefined` | `undefined` |

**Regras:**

1. **Precedência.**
   - Se `status` tem um valor diferente de `null`/`undefined`, o rótulo vem de `rotuloDoStatus(status)` e a variante de `varianteDoStatus(status)`. Nesse caso, `label` e `variant` são ignorados.
   - Sem `status`, valem `label` e `variant`, como hoje.
   - Sem `status` e sem `label`, o badge mostra `'Outro'` e fica `neutral`.
2. **Compatibilidade.** Os usos atuais (`my-limits.component.html:142` e `right-drawer.component.html:38`) continuam iguais, sem mudança.
3. **`statusToBadgeVariant(status)`** continua exportado e delega a `varianteDoStatus`. `DrawerBadgeVariant` passa a ser um alias de `VarianteStatus`.
4. **Estilos** ficam em `status-badge.component.scss`, sem `styles: [...]`. A fonte é a maior entre `var(--font-size-xs)` e `var(--text-2xs)`.
5. **DOM:** `<span data-testid="status-badge" data-variante="<variante>">`.
6. **Pílulas antigas.** O badge substitui as pílulas locais:
   - `requests.component.scss` (:245 e :451);
   - `approvals.component.scss` (:573);
   - `dashboard.component.scss` (:657);
   - `.settings-pill` em `_settings-form.scss` (:484).
   As regras CSS dessas pílulas são **apagadas** no mesmo PR que troca o template.

### 10.3 `<app-filter-bar>` (`shared/components/filter-bar/`)

| Tipo | Nome | Tipo TS | Padrão |
|---|---|---|---|
| input | `temFiltroAtivo` | `boolean` | `false` |
| input | `rotuloLimpar` | `string` | `'Limpar filtros'` |
| input | `ariaLabel` | `string` | `'Pesquisa e filtros'` |
| output | `limpar` | `void` | |
| conteúdo | `[filtro-busca]` (campo de busca, opcional), conteúdo padrão (selects, chips, datas) e `[filtro-acoes]` (botões extras da tela, opcional) | | |

**Regras:**

1. **Só layout e a ação de limpar.** O componente não conhece os filtros, não guarda estado e não chama serviço. Cada tela:
   - calcula `temFiltroAtivo` com um `computed()`;
   - no `(limpar)`, volta todos os filtros ao valor inicial;
   - recarrega a lista, se a lista depender da API.
2. **Botão "Limpar".** `data-testid="filter-bar-limpar"`, só existe no DOM quando `temFiltroAtivo()` é `true`, e emite `limpar` uma vez por clique.
3. **Contêiner.** `data-testid="filter-bar"` com `role="group"` e `aria-label` vindo da entrada `ariaLabel`. O ícone usa `aria-hidden="true"`.
4. **Altura.** Os controles projetados e o botão "Limpar" usam altura mínima de `2.5rem` (40 px). Para isso, o `filter-bar.component.scss` define uma variável local `--filter-bar-altura: 2.5rem` e a aplica a `input`, `select` e `button` projetados. Os ícones ficam centralizados verticalmente.
5. **Estilo dos controles projetados.**
   - **Decisão A7:** com encapsulamento emulado, o SCSS do componente não alcança o conteúdo projetado.
     - Opções: `::ng-deep`; regra global em `styles.scss`; `ViewEncapsulation.None` com prefixo BEM `.filter-bar`.
     - Escolha: **`ViewEncapsulation.None`**. Todos os seletores começam por `.filter-bar` (nada de seletor solto).
     - Consequência: nenhuma regra vaza para outras telas, e a tela não precisa repetir CSS de altura e largura.
   - Os controles projetados recebem `min-inline-size: 0`, `max-inline-size: 100%` e `box-sizing: border-box`.
6. **Quebra.**
   - Na linha: `flex-wrap: wrap` com `gap: var(--space-2)`.
   - Com `max-width: 480px`:
     - `[filtro-busca]`, cada controle do conteúdo padrão e o botão "Limpar" ocupam 100% da largura;
     - os `[filtro-acoes]` ficam numa linha própria.
   - Em 360×780, nada passa da borda direita (CA-13.3).
7. **Cores** só de tokens. O botão "Limpar" usa `--color-primary-dark` sobre `--color-surface`.

### 10.4 Stepper da trilha: evolução do `<app-progresso-aprovacao>`

**Decisão A8:** o pedido descreve um Stepper novo no detalhe da solicitação.

- **Opções:** criar `features/requests/.../stepper`; evoluir o `ProgressoAprovacaoComponent` compartilhado.
- **Escolha:** **evoluir o componente compartilhado**, que já é o mesmo nas telas do solicitante e do aprovador (`#198`) e já usa `@container`.
- **Consequência:** o Stepper aparece igual em `/solicitacoes` e em `/aprovacoes`, sem uma segunda fonte de estados. O dono é a Alfa (`shared/`).

**Contrato:** as entradas atuais não mudam, e a entrada continua sendo o resultado de `montarProgresso(fluxo, status)`.

**Regras:**

1. **Ordem dos passos:** "Envio do pedido" (a Submissão, sem número), depois Aprovação 1, 2 e 3 (N1, N2, N3), na ordem de `fluxo.etapas`.
2. **Conteúdo de cada passo** (`data-testid="progresso-etapa"`):
   - título;
   - papel com `rotuloDoPapel()`, nunca o código `APROVADOR_N2`;
   - selo `progresso-estado`;
   - atributo `data-estado="<EstadoDaEtapa>"` (`concluida | atual | ajuste | rejeitada | pendente`).
   A etapa atual também tem `aria-current="step"`.
3. **Selos:**

   | Estado | Rótulo | Ênfase |
   |---|---|---|
   | `concluida` | Concluído | Sucesso |
   | `atual` | Em análise (etapa atual) | **Destaque:** borda em `--color-primary` e fundo `--color-primary-subtle` |
   | `ajuste` | Aguardando ajuste | **Destaque:** cor de aviso |
   | `rejeitada` | Rejeitado | Perigo |
   | `pendente` | Pendente | Neutro |

   Os rótulos vêm de `montarProgresso()`, que é a única fonte.
4. **Layout:**
   - **horizontal** quando o contêiner tem 640 px ou mais (`@container (min-width: 640px)`), com uma linha conectora entre os passos;
   - **empilhado** abaixo disso, com o conector vertical.
   - O detalhe da solicitação em 1440 px precisa dar ao componente pelo menos 640 px de largura. Se o drawer for mais estreito, a Alfa alarga o painel de detalhe (`right-drawer`, `max-width: 90vw`) ou move o Stepper para a largura total do painel.
5. **Andamento:** o texto "Aprovação X de Y" é `progresso.resumo`, vindo de `montarProgresso()`. Nunca use `etapaAtualNumero`/`totalEtapas` (`#198`).

### 10.5 "Tentar novamente" (RNF08)

Não há componente novo. Cada tela da Beta (delegações, limites, catálogo de regras e as subpáginas de configurações) segue estas regras:

- tem um estado de erro com `data-testid="estado-erro"`;
- tem um botão `data-testid="tentar-novamente"` com o texto "Tentar novamente";
- o `(click)` do botão chama **o mesmo método** que fez a carga inicial (por exemplo, `carregar()`). É proibido usar `location.reload()`, `window.location` ou navegação para a própria rota.

Se a tela usar `<app-alert>`, o botão vai dentro do corpo do alerta.

## 11. Divisão por equipe e PRs

| PR | Equipe | Conteúdo | Depende de |
|---|---|---|---|
| A1 | Alfa (`codex/implementador`) | Seção 10 (status, badge, filter-bar, exportar `formatarReais`) + specs unitários | — |
| A2 | Alfa | Alfa-1: moeda no dashboard/gráfico, "trilha de auditoria protegida", `/recuperar-senha`, `/verificarCodigo`, `/novaSenha` | — |
| A3 | Alfa | Alfa-2: filter-bar e badge em requests/approvals/dashboard, Stepper (10.4), tokens, redução de `requests.component.scss` | A1 |
| B1 | Beta (`codex/testador`) | Beta-1: rótulos, status (provisório, ver nota), moeda, "até", SHA-256, cabeçalho único de settings | — (o "até" depende do A1) |
| B2 | Beta | Partes independentes do Beta-2: catálogo, cabeçalho do editor, `.scss` de delegations/risks, "Tentar novamente", redução de `limits.component.scss` | — |
| B3 | Beta | filter-bar e badge em limits/audit/delegations/risks/settings, troca de `.settings-pill` e dos avisos de `rules-catalog` por `<app-alert>` | A1 |

**Nota B1.** Até o merge do A1, os status acentuados de `organization` e `clients` podem sair de uma função local provisória. No B3, essa função é **apagada** e trocada por `<app-status-badge [status]>`, e o CA-12.5 confere isso.

**Fronteira.** Um PR da Beta não toca `shared/` nem `libs/shared`, e um PR da Alfa não toca as pastas da Beta. Quem precisar de mudança do outro lado pede ao dono pelo barramento.

## 12. Critérios de aceite

**Legenda:**

- **U:** spec Jest (`npx nx test web` ou `npx nx test models`);
- **E:** Playwright (`apps/web-e2e/src/refactor-ui/`);
- **G:** busca estática que o revisor reproduz com `rg`. Todas as buscas excluem `*.spec.ts`.

Enquanto não houver saída real de Jest/Playwright (local ou CI), o status é **NÃO VERIFICADO**.

### CA-10: tokens e estilos

- **CA-10.1 (G).** `rg -i '#(4f46e5|6366f1|4338ca|3730a3|eef2ff|c7d2fe)\b' apps/web/src/app` não devolve nada. `styles.scss` continua com `--color-primary: #644ef3`.
- **CA-10.2 (G).** Nos `.scss` e nos templates alterados por um PR, nenhum `font-size` fica abaixo de 11 px. São proibidos `0.5rem` a `0.68rem`, `8px` a `10px` e `var(--text-2xs, <fallback>)` com fallback abaixo de `0.6875rem`. O piso é `var(--text-2xs)`.
- **CA-10.3 (G).** Nos arquivos alterados, nenhuma cor literal (hex, `rgb`, `hsl`) fora de `styles.scss`. As exceções são `transparent`, `currentColor` e `inherit`.
- **CA-10.4 (G).** Em cada arquivo tocado pelo PR, a contagem de `style="`, `[style.`, `[ngStyle]` e `styles: [` vai a zero. O total em `apps/web/src/app` cai de PR para PR, a partir da linha de base de 110. A única exceção são posições calculadas em tempo de execução (`[style.left.px]` de tour/tooltip), e cada uma é listada no PR com o motivo.

### CA-11: linguagem, moeda e rótulos

- **CA-11.1 (G + E).**
  - "SHA-256" só aparece em `features/landing/` e em `features/audit/` (no bloco de verificação técnica de hash).
  - No e2e, `page.getByText('SHA-256')` tem contagem 0 em `/dashboard`, `/solicitacoes`, `/solicitacoes/nova`, `/aprovacoes`, `/alcadas`, `/alcadas/minhas-alcadas`, `/alcadas/regras`, `/configuracoes/perfil`, `/configuracoes/empresa` e `/tutoriais`, e também em `/login`.
  - Onde havia "SHA-256", o texto diz "trilha de auditoria protegida".
- **CA-11.2 (G + U).**
  - Nenhum `R$` montado à mão (`'R$ ' +`, `` `R$ ${`` ou `R$ {{`) em `features/dashboard/`, `request-bar-chart.component.ts`, `features/settings/pages/organization/` e `features/tutorials/`.
  - O método `formatCurrency()` local de `organization.component.ts` não existe mais.
  - Os valores usam o pipe `currency:'BRL'` (`'1.0-0'` nos cartões do dashboard) ou o helper compartilhado.
  - Um spec confere que `1234.5` aparece como `R$ 1.234,50` (ou `R$ 1.235` no formato compacto), com o espaço que o locale `pt-BR` produz.
- **CA-11.3 (G + U).** `organization.component.html` não tem `{{ emp.role }}` nem `{{ x.role }}` cru, e mostra `rotuloDoPapel(...)`. No spec, um funcionário com `role = 'APROVADOR_N2'` não deixa o texto `APROVADOR_N2` no DOM.
- **CA-11.4 (U).** Na lista de funcionários, `FERIAS` aparece como "Férias", `ATIVO` como "Ativo" e `INATIVO` como "Inativo". Em `clients`, `SUSPENSO` aparece como "Suspenso". Nenhum código cru em caixa alta (`/\b(ATIVO|FERIAS|INATIVO|SUSPENSO|TRIAL)\b/`) fica no `textContent` dessas tabelas.
- **CA-11.5 (U).** Em `limits.component.ts`, a faixa que era `<= <valor>` aparece como `até R$ 5.000,00`, gerada por `formatarReais()` importado de `@alcadas-core/models`. O texto `<=` não aparece na tela.

### CA-12: contrato de status

- **CA-12.1 (U, `libs/shared`).** Para cada linha da tabela da seção 10.1, `rotuloDoStatus` e `varianteDoStatus` devolvem o rótulo e a variante da linha. O teste é parametrizado com `it.each` e tem uma entrada por código.
- **CA-12.2 (U).** `rotuloDoStatus('XYZ')`, `rotuloDoStatus('')`, `rotuloDoStatus(null)` e `rotuloDoStatus(undefined)` devolvem `'Outro'`, e `varianteDoStatus` devolve `'neutral'` para os mesmos valores. `rotuloDoStatus(' ferias ')` devolve `'Férias'`.
- **CA-12.3 (U, badge).**
  - `status='FERIAS'` mostra "Férias" com `data-variante="info"`.
  - `status='XYZ'` mostra "Outro" com `data-variante="neutral"`.
  - `label='Ativa'` com `variant='success'` e sem `status` mostra "Ativa" com `success`, o que mantém a compatibilidade.
  - O `.ts` do componente não tem `styles: [`.
- **CA-12.4 (U).** `statusToBadgeVariant('PENDENTE' | 'APROVADA' | 'REJEITADA' | 'EM_AJUSTE')` continua devolvendo `warning | success | danger | info`, o que mantém verde o spec existente.
- **CA-12.5 (G).**
  - As classes das pílulas antigas listadas na seção 10.2 (regra 6) não existem mais nos `.scss` nem nos `.html`.
  - Em `features/` e `shared/`, nenhum mapa local de código para rótulo de status. A busca por `'Férias'|'Suspenso'` fora de `libs/shared` não devolve nada.

### CA-13: barra de filtros

- **CA-13.1 (U, filter-bar).**
  - Com `temFiltroAtivo=false`, `filter-bar-limpar` não existe no DOM.
  - Com `true`, o botão existe, e um clique emite `limpar` exatamente uma vez.
  - O conteúdo projetado em `[filtro-busca]` e no conteúdo padrão é renderizado.
  - O contêiner tem `role="group"`.
- **CA-13.2 (E).**
  - Em `/solicitacoes`, `/aprovacoes`, `/dashboard`, `/alcadas/minhas-alcadas`, `/auditoria`, `/delegacoes`, `/riscos` e `/configuracoes/funcionarios`, o teste:
    1. anota a quantidade de linhas/itens na abertura (N₀);
    2. aplica um filtro que reduz a lista;
    3. clica em `filter-bar-limpar`.
  - A quantidade volta a ser N₀ (`expect.poll`), e o botão some.
- **CA-13.3 (E).** Em 360×780, em cada rota do CA-13.2, `[data-testid="filter-bar"]` cumpre `scrollWidth <= clientWidth` e `getBoundingClientRect().right <= 360`, medidos com `expect.poll` por causa da animação.
- **CA-13.4 (E).** Em 1440×950, todos os `input`, `select` e `button` visíveis dentro de `filter-bar` têm `offsetHeight` entre 40 e 44 px e o mesmo `getBoundingClientRect().top` (± 1 px) quando estão na mesma linha.

### CA-14: Stepper da trilha

- **CA-14.1 (U, progresso-aprovacao).**
  - Um fluxo com Submissão e N1/N2/N3 (`CONCLUIDA`, `CONCLUIDA`, `EM_ANALISE`, `PENDENTE`) gera 4 `progresso-etapa`:
    - `data-estado`: `concluida`, `concluida`, `atual`, `pendente`;
    - a terceira tem `aria-current="step"`;
    - o resumo diz "Aprovação 2 de 3".
  - Com `AJUSTE` no N1, o selo diz "Aguardando ajuste" e `data-estado="ajuste"`.
- **CA-14.2 (U).** Nenhum papel aparece como código: `APROVADOR_N1`, `APROVADOR_N2` e `APROVADOR_N3` não estão no `textContent`.
- **CA-14.3 (E).** Em 1440×950, no detalhe de uma solicitação em `/solicitacoes`, os `progresso-etapa` têm o mesmo `top` (± 2 px) e `left` crescente, ou seja, ficam na horizontal. Em 360×780 têm `top` crescente e cabem no viewport (`right <= 360`). O mesmo vale para o painel de `/aprovacoes`.
- **CA-14.4 (G).** Em `requests.component.*` e em `progresso-aprovacao.*`, o texto de andamento não é calculado a partir de `etapaAtualNumero` nem de `totalEtapas`.

### CA-15: orçamento de SCSS

- **CA-15.1 (G + build).** `requests.component.scss` < 46.080 B (45 kB) e `limits.component.scss` < 36.864 B (36 kB), medidos com `wc -c` no fim do PR A3 e do PR B2. Se a meta não for atingida, o PR explica o motivo, e o critério fica **PARCIAL**, não reprovado.
- **CA-15.2 (G).** Nenhum `.scss` tocado por um PR fica maior do que na linha de base da seção 9.1, ou do que no `develop` para os arquivos que não estão nela. O PR traz a tabela `arquivo | antes (B) | depois (B)`.
- **CA-15.3 (build).** `npx nx build web` passa sem erro de `anyComponentStyle`, que reprova a partir de 64 kB. Avisos acima de 36 kB são listados no PR.

### CA-16: "Tentar novamente" (RNF08)

- **CA-16.1 (U).** Em `delegations`, `limits` (editor e minhas alçadas), `rules-catalog` e nas subpáginas de `settings` que carregam dados (`perfil`, `empresa`, `departamentos`, `funcionarios`, `clientes`), o teste:
  1. faz o serviço falhar uma vez;
  2. confere que `estado-erro` e `tentar-novamente` aparecem;
  3. faz o serviço responder com sucesso e clica em `tentar-novamente`.
  O método de carga é chamado 2 vezes no total, `estado-erro` some e os dados aparecem.
- **CA-16.2 (G).** Nesses componentes, nenhum `location.reload`, `window.location.href =` ou `router.navigate` para a própria rota dentro do handler de nova tentativa.
- **CA-16.3 (U).** As mesmas telas cobrem os outros três estados do RNF08: carregando, vazio e sucesso.

### CA-17: Editor de Fluxo

- **CA-17.1 (U).** Com `localStorage` limpo, `lerModoDoEditor()` devolve `'advanced'` e o editor abre no "Fluxograma". Com `'simple'` gravado, abre no "Simples". Esse é o comportamento já commitado (`ebdb53c`), e a DV-1 explica a divergência com a D4. O spec limpa o `localStorage` no `beforeEach` e no `afterEach`.
- **CA-17.2 (U + E).** O texto "Unidade" não aparece como rótulo de campo nem de filtro em `/alcadas/editor/:id` e `/alcadas/novo`. A barra mostra Departamento, Categoria, Status e Teto calculado.
- **CA-17.3 (E).**
  - Em 1440×950 e 360×780, o retângulo do título do fluxo e dos badges do cabeçalho (código `#ALC-…` e versão) não se cruza com o retângulo de nenhum rótulo da barra inferior. O teste usa interseção de `getBoundingClientRect()` igual a 0.
  - O cabeçalho não tem `scrollWidth > clientWidth`.

### CA-18: catálogo de modelos de regra (`/alcadas/regras`)

- **CA-18.1 (U + E).** Não existem a aba ou o contador "Regras Cadastradas", o botão ou a opção "Do Zero"/"Criar Nova Regra", nem o texto "Em desenvolvimento".
- **CA-18.2 (U).** Cada modelo pronto é um card selecionável:
  - é um `button` ou tem `role="radio"`;
  - tem `aria-pressed` ou `aria-checked`;
  - fica selecionado com clique e com Enter;
  - só um fica selecionado por vez.
- **CA-18.3 (U).** Com um modelo de tipo SLA/Tempo, o formulário mostra campos de horas/prazo e **nenhum** campo com prefixo ou máscara `R$`. Com um modelo monetário, mostra o campo em R$. O tipo vem do dado do modelo (`template-gallery.ts` ou `modelos-regras.ts`), não do título.
- **CA-18.4 (G + U).** Os avisos de `rules-catalog.component.html` (:160 e :170) passam a ser `<app-alert>` com a `severity` adequada. Não sobra `style=` nesse template.

### CA-19: telas e rotas

- **CA-19.1 (E).** Em `/recuperar-senha`, `/verificarCodigo` e `/novaSenha`, comparados com `/login`, em 1440×950 e 360×780:
  - o cartão tem a mesma largura que o do login (± 2 px) e fica centralizado (`|left - (vw - right)| <= 2`);
  - inputs e botões ocupam a largura útil do cartão;
  - a mensagem de retorno (sucesso ou erro) fica dentro do cartão;
  - não há rolagem horizontal.
  Os specs `ca01-recuperar-senha.spec.ts` existentes continuam verdes.
- **CA-19.2 (G + E).**
  - As páginas `clients`, `organization`, `security` e `integrations` de `settings` usam uma única classe de cabeçalho, `.settings-page-header`, definida em `settings/shared/_settings-form.scss` com gradiente de tokens da marca (`--color-primary`, `--color-primary-dark`).
  - Não sobra `linear-gradient` em `style=` nem nos `.scss` dessas quatro páginas.
  - O `getComputedStyle(...).backgroundImage` do cabeçalho é igual nas quatro rotas.
- **CA-19.3 (E).** Em `delegations` e `risks`, o `.ts` não tem `styles: [`, e existe `delegations.component.scss` / `risks.component.scss` com pelo menos um `@media`. Em 360×780, `document.documentElement.scrollWidth <= 360` nessas rotas.
- **CA-19.4 (E, varredura).** Para cada rota da seção 14, em 1440×950 e 360×780:
  - a página carrega sem erro no console;
  - `document.documentElement.scrollWidth <= innerWidth`;
  - nenhum elemento visível tem `font-size` computado abaixo de 11 px;
  - um screenshot é salvo em `apps/web-e2e/test-output/refactor-ui/<rota>-<largura>.png` (diretório ignorado pelo git).
  O relatório da QA lista o caminho de cada screenshot.

## 13. Divergências e decisões abertas

| # | Divergência | Situação | Ação |
|---|---|---|---|
| DV-1 | A D4 manteve o "Simples" por padrão (`#196`), mas o código commitado (`ebdb53c`) **já abre em "Avançado"/"Fluxograma"**, como o pedido quer. O CLAUDE.md ("quem nunca escolheu abre no Simples") está desatualizado. | A especificação congela o comportamento **atual** (CA-17.1). Ninguém reverte o `ebdb53c` nesta refatoração. | O dono do produto só confirma. Se ele preferir "Simples", isso vira uma issue à parte, que muda o CA-17.1 e o `modo-do-editor.ts`. |
| DV-2 | A contagem de estilos inline do pedido (99) não bate com a medida (110). | A linha de base é 110 (seção 9.1). | Nenhuma. |
| DV-3 | O CLAUDE.md diz `rules-catalog.component.scss` ≈ 58 kB e `requests.component.scss` ≈ 62 kB. A medida é 4,8 kB e 54,1 kB. | Vale a medida. | O arquiteto corrige o CLAUDE.md no fim do ciclo (seção 15). |
| DV-4 | `formatarReais()` é privado em `libs/shared`, e a Beta não edita `libs/shared`. | A Alfa exporta a função no PR A1 (seção 10.1, regra 5). | O CA-11.5 só é verificável depois do A1. |

## 14. Checklist de rotas (1440×950 e 360×780)

As rotas vêm de `app.routes.ts` e de `settings.routes.ts`. A QA preenche esta tabela com o resultado do CA-19.4 e devolve **só** a tabela.

| Rota | Tela | Desktop 1440 | Mobile 360 | Observação esperada / CA |
|---|---|---|---|---|
| `/` | Landing | [ ] | [ ] | Identidade preservada, sem índigo (CA-10.1) |
| `/login` | Login | [ ] | [ ] | Sem "SHA-256" (CA-11.1) |
| `/recuperar-senha`, `/verificarCodigo`, `/novaSenha` | Recuperação de senha | [ ] | [ ] | Mesmo esqueleto do login (CA-19.1) |
| `/register` | Cadastro | [ ] | [ ] | Sem estilo inline (CA-10.4) |
| `/dashboard` | Painel | [ ] | [ ] | Pipe de moeda (CA-11.2), filtros (CA-13) |
| `/solicitacoes` | Lista e detalhe | [ ] | [ ] | Filtros, badge, Stepper (CA-13, 12, 14), scss < 45 kB (CA-15.1) |
| `/solicitacoes/nova` | Criação | [ ] | [ ] | Sem "SHA-256" (CA-11.1) |
| `/aprovacoes` | Aprovações | [ ] | [ ] | Badge, filtros, Stepper no painel (CA-12, 13, 14.3) |
| `/alcadas` → `/alcadas/minhas-alcadas` | Minhas alçadas | [ ] | [ ] | Filtros (CA-13), "Tentar novamente" (CA-16) |
| `/alcadas/regras` | Catálogo de modelos | [ ] | [ ] | CA-18 |
| `/alcadas/editor/:id`, `/alcadas/novo` | Editor de Fluxo | [ ] | [ ] | Sem "Unidade", modo inicial, cabeçalho sem sobreposição (CA-17), limits.scss < 36 kB |
| `/auditoria` | Auditoria | [ ] | [ ] | Filtros, sem índigo, SHA-256 só na verificação (CA-11.1) |
| `/riscos` | Riscos | [ ] | [ ] | `.scss` próprio, 360 px (CA-19.3) |
| `/delegacoes` | Delegações | [ ] | [ ] | `.scss` próprio, RNF08 (CA-16, 19.3) |
| `/configuracoes/perfil` | Perfil | [ ] | [ ] | Sem "SHA-256", RNF08 |
| `/configuracoes/minha-alcada` | Minha alçada | [ ] | [ ] | "até R$" (CA-11.5) |
| `/configuracoes/seguranca` | Segurança | [ ] | [ ] | Cabeçalho único (CA-19.2) |
| `/configuracoes/empresa`, `/departamentos`, `/funcionarios`, `/delegacoes`, `/politicas` | Organização | [ ] | [ ] | `rotuloDoPapel`, status acentuados, cabeçalho único (CA-11.3, 11.4, 19.2) |
| `/configuracoes/clientes` | Clientes SaaS (`SUPER_USER`) | [ ] | [ ] | Status acentuados, cabeçalho único |
| — (sem rota em `settings.routes.ts`) | Integrações | n/a | n/a | O `integrations.component` não tem rota hoje. O CA-19.2 é conferido por spec, não por screenshot |
| `/tutoriais` | Tutoriais | [ ] | [ ] | Pipe de moeda (CA-11.2) |

**Como verificar (equipe autora e QA):**

```bash
npx nx run-many -t lint --all 2>&1 | tail -n 40
npx nx test web -- --coverage 2>&1 | grep -E "FAIL|Tests:|CA-1[0-9]\." | tail -n 40
npx nx test models 2>&1 | tail -n 20
npx nx build web 2>&1 | grep -iE "error|warning|anyComponentStyle" | tail -n 40
npx firebase-tools emulators:exec --project demo-alcadas "npx nx e2e web-e2e -- --grep CA-1" 2>&1 | tail -n 60
```

`pytest` e `unittest` não testam este projeto. Sem a saída desses comandos, o veredito fica **pendente de CI**.

## 15. Pendência do arquiteto no fim do ciclo

Fazer só depois do merge dos PRs A3 e B3, para não disputar arquivo com ninguém:

- corrigir no `CLAUDE.md` os tamanhos de SCSS (DV-3) e a frase sobre o modo inicial do editor (DV-1);
- registrar nas armadilhas o contrato de `rotuloDoStatus`/`<app-status-badge [status]>` e de `<app-filter-bar>` (`limpar` + `temFiltroAtivo`, `ViewEncapsulation.None`).
