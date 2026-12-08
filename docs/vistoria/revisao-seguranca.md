# Revisão de segurança · N04 e N09 (só leitura, no código)

**Data:** 08/12/2026. **Autor:** Claude/revisor-seguranca. **Base:** `develop` do workspace local (commit `c2975bb` com as alterações em andamento do web, que não tocam a API).
**Escopo:** `apps/api/src`: `RolesGuard` e `@Roles` (ADR-007), autoria no T05/T06 (`#154`), decisão fora da etapa (N04) e filtro por tenant (N09).
**Método:** só leitura. Não alterei código, não executei a API e não abri produção. Cada achado cita o trecho que o justifica. O comportamento em produção depende de uma confirmação em homologação, com o roteiro de aceite de cada item.

## Veredito

| Caso | Estado no código | Resumo |
|---|---|---|
| **N04**: decidir fora da alçada ou da etapa | **Falhou** | Rejeitar e pedir ajuste não conferem a etapa (SEC-01). O isolamento por centro de custo não funciona em produção (SEC-02). |
| **N04**: o próprio autor decide | Passou | SoD em `decisoes.service.ts:777` (ressalva SEC-09). |
| **N04**: perfil sem alçada (AUDITOR, ADMIN, SOLICITANTE) | Passou | `RolesGuard` com `PAPEIS_APROVADORES` (`decisoes.controller.ts:32-38`) e `APPROVER_ROLES` (`decisoes.service.ts:805`). |
| **T05/T06**: autoria (`#154`) | Passou, com ressalva | O autor é conferido nas duas rotas. O T05, porém, roda fora da máquina de estados (SEC-03). |
| **N09**: isolamento entre organizações | **Passou** | O tenant vem do token verificado, o caminho no Firestore é `tenants/{tenantId}/…` e um ID de outro tenant devolve 404. |
| **N09**: isolamento dentro da organização | Ressalva | O solicitante lê todos os pedidos do tenant pela listagem e pelo detalhe (SEC-04). |

**Para o pitch:** o SEC-01 entra no critério de P0 do plano ("permite ação indevida") se for confirmado em homologação. Não conferi se a tela de Aprovações oferece rejeitar ou pedir ajuste fora da etapa. Pela API, basta um token válido de aprovador do mesmo tenant. **Contorno para o pitch:** não demonstrar decisões com o N1 em pedidos de várias etapas. **Correção:** uma linha (ver SEC-01).

## Achados

Severidade = impacto × probabilidade. **Deve corrigir:** SEC-01 a SEC-03. **Sugestões:** SEC-04 em diante.

### SEC-01 | Alta (candidato a P0) | Rejeitar e pedir ajuste não conferem a etapa corrente

- **Onde:** `apps/api/src/app/solicitacoes/decisoes.service.ts:718-722` (`decidirComMotivo`, usado pelo T03 e pelo T04).
- **Trecho:** o `validar` chama `assertSegregationOfDuties`, `assertApproverWithinCeiling` e `assertApproverDepartment`, mas **não** chama `assertCurrentStageApprover`. Na aprovação (T02), a mesma checagem existe em `decisoes.service.ts:90`.
- **Por que é um problema:** qualquer papel aprovador cujo teto cubra o valor pode rejeitar ou devolver um pedido que espera outro papel. A faixa base do tenant de demonstração é de R$ 15.000,00 para o N1 (`saas.controller.ts:312`, o mesmo valor que a vistoria viu em `#DEMO-SOL-08`). Assim, o N1 passa no `assertApproverWithinCeiling` para qualquer pedido até esse valor.
- **Cenário (homologação):** um pedido de R$ 8.000 no fluxo padrão tem 3 etapas. Na etapa 3, com `aprovadorEsperadoPapel = DIRETOR_CFO`, um `APROVADOR_N1` chama `POST /api/solicitacoes/:id/rejeitar` com motivo válido e `versao` atual. **Esperado:** 403. **Obtido pelo código:** 200 e `REJEITADA`. O mesmo vale para `/ajuste`, e até o N1 que aprovou a etapa 1 pode vetar a etapa 3.
- **Impacto:** alto, porque um nível inferior encerra ou devolve o pedido que cabe à Diretoria, com elo válido na trilha. **Probabilidade:** média, porque basta um token válido de aprovador do tenant e uma chamada fora da interface.
- **Correção mínima:** acrescentar `this.assertCurrentStageApprover(user, solicitacao);` no `validar` de `decidirComMotivo`, logo depois de `assertApproverWithinCeiling`.
- **Aceite:** testes Jest em `decisoes.service.spec.ts` (Codex). N1 rejeitando e pedindo ajuste na etapa do `DIRETOR_CFO` recebe 403 e o status não muda. Caso normal: o N1 rejeita na própria etapa e recebe 200. Ligar a um CA novo da faixa reservada pelo arquiteto.

