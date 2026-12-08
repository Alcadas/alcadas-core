# Critérios de aceite: refatoração visual e de UI (Alfa e Beta)

Branch de trabalho: `refactor/regras`. Este documento fecha o escopo da execução decidida na reunião conjunta Claude × Codex (08/12/2026). Ele é a referência para os testes de aceite em pytest, para os `*.spec.ts` e para a revisão de cada bloco.

## 1. Objetivo e escopo

**Objetivo:** padronizar a interface do `apps/web` com tokens da marca (`--color-primary: #644ef3`), rótulos em linguagem simples, componentes compartilhados de filtro, badge e alerta, e layouts que funcionem em 1440×950 e em 360×780. O orçamento de estilo precisa cair.

**Fora do escopo desta execução (decisão D4):**

| Item do pedido | Motivo | Situação |
| :-- | :-- | :-- |
| Remover o seletor "Unidade" do Editor de Fluxo | Já entregue no `#196`. Todo fluxo é salvo com `company = UNIDADE_GLOBAL` | **Retirado formalmente.** Nada a fazer. |
| Editor de Fluxo abrir no "Avançado" por padrão | O `#196` decidiu que o editor abre no "Simples" e lembra o último modo (`alcadas.editorFluxo.modo`, `modo-do-editor.ts`). O teste `test_editor_storage_fallback_includes_simple_mode` protege isso | **Retirado formalmente.** Só volta com decisão do produto (seção 6). |
| Trocar "SHA-256" na `landing` e na verificação técnica de hash do `audit` | Lá o termo técnico é intencional | Mantido. |
| Mudança na API ou no contrato OpenAPI | A refatoração é só visual | Nenhuma rota muda. |

**Restrições:**

- Sem prettier. Use aspas simples, 2 espaços e cerca de 100 colunas.
- O app é zoneless: nos specs, use `await fixture.whenStable()` e nunca `fakeAsync`/`tick`.
- As regras de autoria do `#154` e do `#184` continuam valendo: os botões do autor conferem `solicitante.id === currentUser().id`.
- Só a `MaquinaEstadosService` muda o status (ADR-005). O stepper apenas exibe o status.

## 2. Registro de decisões

**D1. Execução em paralelo com fronteira de arquivos**
- Contexto: Alfa e Beta precisam andar ao mesmo tempo, e a Codex tinha um único implementador de produção.
- Opções consideradas: (a) um implementador faz os dois blocos em sequência; (b) contratar um segundo implementador.
- Escolha: (b). O `implementador` fica com a Alfa e o `implementador-beta` fica com a Beta.
- Consequência: o prazo cai pela metade. Um arquivo fora da pasta da equipe só pode ser editado com acordo prévio.

| Equipe | Pastas exclusivas (em `apps/web/src/app/`) |
| :-- | :-- |
| Alfa | `shared/`, `features/requests/`, `features/approvals/`, `features/dashboard/`, `features/auth/`, `features/register/`, `features/landing/` |
| Beta | `features/limits/`, `features/audit/`, `features/delegations/`, `features/risks/`, `features/settings/`, `features/tutorials/` |

**D2. Componentes compartilhados**
- Contexto: `filter-bar`, `status-badge` e `alert` já existem em `shared/components/` e têm spec. O pedido supunha que a Alfa ainda precisaria criá-los.
- Opções consideradas: (a) a Beta espera a Alfa; (b) a Beta consome a API atual, e a Alfa só faz mudanças compatíveis.
- Escolha: (b). `shared/components/*` é exclusivo da Alfa. Cada mudança de API é publicada como `{"componente":"filter-bar","inputs":[...],"outputs":[...],"quebra":false}`. Só uma mudança com `quebra:true` exige acordo com a Beta.
- Consequência: não há dependência sequencial. O risco que deixaria a solução cara de mudar depois é quebrar a API no meio da execução.

**D3. Divisão entre produção e testes**
- Escolha: o `implementador` e o `implementador-beta` editam `.ts`, `.html` e `.scss`. O `testador` (Codex) escreve só `*.spec.ts`. A Claude especifica os `CA-xx.y` (este documento), escreve os testes de aceite em pytest, revisa e roda as suítes.
- Consequência: ninguém edita o mesmo arquivo. Todo teste cita um `CA-xx.y` daqui.

**D4. Fora do escopo:** ver a tabela da seção 1.

**D5. Definição de pronto de cada bloco**
- Medir os bytes de cada `.scss` tocado antes e depois e informar `{"arquivo": "...", "antes_kb": n, "depois_kb": n}`.
- Editar só por diff, sem reescrever o arquivo inteiro.
- Filtrar a saída dos comandos (`tail -n 40`, ou só as linhas de `ERROR`/`FAIL`).
- Revisar cada bloco (Alfa-1, Alfa-2, Beta-1, Beta-2) num diff separado. Antes do Alfa-1, as mudanças pendentes da `refactor/regras` precisam estar num commit isolado, feito pelo dono da branch.

