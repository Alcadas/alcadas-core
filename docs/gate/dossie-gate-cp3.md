# Dossiê de Evidências — Gate do Checkpoint 3

> **Rastreabilidade:** Issue #57 (`Alcadas/alcadas-core`), Épico #60, Gate Checkpoint 3, DoD
> **Responsável:** _preencher_
> **Data de apuração:** _dd/mm/aaaa_

| Critério de aceite da #57 | Situação | Evidência |
| :--- | :---: | :--- |
| Smoke test passa 100% contra a produção | ✅ | [Seção 2](#2-smoke-test-da-producao) |
| Jornada externa concluída sem erro de CORS nem dependência de ambiente local | ⏳ | [Seção 3](#3-ensaio-com-usuario-externo) |
| Dossiê registrado e acessível para conferência | ⏳ | Este documento |

---

## 1. URLs públicas e CI

| Item | Link |
| :--- | :--- |
| Frontend (Firebase Hosting) | https://alcadas-producao-f40ec.web.app |
| API (Render) | https://alcadas-core.onrender.com/api |
| Liveness | https://alcadas-core.onrender.com/api/healthz |
| Readiness | https://alcadas-core.onrender.com/api/readyz |
| Último CI verde na `main` | _colar o link da execução em Actions_ |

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
| Data | _dd/mm/aaaa_ |
| Participante | _pessoa externa à equipe (nome ou papel)_ |
| Máquina | Computador próprio do participante, sem o projeto instalado |
| Acesso | Somente a URL pública do frontend |
| Gravação | _link do vídeo_ |

| # | Passo | Resultado | Evidência |
| :-: | :--- | :---: | :--- |
| 1 | Login como Solicitante | _✅/❌_ | — |
| 2 | Criação de solicitação (valor: _R$ …_) | _✅/❌_ | ![Solicitação criada](assets/ensaio-1-solicitacao-criada.png) |
| 3 | Login como Gerente e decisão (_aprovar/rejeitar_) | _✅/❌_ | ![Decisão do aprovador](assets/ensaio-2-decisao.png) |
| 4 | Solicitante confirma a mudança de status | _✅/❌_ | ![Status final](assets/ensaio-3-status-final.png) |
| 5 | Console do navegador sem erros de CORS | _✅/❌_ | ![Console sem erros](assets/ensaio-4-console.png) |

**Observações do ensaio:** _dificuldades, lentidão na 1ª chamada (hibernação do Render), sugestões do participante._

---

## 4. FinOps — Plano Custo Zero

Gasto acumulado: **US$ 0,00**, sem forma de pagamento cadastrada em nenhum serviço (ADR-011).
Detalhamento em [relatorio-gastos-cp4.md](../finops/relatorio-gastos-cp4.md).

| Serviço | Plano | Evidência |
| :--- | :--- | :--- |
| Firebase (Hosting, Auth, Firestore) | Spark | ![Firebase Spark](assets/finops-firebase-spark.png) |
| Render | Free | ![Render billing](assets/finops-render-billing.png) |
| GitHub Actions | Free | ![GitHub billing](assets/finops-github-billing.png) |
