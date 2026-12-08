# Relatório da vistoria antes do pitch

**Versão:** 08/12/2026, v0 (abertura). O Arquiteto da Claude mantém este arquivo, e o Claude/QA preenche as colunas de produção.
**Regras:** sem credenciais, sem e-mails e sem dados pessoais. Cada linha registra horário, perfil, rota e código do pedido.

```text
VEREDITO          | Com ressalvas (provisório). O roteiro de contorno ainda não foi validado em produção.
COBERTURA         | executados 1/22 | passaram 0 | falharam 1 | bloqueados 10 | a executar 11
RISCO PARA O PITCH| BUG-01: a etapa de um pedido em ajuste mostra "Falhou" e "Sem registros"
                  | BUG-02: o detalhe do pedido não exibe o stepper (CA-44.1)
                  | BUG-03: "SHA-256" ainda aparece no editor de fluxo (CA-46.6)
ROTEIRO VALIDADO  | (pendente) Solicitante → /solicitacoes → #SOL-A949E1B7 → motivo do ajuste
                  | Diretor → /aprovacoes → #DEMO-SOL-01 → pendente
                  | CFO → /auditoria → #DEMO-SOL-05 → Trilha íntegra
                  | Diretor → /riscos → #DEMO-SOL-08 → alerta de fracionamento
PENDÊNCIAS        | N01–N09 e os ensaios que gravam dados: falta o projeto de homologação com scripts/seed.ts
                  | Recuperação de senha completa: falta uma caixa de e-mail de teste controlada
                  | Jest e Playwright: falta o CI do PR (push só com ordem do usuário)
```

**Regra de liberação.** O pitch só é liberado com:
- zero P0 aberto ou bloqueado;
- pytest com no máximo 12 falhas e nenhuma nova;
- CI verde;
- o roteiro acima validado **duas vezes**: uma com sessões limpas e outra na resolução do compartilhamento.

## 1. Matriz caso × perfil × estado

**Estados:** `Passou`, `Falhou`, `Bloqueado`, `N/A` e `—` (a executar). Em produção, a vistoria só lê dados.

| ID | Caso | Solicitante | Diretor | CFO | Ligação | Dependência |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| R01 | `#SOL-A949E1B7`: motivo, etapa e registros contra a Auditoria | Falhou (código) | — | — | BUG-01, CA-51 | QA confirmar em produção |
| R02 | `#DEMO-SOL-01` na fila de pendentes | N/A | — | — | — | — |
| R03 | `#DEMO-SOL-05`: Trilha íntegra, 5 elos (controle) | — | — | — | CA-51.5 | — |
| R04 | `#DEMO-SOL-06`: histórico da recusa | — | — | — | CA-51.4 | — |
| R05 | `#DEMO-SOL-08`: alerta de R$ 19.400,00 acima de R$ 15.000,00 | — | — | — | — | — |
| M01 | Menus e rotas acessíveis por perfil | — | — | — | — | — |
| A01 | Landing, `/login`, FAQ, Documentação, erros de formulário | — | — | — | — | — |
| A02 | `/recuperar-senha` → `/verificarCodigo` → `/novaSenha` | Bloqueado | Bloqueado | Bloqueado | — | Caixa de e-mail de teste |
| A03 | Rota inexistente, link interno em janela anônima, logout, Voltar | — | — | — | — | — |
| D01 | Contadores do dashboard contra a listagem | — | — | — | — | — |
| T01 | Detalhe do pedido em stepper (CA-44.1) | Falhou (pytest) | Falhou (pytest) | Falhou (pytest) | BUG-02 | — |
| T02 | Rótulos do editor sem "SHA-256" (CA-46.6) | N/A | Falhou (pytest) | Falhou (pytest) | BUG-03 | — |
| N01 | Criar e aprovar até o fim | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N02 | Fronteiras `limite ± R$ 0,01` | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N03 | Categoria sem fluxo, regra pausada, faixas sobrepostas | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N04 | Decisão fora da alçada e pelo próprio autor | Bloqueado | Bloqueado | Bloqueado | — | Homologação; revisão no código pelo `revisor-seguranca` |
| N05 | Justificativa vazia, só espaços ou curta | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N06 | Corrigir e reenviar, com e sem troca de faixa | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N07 | Decisão concorrente em duas sessões | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N08 | Janelas de fracionamento e duplicidade | Bloqueado | Bloqueado | Bloqueado | — | Homologação |
| N09 | Isolamento entre organizações | Bloqueado | Bloqueado | Bloqueado | — | Segundo tenant de teste; revisão no código pelo `revisor-seguranca` |
| N10 | Aprovado, rejeitado e em ajuste comparados em 4 telas | — | — | — | — | Só leitura (`#DEMO-SOL-05`, `-06`, `#SOL-A949E1B7`) |

