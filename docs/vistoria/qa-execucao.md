# Execução do Claude/QA · vistoria antes do pitch

## Retomada local em 08/12/2026

### Repetição autenticada

- O build local em `127.0.0.1:4280` autenticou a conta de desenvolvimento pelo emulador. Dashboard, Solicitações, detalhe do pedido, Auditoria e Riscos abriram. A limpeza da busca em Riscos removeu o filtro ativo.
- O link do pedido aprovado `#SOL-STARTOP-01` abriu a trilha correta com dois registros. A verificação apontou `HASH_DIVERGENTE` no primeiro elo. O seed calculava o hash com a justificativa e persistia o payload sem esse campo.
- `scripts/seed.ts` passou a reutilizar o mesmo payload no cálculo e na gravação. Um teste isolado capturou o elo gerado e confirmou a igualdade com o recálculo da API. A suíte Jest de Auditoria passou nos oito casos. A trilha existente no emulador foi preservada. A validação visual de uma trilha íntegra com esse seed precisa de um ambiente de teste novo.

A pasta estava em `develop`, baseada em `c2975bb`, com alterações da vistoria ainda sem commit. O Git não tinha merge em andamento nem arquivos em conflito. As seções abaixo preservam as medições da entrega parcial.

| Achado | Estado no código local |
| :-- | :-- |
| BUG-01 · histórico em ajuste | A equipe já havia separado o estado `ajuste` de `falha`, ligado a etapa ao evento de decisão vigente e separado o total da trilha da contagem da etapa. O rótulo final é **Aguardando ajuste**, conforme CA-51. Foram completadas as duas verificações estáticas pendentes. |
| BUG-02 · progresso do pedido | O stepper já estava ligado ao detalhe de Solicitações. A compilação e os testes locais passaram. |
| BUG-03 · texto no editor | O editor já usa **Trilha de auditoria protegida**. A verificação local de texto passou. |
| BUG-04 · filtros e estilos | O botão **Limpar filtros** já estava ligado à busca e ao tipo de alerta em Riscos. A verificação de estilos passou. Foram removidos uma linha em branco no fim do SCSS de Solicitações e um import Angular sem uso deixado pela troca da visualização da trilha. |

| Verificação | Resultado |
| :-- | :-- |
| Build de desenvolvimento `web` e `api` | Passou. O frontend ainda emite avisos de compilação em outras áreas. |
| Jest direcionado Web | 177 testes passaram em 12 suítes. |
| Jest direcionado API | 69 testes passaram em 2 suítes. |
| Aceites estáticos Alfa/Beta | `venv\Scripts\python.exe -m unittest apps/web/src/app/test_alfa_ui_acceptance.py apps/web/src/app/features/limits/test_beta_ui_acceptance.py -q` rodou 52 casos, com 51 aprovados, um ignorado e zero falhas. O Python do ambiente virtual não tem pytest instalado. |
| Teste de fumaça no navegador | A porta 4200 não respondeu, então o build foi servido temporariamente na porta 4280. A landing abriu, o botão **Ir para o Sistema** levou ao login e a recuperação com e-mail vazio exibiu **Informe um e-mail válido.** A API que já estava em execução respondeu HTTP 200 em `/api/healthz`. |
| `git diff --check` | Passou. Os dois `.pyc` rastreados já estavam alterados no início e foram preservados. |

Os resultados são locais. Playwright completo, CI, prova em 360 px e revalidação das correções em produção seguem pendentes. O trabalho desta retomada está no workspace, sem commit ou publicação.

**Data:** 08/12/2026. **Dono:** Claude/QA. Este arquivo complementa o `relatorio-pitch.md`, que é do Arquiteto. Não tem credenciais nem dados pessoais.

## 1. pytest: base e medição depois da entrega parcial da Codex

Comando (exatamente este): `python -m pytest -q --tb=no -rfs -p no:cacheprovider`

| Momento | Falhas | Aprovados | Ignorados | Observação |
| :-- | :-- | :-- | :-- | :-- |
| Base (rodada 1) | 12 | 40 | 1 | Medição anterior do QA |
| Depois da entrega parcial da Codex | **11** | **41** | 1 | Nenhuma falha nova. CA-44.1 passou a passar. |

**Falhas que continuam (todas já estavam na base):**
- CA-40.1, CA-40.2, CA-40.3 (duas) e CA-43.2 (duas) em `test_alfa_ui_acceptance.py`;
- CA-45.1, CA-45.2 e CA-45.3 (`requests.scss`);
- CA-46.6: "SHA-256" ainda aparece em `limits.component` (BUG-03 aberto);
- "Limpar filtros" falta em `risks.component` (BUG-04).

**Ignorado:** CA-42.2 (360 px), porque precisa de navegador.

**Conclusão do CA-51.6 (parte pytest):** OK, 11 ≤ 12 e sem regressão. A parte do CI (Jest e Playwright) está **Bloqueada**, porque o PR só abre com ordem do usuário.