### SEC-02 | Média | Isolamento por centro de custo dos aprovadores não funciona em produção

- **Onde:** `apps/api/src/app/auth/jwt-auth.guard.ts:104-112` (`verifyWithFirebaseAdmin`) e `decisoes.service.ts:929`.
- **Trecho:** em produção, o guard monta o usuário só com `userId`, `tenantId`, `email`, `fullName`, `role`, `level` e `maxApprovalLimit`. **Não copia** `costCenterId` nem `departmentId`, embora o provisionamento grave essas claims (`provisionamento-colaboradores.service.ts:200-202`). Só o caminho fora de produção as lê (`jwt-auth.guard.ts:193-217`).
- **Efeito:** em `assertApproverDepartment`, `if (user.costCenterId || user.departmentId)` é sempre falso em produção. Um N1 ou N2 do tenant decide pedidos de **qualquer** centro de custo. Os testes passam porque usam o fallback local, que lê as claims.
- **Impacto:** médio, porque a decisão fica dentro do tenant mas fora do departamento. **Probabilidade:** alta, porque acontece em todo pedido.
- **Correção mínima:** em `verifyWithFirebaseAdmin`, ler `decoded['costCenterId'] ?? decoded['centroCustoId']` e `decoded['departmentId']` como no fallback. Antes de ligar a regra, confirmar se a comparação `depAprovador === ccSolicitacao` (`decisoes.service.ts:936`) faz sentido, porque ela compara um ID de departamento com um ID de centro de custo. Sem esse cuidado, a correção pode bloquear aprovadores legítimos no dia do pitch. Por isso a recomendação é **corrigir depois do pitch**, com teste em homologação.
- **Aceite:** um N1 do centro A recebe 403 ao decidir um pedido do centro B. Caso normal: o N1 do centro A decide um pedido do centro A.

### SEC-03 | Média | T05 (editar/reenviar) roda fora da máquina de estados

- **Onde:** `decisoes.service.ts:286-621` (`atualizarOuReenviarSolicitacao`).
- **Trechos:**
  - a tabela só permite o T05 a partir de `EM_AJUSTE` (`maquina-estados.ts:37`), mas o serviço só recusa `APROVADA` e `REJEITADA` (`decisoes.service.ts:309`). Assim, o autor edita e reenvia um pedido **PENDENTE** no meio da esteira;
  - a gravação usa `setTenantDocument` (`:396`, `:562`), sem `updateTenantDocumentIfVersion` e sem conferir `versao`. Se uma decisão for gravada entre a leitura e a escrita, o T05 a sobrescreve: o pedido pode voltar de `APROVADA` para `PENDENTE`, e a trilha fica com `APROVACAO` seguida de um `REENVIO` "de PENDENTE";
  - com `rascunho: true` (`:379-411`), um pedido `PENDENTE` vai para `EM_AJUSTE` com outro valor e **sem elo na trilha**.
- **Por que é um problema:** isso viola a ADR-005 ("só a `MaquinaEstadosService` muda o status" e "toda transição grava um elo"). O pedido some da fila do aprovador sem registro.
- **Impacto:** médio (integridade do histórico). **Probabilidade:** baixa para a corrida (N07) e média para a edição de PENDENTE, que só depende do autor.
- **Correção mínima:** no início, recusar com 409 qualquer status diferente de `EM_AJUSTE`, como a tabela já define, inclusive no rascunho. Trocar as duas gravações por `updateTenantDocumentIfVersion(…, solicitacao.versao, …)` e mapear `ConflitoDeVersaoError` para 409, como em `maquina-estados.service.ts:81-98`.
- **Aceite:** o autor recebe 409 no `PUT` de um pedido `PENDENTE` e o pedido não muda. Caso normal: o reenvio de um `EM_AJUSTE` volta para `PENDENTE` com o elo `REENVIO_SOLICITACAO`.