**Contagem da cobertura.** São 22 linhas. R01 é a única executada, e só no código. T01 e T02 foram medidos pelo pytest e ainda não em produção, por isso ficam fora dos "executados". Os 10 bloqueados são A02 e N01–N09.

**Ordem de execução do QA:**
1. R01 a R05 (roteiro);
2. N10;
3. M01;
4. o restante.

## 2. Achados

```text
BUG-01 | P1 | Etapa de pedido em ajuste mostra "Falhou" e "Sem registros nesta etapa"
Onde      | produção, Solicitante, /solicitacoes (detalhe), #SOL-A949E1B7
Repro     | 1. abrir o pedido  2. expandir a etapa corrente  3. comparar com "5 registros"
Esperado  | "Aguardando ajuste", com o motivo, o autor e a data do último pedido de ajuste
Obtido    | "Falhou" e "Sem registros nesta etapa"; "5 registros" é o total da trilha
Evidência | código: request-execution.ts:8 (AJUSTE→'falha') e :18 (log só do passo);
          | requests.component.html:786 (conta a trilha inteira). Produção: QA, pendente.
Correção  | causa confirmada: estado 'ajuste', elo PEDIDO_AJUSTE ligado à etapa, contagens separadas
Aceite    | CA-51.1 a CA-51.6 (criterios-ajuste.md); controle #DEMO-SOL-05
Pitch     | contorno: mostrar o motivo no topo do detalhe e não expandir a etapa

BUG-02 | P1 | Detalhe do pedido sem stepper horizontal/empilhado
Onde      | código, /solicitacoes (detalhe)
Repro     | python -m pytest (test_alfa_ui_acceptance.py, CA-44.1)
Esperado / Obtido | trilho horizontal ≥ 768 px e empilhado abaixo / falha no pytest
Correção  | Codex, depois do BUG-01
Aceite    | CA-44.1 passa; CA-44.3 continua passando
Pitch     | contorno: apresentar em 1440 px

BUG-03 | P1 | "SHA-256" visível no editor de fluxo
Onde      | código, /alcadas (limits.component)
Esperado / Obtido | "trilha de auditoria protegida" / "SHA-256" (CA-46.6)
Correção  | trocar o texto; na Auditoria o termo continua só na verificação técnica
Aceite    | CA-46.6 passa
Pitch     | contorno: não abrir a área do editor que mostra o termo

BUG-04 | P2 | Pendências visuais agrupadas por tela
Onde      | requests, approvals, risks
Itens     | CA-40.1 a CA-40.3, CA-43.2 ("Limpar filtros"), CA-45.1 a CA-45.3
Correção  | Codex, agrupado por tela, depois dos P1
```

## 3. Base de testes

| Data | Comando | Resultado | Quem |
| :-- | :-- | :-- | :-- |
| 08/12/2026 | `python -m pytest -q --tb=no -rfs` | 12 falhas, 40 aprovados, 1 ignorado (CA-42.2, que precisa de navegador) | Claude/QA |
| 08/12/2026 | o mesmo comando, pelo Arquiteto | **Bloqueado**: "This PowerShell command contains multiple operations. The following part requires approval: python -m pytest -q --tb=no -rfs -p no:cacheprovider" | Claude/Arquiteto |
| — | `nx test web`, `web-e2e` | Bloqueado: depende do CI do PR | Codex, com ordem do usuário |

## 4. Histórico deste relatório

- **v0, 08/12/2026:**
    - CA-51 reservado.
    - BUG-01 a BUG-04 abertos.
    - Matriz montada.
    - Nenhuma linha de produção executada ainda.