## 3. Critérios de aceite

**Numeração.** Esta execução reserva a faixa **CA-40 a CA-50**, porque o código atual já usa até o `CA-26`. Ao publicar no `alcadas-docs`, confirme que a faixa está livre. Se não estiver, renumere este documento e os testes juntos.

**Medição.** "kB" quer dizer KiB (1024 bytes) do arquivo-fonte `.scss`, a mesma unidade de `test_limits_scss_is_strictly_below_36_kib`.

### CA-40: Transversal (Alfa e Beta, nas pastas tocadas)

- **CA-40.1** Nenhum destes hex aparece em `.scss`, `.html` ou `.ts`: `#4f46e5`, `#6366f1`, `#4338ca`, `#3730a3`, `#eef2ff`, `#c7d2fe`, em maiúsculas ou minúsculas.
- **CA-40.2** Nenhum `font-size` fica abaixo de 11px (`0.5rem` a `0.68rem`, ou `< 11px`). O piso é `var(--text-2xs)`.
- **CA-40.3** As pastas tocadas não têm `style="..."`, `[style.*]` nem `styles: [...]` inline nos componentes. A exceção é um valor calculado em tempo de execução, como a largura de uma barra de progresso. Nesse caso, o binding fica com um comentário de uma linha.
- **CA-40.4** `--color-primary: #644ef3` e as variantes `-hover`, `-dark`, `-subtle` e `-light` continuam intactos em `apps/web/src/styles.scss`.
- **CA-40.5** No `nx build web`, nenhum estilo de componente passa de 64 kB (`anyComponentStyle`) e o build não falha.

### CA-41: Alfa-1, moeda e rótulos

- **CA-41.1** `dashboard.component.html` não monta `R$` à mão. Os valores usam `currency:'BRL':'symbol':'1.0-0'` ou um helper compartilhado de moeda compacta.
- **CA-41.2** `request-bar-chart.component.ts` não concatena `'R$'` e formata pelo locale `pt-BR`, com `formatCurrency` ou `Intl` vindos de um helper compartilhado.
- **CA-41.3** "SHA-256" não aparece em `login.component.html`, `create-request.component.html` nem `approvals.component.html`. No lugar fica "trilha de auditoria protegida".
- **CA-41.4** Nas pastas da Alfa, "SHA-256" só aparece em `landing.component.html`.

### CA-42: Alfa-1, recuperar senha

- **CA-42.1** As telas `recuperar-senha`, `verificar-codigo` e `nova-senha` usam o mesmo container, cartão, campo e botão do `login`, por classes compartilhadas ou equivalentes, sem estilo inline.
- **CA-42.2** Em 360×780 não há rolagem horizontal (`scrollWidth <= clientWidth`), e os campos e botões ocupam a largura útil.
- **CA-42.3** As mensagens de sucesso e de erro usam `app-alert`, ou o padrão já usado no login, e ficam alinhadas ao formulário.

### CA-43: Alfa-2, filtros e badges compartilhados

- **CA-43.1** `app-filter-bar` é usado nas telas de `requests`, `approvals` e `dashboard`, nos lugares onde havia uma barra de busca ou filtros.
- **CA-43.2** `app-filter-bar` tem a ação "Limpar filtros", que emite um evento e zera os filtros da tela. Há um spec para isso.
- **CA-43.3** Em 360 px, a barra quebra em linhas sem cortar e sem encostar na borda direita.
- **CA-43.4** As pílulas duplicadas de status somem de `requests.component.scss`, `approvals.component.scss` e `dashboard.component.scss`, e o status passa a ser exibido com `<app-status-badge>`.
- **CA-43.5** Toda mudança de API de `filter-bar`, `status-badge` ou `alert` vem com o JSON da D2. Os specs atuais desses componentes continuam passando.

### CA-44: Alfa-2, stepper da trilha no detalhe da solicitação

- **CA-44.1** A trilha do fluxo de alçada é exibida como stepper: horizontal a partir de 768 px e empilhada abaixo disso.
- **CA-44.2** Cada etapa mostra o nome (Submissão, Triagem N1, Alçada N2, Homologação N3 ou o total configurado) e o papel responsável por `rotuloDoPapel()`, nunca o código cru (`APROVADOR_N2`).
- **CA-44.3** Cada etapa tem um de três estados visuais, com texto e não só cor: **Concluído**, **Etapa atual** (ou **Aguardando ajuste**, em destaque, quando a solicitação foi devolvida) e **Pendente**.
- **CA-44.4** O texto "Aprovação X de Y" vem de `montarProgresso()`. A Submissão não entra na contagem (`#198`).
- **CA-44.5** O stepper só lê o status. Nenhuma ação dele muda o status.

