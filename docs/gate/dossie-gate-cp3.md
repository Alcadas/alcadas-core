# Dossiê de Evidências — Gate do Checkpoint 3

> **Rastreabilidade:** Issue #57 (`Alcadas/alcadas-core`), Épico #60, Gate Checkpoint 3, DoD
> **Responsável:** leticiadsp
> **Data de apuração:** 02/12/2026

| Critério de aceite da #57 | Situação | Evidência |
| :--- | :---: | :--- |
| Smoke test passa 100% contra a produção | ✅ | [Seção 2](#2-smoke-test-da-producao) |
| Jornada externa concluída sem erro de CORS nem dependência de ambiente local | ✅ | [Seção 3](#3-ensaio-com-usuario-externo) |
| Dossiê registrado e acessível para conferência | ✅ | Este documento |

---

## 1. URLs públicas e CI

| Item | Link |
| :--- | :--- |
| Frontend (Firebase Hosting) | https://alcadas-producao-f40ec.web.app |
| API (Render) | https://alcadas-core.onrender.com/api |
| Liveness | https://alcadas-core.onrender.com/api/healthz |
| Readiness | https://alcadas-core.onrender.com/api/readyz |
| Último CI verde na `main` | https://github.com/Alcadas/alcadas-core/actions/runs/45106465542 (execução #149, commit `0928e68`) |

O CI verde usado é o do commit `0928e68`, o mesmo que a API de produção informa no `/healthz` (ver smoke test abaixo).
A execução mais recente da `main` (#208, commit `f7432ad`, merge do PR #149 em 02/12/2026) **falhou** e não é a versão
publicada.

---

## 2. Smoke test da produção

Script: [`scripts/smoke-test.sh`](../../scripts/smoke-test.sh) · modo de uso em
[api-producao-cp3.md](../cloud/api-producao-cp3.md#smoke-test-da-url-publicada-gate-do-checkpoint-3).

Execução em 02/12/2026 (commit da API `0928e68`):

```text
✔ /healthz respondeu ok (commit 0928e681b1762bb12cb1ba9789c26a68946b3ad6)
✔ /readyz: Firestore acessível
✔ /solicitacoes sem token → 401
✔ login no Firebase Auth
✔ /solicitacoes autenticado → 200
✔ frontend https://alcadas-producao-f40ec.web.app respondeu 200
✔ CORS libera a origem https://alcadas-producao-f40ec.web.app

✅ 7/7 checagens passaram.
```

![Smoke test 7/7](assets/smoke-test-7de7.png)

---

## 3. Ensaio com usuário externo

| Item | Registro |
| :--- | :--- |
| Data | 02/12/2026 |
| Participante | Familiar de uma integrante da equipe, sem vínculo com o projeto |
| Máquina | Computador próprio do participante, sem o projeto instalado |
| Acesso | Somente a URL pública do frontend |
| Evidência | Capturas de tela (a issue aceita vídeo **ou** capturas) |

Solicitação usada no ensaio: **#SOL-85507622**, Material de Escritório, R$ 1.500,00.

| # | Passo | Resultado | Evidência |
| :-: | :--- | :---: | :--- |
| 1 | Login como Solicitante (`solicitante@startop.com.br`) | ✅ | — |
| 2 | Criação da solicitação (R$ 1.500,00) → status **Em análise** | ✅ | ![Solicitação criada](assets/ensaio-1-solicitacao-criada.jpg) |
| 3 | Login como Diretor (`diretor@startop.com.br`) e **rejeição** com motivo | ✅ | ![Motivo da recusa](assets/ensaio-2-recusa-motivo.jpg) ![Decisão registrada](assets/ensaio-2-decisao.jpg) |
| 4 | Solicitante vê o status **Rejeitada** e o evento "Rejeição" na trilha de auditoria | ✅ | ![Status final](assets/ensaio-3-status-final.jpg) |
| 5 | Console do navegador sem erros de CORS | ✅ | ![Console](assets/ensaio-4-console.jpg) |

**Observações do ensaio**

- **Console:** nenhum erro de CORS. Os itens que aparecem não são CORS:
  - `GET /api/saas/tenants 403`: a tela chama uma rota restrita a `SUPER_USER` para qualquer usuário. É um problema conhecido da interface e não afeta a jornada.
  - `POST identitytoolkit…signInWithPassword 400`: uma tentativa de login com senha incorreta (resposta do Firebase Auth, não da API).
  - Avisos `aria-hidden`: são alertas de acessibilidade do painel lateral, não erros.
- **Aprovador usado:** o Diretor, e não o Gerente. Toda solicitação nova começa esperando o Coordenador (N1), e a produção não tem usuário N1 no seed. Por isso a solicitação não aparece na fila do Gerente (N2). O papel `DIRETOR_CFO` decide em qualquer etapa.
- **Valor:** a categoria Material de Escritório tem teto de R$ 2.000,00 no fluxo "Despesas e Insumos Operacionais". Um primeiro teste com R$ 5.000,00 foi devolvido automaticamente para ajuste pelo motor de regras, o que é o comportamento esperado.
- **Primeira chamada:** a API foi acordada antes do ensaio (`/api/healthz`), porque o Render gratuito hiberna após inatividade.

---

## 4. FinOps — Plano Custo Zero

Gasto acumulado: **US$ 0,00**, sem forma de pagamento cadastrada em nenhum serviço (ADR-011).

O registro de custos por serviço (Firebase Hosting, Auth e Firestore no plano Spark, Render Free,
UptimeRobot Free e GitHub Actions Free) está no relatório do time:
[relatorio-gastos-cp4.md](../finops/relatorio-gastos-cp4.md).