## 2. CA-51 conferido contra o diff da Codex (só leitura do código)

Arquivos lidos: `request-execution.ts`, `timeline-execucao.component.ts`, `requests.component.{ts,html}`, `approvals.component.{ts,html}`.

| CA | Resultado | Evidência |
| :-- | :-- | :-- |
| CA-51.1 | **FALHA** no texto do critério | O código usa o estado `'aguardando-correcao'` com o rótulo "Aguardando correção" (`request-execution.ts:9`, `timeline-execucao.component.ts:76`). O CA-51.1 pede `data-estado="ajuste"` e "Aguardando ajuste" (D-51.1/D-51.2). O `progresso-aprovacao`, no mesmo detalhe, diz "Aguardando ajuste", então a tela usa duas palavras para o mesmo estado (`#180`). A parte "nunca Falhou" e "sem cor de erro" está OK: não existe `[data-estado='aguardando-correcao']` no `.scss`, e a cor cai no cinza neutro de `timeline-execucao.component.scss:81`. **Pergunta ao Arquiteto e ao moderador:** vale o rótulo da reunião ("correção") ou o do CA-51 ("ajuste")? |
| CA-51.2 | OK no código, **sem teste** | `etapasDaSolicitacao` pega o elo mais recente por `sequencia` e só usa se for `PEDIDO_AJUSTE`, com o log de `logsDeTrilha()`, igual ao da Auditoria (`request-execution.ts:61-69`). Falta o Jest com dois elos `PEDIDO_AJUSTE`. |
| CA-51.3 | OK no código, **sem teste** | "N registros no histórico" usa `trailRawBlocks().length` (`requests.component.html`) e `detailTrailBlocks().length` (`approvals.component.html`). A etapa mostra "M registros nesta etapa". O log da etapa vem do elo **ou** do passo, nunca dos dois (`request-execution.ts:73`). O texto "registros, gravados" saiu do template. |
| CA-51.4 | OK no código, **sem teste** | `REJEITADA` continua `'falha'` e recebe o último `REJEICAO`. Ressalva: um pedido rejeitado por `BLOQUEIO_*`, citado em D-51.3, fica sem log na etapa. |
| CA-51.5 | OK no código, **sem teste** | Para `APROVADA`, `estadoDaDecisao` é `null`, nenhuma etapa é escolhida e a saída não muda. Falta o snapshot pedido pelo critério. |
| CA-51.6 | OK no pytest; CI **Bloqueado** | Seção 1. |

**Critérios sem teste:** CA-51.1 a CA-51.5 não têm nenhum teste ainda.
- O `request-execution.spec.ts` não foi alterado, e o `timeline-execucao.component.spec.ts:9` ainda lista só quatro estados. É tarefa do testador da Codex.
- A classe `CA-51` do pytest ainda não existe. É tarefa do revisor da Claude.

**Comportamentos que nenhum critério cobre:**
- A etapa em ajuste agora abre expandida por padrão (`expandida()`), mesmo com `expandirFalhas` desligado.
- O `ALERTA_DUPLICIDADE` passa a aparecer como "Aguardando correção" em `eventosDeTrilha`.
- O log da etapa mostra `timestampUtc` cru (ISO) e o hash completo. Isso já acontecia antes, mas agora aparece por padrão no pedido em ajuste, que entra no pitch.

## 3. Produção (só leitura): Bloqueada nesta sessão

Neste ambiente só posso rodar `python -m pytest`, `python -m unittest` e `pytest`. A sessão não tem ferramenta de navegador. Por isso nada foi aberto em `https://alcadas-producao-f40ec.web.app/`.

| ID | Caso | Estado | Dependência |
| :-- | :-- | :-- | :-- |
| R01 | `#SOL-A949E1B7`: origem dos 5 registros, etapa e justificativa contra a Auditoria | Bloqueado | Navegador com as três contas, em perfis separados |
| R02 | `#DEMO-SOL-01` na fila do Diretor | Bloqueado | Idem |
| R03 | `#DEMO-SOL-05`, controle com Trilha íntegra | Bloqueado | Idem |
| R04 | `#DEMO-SOL-06`, histórico da recusa | Bloqueado | Idem |
| R05 | `#DEMO-SOL-08`, alerta de fracionamento | Bloqueado | Idem |
| N10 | Aprovado, rejeitado e em ajuste em 4 telas | Bloqueado | Idem |
| M01 | Menus dos três perfis | Bloqueado | Idem |
| N01–N09 e ensaios que gravam dados | — | Bloqueado | Projeto de homologação com `scripts/seed.ts` |

**Consequência:** a hipótese "sem dano à trilha" (BUG-01 em P1 e não em P0) **continua sem confirmação em produção**. Pela regra de liberação, o roteiro de contorno ainda não tem nenhuma das duas validações.
