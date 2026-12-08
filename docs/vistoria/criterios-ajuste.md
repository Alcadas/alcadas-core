# CA-51: pedido em ajuste na linha do tempo da execução

Vistoria antes do pitch, achado `BUG-01` (`#SOL-A949E1B7`). Prioridade **P1**: só a tela muda. Se a conferência do QA mostrar dano ao estado salvo ou à trilha, o achado vira **P0** e o escopo passa a incluir a API, com nova reunião.

## 1. Numeração

- **CA-51 fica reservado para este achado.** O último número em uso é o CA-50, de `docs/criterios-aceite-refactor-ui.md`, que reservou a faixa CA-40 a CA-50.
- Os testes, tanto o pytest quanto os `*.spec.ts`, citam `CA-51.x` no nome ou num comentário (CA-50.5).
- Ao publicar no `alcadas-docs`, confirme que o CA-51 está livre. Se não estiver, renumere este arquivo e os testes juntos.

## 2. Problema

No detalhe de `#SOL-A949E1B7`, a tela mostra o motivo do ajuste e "5 registros". A etapa expandida, porém, exibe **"Falhou"** e **"Sem registros nesta etapa"**. A causa foi confirmada no código:

| Onde | O que acontece |
| :-- | :-- |
| `features/requests/request-execution.ts:8` | `AJUSTE: 'falha'` faz a etapa usar o rótulo "Falhou" e a cor de erro (`timeline-execucao.component.ts:72`, `.scss:77`). |
| `features/requests/request-execution.ts:18` | A etapa só recebe um log se o próprio `ApprovalStep` do fluxo trouxer `dataHora`, `comentario` ou `assinatura`. Os elos da trilha (`trailRawBlocks`) nunca chegam a `etapasDaSolicitacao`. |
| `features/requests/requests.component.html:786` | "5 registros" é `trailSteps().length`, ou seja, o total da trilha inteira, e não da etapa. |

O código não mostra nada que indique dano à trilha.

## 3. Decisões

**D-51.1. O rótulo é "Aguardando ajuste", e não "Aguardando correção".**
- **Contexto:** a reunião propôs "Aguardando correção". Mas o CA-44.3, o `progresso-aprovacao.ts:35` (`AJUSTE: { estado: 'ajuste', rotulo: 'Aguardando ajuste' }`), o spec dele e o pytest `test_ca44_3_three_textual_states` já usam "Aguardando ajuste". Os dois componentes aparecem no mesmo detalhe.
- **Opções:** (a) "Aguardando correção"; (b) "Aguardando ajuste".
- **Escolha:** (b).
- **Consequência:** a tela usa uma palavra só para o mesmo estado (`#180`), e nenhum teste existente quebra. Se o produto quiser "correção", troque nos dois componentes e no CA-44.3 ao mesmo tempo.

**D-51.2. O estado novo se chama `'ajuste'`, e não `'aguardando-correcao'`.**
- **Escolha:** `EstadoEtapa = 'pendente' | 'em_execucao' | 'sucesso' | 'falha' | 'ajuste'`, com o mesmo nome do `progresso-aprovacao`.
- **Consequência:** `timeline-execucao.component.ts` ganha a entrada `ajuste: { icone: 'edit_note', rotulo: 'Aguardando ajuste' }`, e o `.scss` ganha `[data-estado='ajuste']` com cor de aviso por variável de `styles.scss`, nunca vermelho (CA-40.1). A regra que expande a etapa automaticamente (`expandirFalhas`, linha 76) passa a valer também para `'ajuste'`, porque é ali que está o motivo.
- **Efeito colateral aceito:** o `ALERTA_DUPLICIDADE` também é mapeado para `AJUSTE` (`requests.mapper.ts:58`). Por isso, em `eventosDeTrilha` esse evento passa a aparecer como "Aguardando ajuste" em vez de "Falhou". Isso é coerente, porque um alerta não é falha.

**D-51.3. O evento entra na etapa pelo status, não pelo nível.**
- **Contexto:** o `EloAuditoriaDto` não tem número de etapa nem nível (`libs/shared/models/src/lib/models.ts:242`). A proposta da reunião, "ligar à etapa do mesmo nível", não tem dado para isso no web.
- **Opções:** (a) mudar a API para gravar o nível no elo, o que tira o achado do escopo "só tela"; (b) ligar o **último** elo `PEDIDO_AJUSTE` à etapa cujo status é `AJUSTE`, e o último `REJEICAO` (ou `BLOQUEIO_*`) à etapa cujo status é `REJEITADA`.
- **Escolha:** (b). Só uma etapa fica em `AJUSTE` ou `REJEITADA` por vez, porque só a `MaquinaEstadosService` muda o status (ADR-005).
- **Consequência:** as aprovações intermediárias continuam sem log por etapa. Atribuí-las exige o nível no elo, o que é uma mudança de API e fica fora do escopo.