### SEC-04 | Média-baixa (regra a confirmar) | Solicitante lê qualquer pedido do tenant

- **Onde:** `solicitacoes.controller.ts:25-40`, `solicitacoes.service.ts:342-352` e `firestore-solicitacoes.repository.ts:82-96`.
- **Trecho:** a listagem e o detalhe filtram só por tenant, sem olhar o papel. Já a trilha restringe o `SOLICITANTE` aos próprios pedidos (`decisoes.service.ts:740-745`).
- **Efeito:** um solicitante vê valor, justificativa, fornecedor e nome do autor dos pedidos dos colegas pela API, mas não vê a trilha deles. A política de leitura é incoerente entre as duas rotas.
- **Decisão que falta (produto):** o solicitante deve ver só os próprios pedidos? O `#184` trata da tela, não da API.
- **Correção mínima, se a resposta for "só os próprios":** quando `papeis` tiver apenas `SOLICITANTE`, filtrar `solicitanteId === uid` na listagem e devolver 404 no detalhe de pedido alheio.

### SEC-05 | Baixa | Nome e cargo do solicitante vêm do corpo da requisição

- **Onde:** `solicitacoes.service.ts:261-262` (`solicitanteNome: dto.solicitanteNome`, `solicitanteCargo: dto.solicitanteCargo`).
- **Efeito:** o autor pode se apresentar ao aprovador com outro nome ou cargo (por exemplo, "Diretor Financeiro"). O `solicitanteId` continua certo, então a SoD e a autoria não são afetadas.
- **Correção:** usar o `name` do token e o cargo cadastrado, e ignorar os campos do DTO.

### SEC-06 | Baixa (regra a confirmar) | `POST /solicitacoes` não tem `@Roles`

- **Onde:** `solicitacoes.controller.ts:12-23`. O controller usa só o `FirebaseAuthGuard`, sem `RolesGuard`.
- **Efeito:** qualquer papel autenticado cria pedidos, inclusive `AUDITOR` e `ADMIN`. Para o auditor, isso conflita com a segregação de funções.
- **Correção:** definir a lista de papéis que solicitam e aplicá-la, seja com `RolesGuard` e `@Roles`, seja conferindo `usuario.papeis` no caso de uso.

### SEC-07 | Baixa | `FirebaseAuthGuard` aceita cabeçalhos de centro e departamento em produção

- **Onde:** `firebase-auth.guard.ts:89-98`. Quando a claim falta, ele lê `x-cost-center-id` e `x-department-id` sem conferir `NODE_ENV`. O `JwtAuthGuard` só aceita esses cabeçalhos fora de produção (`jwt-auth.guard.ts:197-206`).
- **Efeito:** se o token tiver `departmentId` mas não tiver `costCenterId`, o cabeçalho escolhido pelo cliente satisfaz a checagem de `criarSolicitacao` (`solicitacoes.service.ts:204-206`).
- **Correção:** ignorar os dois cabeçalhos quando `NODE_ENV === 'production'`.

### SEC-08 | Baixa (regra a confirmar) | Diretor/CFO aprova em qualquer etapa e encerra o pedido

- **Onde:** `decisoes.service.ts:904` libera `DIRETOR_CFO`, `SUPER_USER` e `ADMIN` da checagem de etapa, e `:126-128` (`ehAprovadorNivelFinal`) leva o pedido direto a `APROVADA`.
- **Efeito:** o Diretor aprova na etapa 1 e pula N1 e N2. Pode ser a regra desejada ("o nível superior decide"), mas contradiz um fluxo configurado com etapas obrigatórias.
- **Decisão que falta (produto):** a aprovação do nível superior substitui as etapas anteriores?

### SEC-09 | Baixa | SoD é pulada quando o pedido não tem `solicitanteId`

- **Onde:** `decisoes.service.ts:777` (`if (solicitacao.solicitanteId && …)`). `normalizarSolicitacao` devolve `''` quando faltam `solicitanteId` e `requesterId` (`maquina-estados.service.ts:171`).
- **Efeito:** só afeta documentos legados ou semeados sem autor. **Correção:** recusar a decisão quando `solicitanteId` estiver vazio.

### SEC-10 | Baixa | Fallback `user.tenantId || 'startop'`