### CA-45: Alfa-2, tokens e peso de requests e approvals

- **CA-45.1** `requests.component.scss` fica abaixo de 45 kB.
- **CA-45.2** `approvals.component.scss` não cresce em relação à medição de início do bloco.
- **CA-45.3** As cores fixas usadas na marca, nos textos e nas bordas de requests e approvals passam a usar as variáveis de `styles.scss` (vale também o CA-40).

### CA-46: Beta-1, rótulos, status e moeda

| CA | Critério | Teste existente em `limits/test_beta_ui_acceptance.py` |
| :-- | :-- | :-- |
| CA-46.1 | Em `organization.component.html`, o papel usa `rotuloDoPapel()` e não `{{ emp.role }}` | `test_employee_roles_use_role_label` |
| CA-46.2 | `ATIVO`, `FERIAS`, `INATIVO` e `SUSPENSO` aparecem como "Ativo", "Férias", "Inativo" e "Suspenso" em organization e clients, por código compartilhado | `test_status_cells_delegate_labels_to_shared_code` |
| CA-46.3 | O `formatCurrency()` local sai de `organization.component.ts` | `test_organization_removes_local_currency_formatter` |
| CA-46.4 | Os valores monetários de `tutorials` e dos modelos usam o pipe `currency` BRL | `test_monetary_templates_use_brl_currency` |
| CA-46.5 | Em `limits.component.ts`, o teto aparece como "até" mais `formatarReais()`, nunca `<=` | `test_limits_uses_shared_brl_formatter_for_upper_bound` |
| CA-46.6 | "SHA-256" sai de limits, my-limits, organization e profile, e no lugar fica "trilha de auditoria protegida". No `audit`, o termo fica só na verificação técnica de hash | `test_audit_copy_uses_protected_trail` |

### CA-47: Beta-1, configurações e alertas

| CA | Critério | Teste existente |
| :-- | :-- | :-- |
| CA-47.1 | Os cabeçalhos de `settings/pages/{clients,organization,security,integrations}` usam uma única classe de `_settings-form.scss`, com o gradiente da paleta primária e sem gradiente inline | `test_settings_headers_use_the_same_brand_gradient_class` |
| CA-47.2 | `.settings-pill` é trocado por `<app-status-badge>` | `test_settings_pill_is_replaced_by_shared_badge` |
| CA-47.3 | Os avisos inline de `rules-catalog.component.html` usam `app-alert` | `test_catalog_renders_feedback_using_shared_alerts` |

### CA-48: Beta-2, Editor de Fluxo e catálogo de modelos

| CA | Critério | Teste existente |
| :-- | :-- | :-- |
| CA-48.1 | No cabeçalho do editor, o título e os badges (código e versão) não sobrepõem os rótulos da barra inferior em 1440 e em 360 px | (pytest novo ou verificação visual) |
| CA-48.2 | O editor exibe só as propriedades Departamento, Categoria, Status e Teto calculado, sem "Unidade" (regressão do `#196`) | `test_editor_exposes_only_the_expected_property_labels` |
| CA-48.3 | O modo inicial vem do helper de `modo-do-editor.ts` | `test_editor_initializes_mode_from_storage_helper` |
| CA-48.4 | Quem nunca escolheu um modo abre no **"Simples"** (`#196`; não mudar sem a decisão P1) | `test_editor_storage_fallback_includes_simple_mode` |
| CA-48.5 | A aba ou o contador "Regras Cadastradas" e o fluxo "Criar Nova Regra / Do Zero" ("Em desenvolvimento") somem | `test_catalog_removes_unfinished_flow_copy` |
| CA-48.6 | Os modelos aparecem como cards selecionáveis com estado acessível (`aria-pressed` ou `aria-selected`, e foco visível) | `test_catalog_declares_accessible_selection_state` |
| CA-48.7 | Os campos do formulário dependem do tipo de modelo: SLA/Tempo pede horas ou prazo, e os modelos monetários pedem R$ | `test_catalog_branches_between_sla_and_monetary_inputs` |

### CA-49: Beta-2, filtros, responsividade, RNF08 e peso