**D-51.4. A assinatura de `etapasDaSolicitacao` muda sem quebrar quem já a chama.**
- `etapasDaSolicitacao(request: RequestItem, elos: readonly EloAuditoriaDto[] = []): EtapaExecucao[]`.
- `requests.component.ts:416` passa `this.trailRawBlocks()`.
- `approvals.component.ts:177` passa os elos se já os tiver carregados. Se não tiver, mantém a chamada atual, e a etapa mostra o estado certo mesmo sem o log.
- O log da etapa reaproveita `logsDeTrilha()`: os mesmos `timestampUtc`, `mensagem` (nome · motivo), `autor` e `hash` da Auditoria. Isso garante que os valores batem com a Auditoria.
- Se o passo já trouxer o próprio log, o elo não é duplicado: o log da etapa vem **ou** do passo **ou** do elo, nunca dos dois.

**D-51.5. A contagem do histórico fica separada da contagem da etapa.**
- O texto da linha 786 passa a dizer "N registros no histórico".
- A etapa expandida mostra "M nesta etapa" ou, quando M = 0, "Sem registros nesta etapa".
- A tela reaproveita as classes existentes. O `requests.component.scss` está perto de 62 kB, então nada de estilo novo nele.

## 4. Critérios de aceite

| CA | Critério | Verificação |
| :-- | :-- | :-- |
| **CA-51.1** | Um pedido `EM_AJUSTE` mostra a etapa corrente como "Aguardando ajuste", com `data-estado="ajuste"` e cor que não é a de erro. Nunca mostra "Falhou". | Jest: `request-execution.spec.ts` e `timeline-execucao.component.spec.ts`. pytest: o mapa `estados` não tem `AJUSTE: 'falha'`. Produção: `#SOL-A949E1B7`. |
| **CA-51.2** | A etapa em ajuste mostra um log com justificativa, autor e data/hora iguais aos do elo `PEDIDO_AJUSTE` mais recente na Auditoria. Com dois pedidos de ajuste, vale o último. | Jest com dois elos `PEDIDO_AJUSTE`. Produção: comparar o detalhe com `/auditoria` em `#SOL-A949E1B7`. |
| **CA-51.3** | O detalhe mostra "N registros no histórico", com N igual ao total de elos, e a etapa mostra a própria contagem. Nenhum elo aparece duas vezes na mesma etapa. | Jest: passo com `comentario` e elo do mesmo evento gera 1 log. pytest: o template não tem mais o texto solto `registros, gravados`. |
| **CA-51.4** | Um pedido `REJEITADA` continua com a etapa em `'falha'` ("Falhou") e mostra a justificativa do último elo `REJEICAO`. | Jest. Produção: `#DEMO-SOL-06`. |
| **CA-51.5** | Um pedido `APROVADA` de controle mostra as mesmas etapas, estados e logs de antes da mudança. | Jest: snapshot da saída de `etapasDaSolicitacao` para um pedido aprovado, com e sem elos. Produção: `#DEMO-SOL-05`, que continua como **Trilha íntegra**. |
| **CA-51.6** | O `python -m pytest` não passa de 12 falhas, a base de 08/12/2026, e nenhuma falha nova surge. O CI do PR fica verde (lint, Jest, build, `api-e2e`, `web-e2e`). | O Claude/QA roda o pytest antes e depois. O CI verde vai anexado ao PR, que só é aberto com ordem do usuário. |

## 5. Divisão de arquivos

| Dono | Arquivos |
| :-- | :-- |
| Codex `implementador` | `request-execution.ts`, `timeline-execucao.component.{ts,scss}`, `requests.component.{ts,html}`, `approvals.component.ts` |
| Codex `testador` | `request-execution.spec.ts`, `timeline-execucao.component.spec.ts` |
| Claude `revisor` | Classe `CA-51` em `test_alfa_ui_acceptance.py` |
| Claude `arquiteto` | Este arquivo e `relatorio-pitch.md` |

## 6. Fora do escopo

- Gravar o nível da etapa no elo da trilha, o que é mudança de API e de contrato.
- Atribuir as aprovações intermediárias a etapas.
- Qualquer mudança no `status` persistido.