- **Onde:** `saas.controller.ts:418, 441, 496, 508, 566`.
- **Efeito:** hoje não é alcançável, porque o `JwtAuthGuard` exige `tenantId` (`jwt-auth.guard.ts:84`, `:178`). Se essa exigência mudar, uma escrita sem tenant cairia no tenant real de demonstração.
- **Correção:** usar `this.alcadasService.assertTenantIsolation(user)`, como no `AlcadasController`.

### SEC-11 | Baixa | Membros do departamento expõem e-mail e limite de alçada a qualquer papel

- **Onde:** `saas.controller.ts:540-699`. A rota não tem `@Roles` e devolve `email` e `approvalLimit` (`:645-657`), sempre dentro do próprio tenant.
- **Correção:** restringir aos papéis de gestão ou retirar `email` e `approvalLimit` da resposta para os demais papéis (RNF09, minimização).

## Cobertura de `@Roles` nas rotas de escrita (ADR-007)

| Rota | Guarda | `@Roles` | Situação |
|---|---|---|---|
| `POST /solicitacoes` | `FirebaseAuthGuard` | não | SEC-06 |
| `POST /solicitacoes/:id/aprovar`, `/rejeitar`, `/ajuste` | JWT + Roles | `PAPEIS_APROVADORES` | ok (etapa: SEC-01) |
| `POST /solicitacoes/:id/cancelar` (T06) | JWT + Roles | `PAPEIS_LEITURA_TRILHA` + autor (`:268`) | ok |
| `PUT /solicitacoes/:id` (T05) | JWT + Roles | `PAPEIS_LEITURA_TRILHA` + autor (`:305`) | ok (estado: SEC-03) |
| `POST /solicitacoes/:id/trilha/verificar` | JWT + Roles | sim | ok, só leitura |
| `POST /centros-custo`, `POST /tenants/:tenantId/cost-centers` | JWT + Roles | ADMIN, DIRETOR_CFO, SUPER_USER | ok, e o tenant do caminho é conferido |
| `PUT`/`POST /alcadas/tetos`, `PUT /tenants/:tenantId/tiers` | JWT + Roles | ADMIN, DIRETOR_CFO, SUPER_USER | ok |
| `POST /alcadas/validar-decisao` | JWT + Roles | não | aceitável: só calcula, não grava |
| `PUT /saas/tenants/:tenantId` | JWT + Roles | SUPER_USER, ADMIN (só a própria empresa) | ok |
| `POST /saas/tenants/sync` | JWT + Roles | SUPER_USER | ok |
| `PUT /organizacao/fluxos`, `DELETE /organizacao/fluxos/:id`, `DELETE /organizacao/regras/:id` | JWT + Roles | `PAPEIS_GESTAO_FLUXOS` | ok (`#152`) |

## O que está bom

- **Entre organizações (N09):** o tenant sai do token verificado pelo Firebase Admin em produção (`NODE_ENV=production` em `render.yaml:10-11` e `docker/Dockerfile.api.prod`). Tokens sem assinatura são recusados nos dois guards. Os caminhos do Firestore são `tenants/{tenantId}/…`, `buscarNoTenant` devolve 404 sem revelar se o pedido existe, e a exportação da trilha passa por `buscarNoTenant`.
- **Escalada de privilégio:** o `ADMIN` só altera a própria empresa, não mexe em plano ou situação, e `mapRoleToClaim` nunca gera `SUPER_USER`. O provisionamento não toca contas de outro tenant nem de `SUPER_USER`.
- **Decisão:** a autoria no T05/T06 (`#154`), a SoD, o teto de alçada e o controle de versão com escrita condicional no T02 a T04 e no T06 estão no lugar certo.

## Pendências e dependências

- **Homologação:** confirmar SEC-01 a SEC-03 com chamadas reais e as contas N1 e Diretor do tenant de teste. Depende do projeto de homologação com `scripts/seed.ts`.
- **Produto:** decidir SEC-04 (o que o solicitante vê), SEC-06 (quem pode solicitar) e SEC-08 (o nível superior pula etapas?).
- **Codex:** corrigir o SEC-01 antes do pitch (uma linha, com teste) e escrever os specs Jest com o CA reservado pelo arquiteto. SEC-02 e SEC-03 ficam para depois do pitch.
- **Não executado:** não rodei a suíte nem a API. Esta revisão é só leitura de código, conforme a tarefa.