| CA | Critério | Teste existente |
| :-- | :-- | :-- |
| CA-49.1 | `app-filter-bar`, com a ação de limpar ligada, aparece em limits, audit, delegations, risks e settings | `test_filters_wire_clear_action_on_each_beta_screen` |
| CA-49.2 | `delegations` e `risks` têm `.scss` próprio (`styleUrl`), sem `styles: [...]`, com `@media` para 360 px | `test_delegations_and_risks_use_external_responsive_scss` |
| CA-49.3 | Os estados de erro de delegations, limits, rules-catalog e settings têm o botão "Tentar novamente" ligado a um método de recarga | `test_retry_control_is_bound_in_data_loading_screens` |
| CA-49.4 | "Tentar novamente" refaz a carga dos dados sem `location.reload()` | `test_retry_click_does_not_reload_document_directly` |
| CA-49.5 | `limits.component.scss` fica abaixo de 36 KiB | `test_limits_scss_is_strictly_below_36_kib` |

### CA-50: Validação final (todos os blocos)

- **CA-50.1** `limits/test_beta_ui_acceptance.py` passa por inteiro. Na linha de base de 08/12/2026, eram 34 falhas e 11 aprovações.
- **CA-50.2** A suíte de aceite da Alfa (`apps/web/src/app/test_alfa_ui_acceptance.py`, a cargo do QA da Claude) cobre CA-40 a CA-45 e passa por inteiro.
- **CA-50.3** O final filtrado de `npx nx run-many -t lint --all`, `npx nx run-many -t test --all -- --coverage`, `npx nx run-many -t build --all` e dos `api-e2e`/`web-e2e` nos emuladores (`emulators:exec --project demo-alcadas`) está colado no relatório, sem falhas.
- **CA-50.4** A tabela de rotas da seção 4 está preenchida em 1440×950 e em 360×780, sem rolagem horizontal e sem corte em 360 px.
- **CA-50.5** Cada teste novo, seja pytest ou `*.spec.ts`, cita no nome ou num comentário o `CA-xx.y` que verifica.

**Comando das suítes pytest:** `python -m pytest -q --tb=short apps/web/src/app/features/limits/test_beta_ui_acceptance.py apps/web/src/app/test_alfa_ui_acceptance.py`

## 4. Conferência de rotas

| Rota / tela | 1440×950 | 360×780 | CA principal | `.scss` antes → depois (KiB) |
| :-- | :-: | :-: | :-- | :-- |
| `/` (landing) | [ ] | [ ] | CA-40.4, CA-41.4 | |
| `/login` e recuperar senha (3 passos) | [ ] | [ ] | CA-41.3, CA-42 | |
| `/register` | [ ] | [ ] | CA-40.3 | |
| `/dashboard` | [ ] | [ ] | CA-41.1, CA-43 | |
| `/solicitacoes` (lista, criação, detalhe) | [ ] | [ ] | CA-43, CA-44, CA-45.1 | |
| `/approvals` | [ ] | [ ] | CA-41.3, CA-43.4 | |
| `/limits` (editor, limites, catálogo) | [ ] | [ ] | CA-48, CA-49.5 | |
| `/audit` | [ ] | [ ] | CA-46.6, CA-49.1 | |
| `/delegations` | [ ] | [ ] | CA-49.2, CA-49.3 | |
| `/risks` | [ ] | [ ] | CA-49.2 | |
| `/settings/*` (5 subpáginas) | [ ] | [ ] | CA-47, CA-49.3 | |
| `/tutorials` | [ ] | [ ] | CA-46.4 | |

## 5. Donos e verificação

| Dono | Entrega | Como verificar |
| :-- | :-- | :-- |
| Codex `implementador` (Alfa) | Alfa-1 e Alfa-2 | CA-40 a CA-45 |
| Codex `implementador-beta` (Beta) | Beta-1 e Beta-2 | CA-40, CA-46 a CA-49 |
| Codex `testador` | `*.spec.ts` citando os CA | CA-50.5 |
| Claude `qa` | Suíte da Alfa; citar os CA na suíte da Beta sem mudar o que ela verifica | CA-50.1, CA-50.2 |
| Claude `revisor` | Revisão de cada bloco | Checklist da D5 |
| Usuário (dono da branch) | Commit isolado das mudanças pendentes; rodar Nx, e2e e a conferência de rotas | CA-50.3, CA-50.4 |

## 6. Perguntas abertas ao produto

**P1. Modo padrão do Editor de Fluxo.** O pedido diz para abrir no "Avançado". O `#196` decidiu abrir no "Simples" e lembrar o último modo.

- Opção A, manter o "Simples" (recomendada): quem cria a primeira regra costuma ser um gestor não técnico, e a decisão já está protegida por teste.
- Opção B, passar para o "Avançado": é preciso mudar o fallback em `modo-do-editor.ts`, atualizar o CA-48.4, o teste `test_editor_storage_fallback_includes_simple_mode` e o CLAUDE.md, e registrar a reversão do `#196` no `alcadas-docs`.
- Até haver uma decisão, vale a opção A.

**P2. Faixa de numeração.** Confirmar no `alcadas-docs` que CA-40 a CA-50 estão livres e publicar estes critérios lá.
