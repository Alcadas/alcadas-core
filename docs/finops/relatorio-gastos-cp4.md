# Relatório FinOps e Controle de Gastos — Checkpoint 4 (Estabilização)

> **Rastreabilidade:** Issue #130 (`Alcadas/alcadas-core`), ADR-011 (Plano Custo Zero), Gate 4 (Operação e Custo)  
> **Responsáveis:** DevOps & Tech Lead  
> **Data de Apuração:** Novembro de 2026  
> **Gasto Real Acumulado (CP1 → CP4):** **US$ 0,00**

---

## 1. Sumário Executivo

Ao longo dos Checkpoints 1, 2, 3 e 4, toda a infraestrutura de nuvem, monitoramento e CI/CD da plataforma Alçadas operou integralmente sob a **ADR-011 (Plano Custo Zero)**, sem cartão de crédito cadastrado em nenhum provedor e mantendo **US$ 0,00** de gasto acumulado — muito abaixo das metas de orçamento do programa (US$ 5 no CP2, US$ 12 no CP3 e gatilho de contenção de US$ 40 no CP4).

---

## 2. Auditoria de Consumo Real vs. Limites Gratuitos (CP4)

| Serviço / Provedor | Plano Atual | Consumo Medido / Estimado | Limite Gratuito (Free Tier) | Uso da Cota | Custo Real (US$) |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **Firebase Hosting** (`alcadas-producao-f40ec`) | Spark (Free) | ~35 MB de build SPA + canais de preview com TTL de `7d` | 10 GB storage / 360 MB/dia transfer | < 1% | **US$ 0,00** |
| **Firebase Authentication** | Spark (Free) | < 20 contas ativas (seed + homologação) | 50.000 MAU/mês | < 0,1% | **US$ 0,00** |
| **Cloud Firestore** | Spark (Free) | ~24 leituras/dia (`/api/readyz` a cada 1h com cache 60s) + uso operacional (< 500 leituras/dia) | 50.000 leituras/dia · 20.000 escritas/dia · 1 GiB | < 1% | **US$ 0,00** |
| **Render Web Service** (`alcadas-core`) | Free | 1 serviço único com *spin-down* após 15 min (~192h/mês com monitor a cada 1h) | 750 horas/mês compartilhadas | ~25,6% | **US$ 0,00** |
| **UptimeRobot** | Free | 1 monitor HTTP(s) em `/api/readyz` (intervalo 1h, timeout 60s) | 50 monitores gratuitos | 2% | **US$ 0,00** |
| **GitHub Actions** | Free (repositório público) | CI paralelo + previews + deploy prod + smoke | Ilimitado para repositórios públicos | N/A | **US$ 0,00** |
| **Total Acumulado** | — | — | — | — | **US$ 0,00** |

### Otimizações FinOps Implementadas
1. **Cache no `/api/readyz` (`READYZ_CACHE_TTL_MS=60000`):** evita rajadas de leituras no Firestore durante checagens de prontidão.
2. **Intervalo de 1 hora no UptimeRobot:** permite o *spin-down* automático do Render Free após 15 min de ociosidade, reduzindo o consumo mensal de ~744h para **~192h/mês** (folga de ~558h na franquia gratuita) e para apenas **24 leituras/dia** no Firestore.
3. **Expiração automática em canais de preview (`expires: 7d`):** impede acúmulo de artefatos antigos no Firebase Hosting.
4. **Backup manual via Admin SDK (`npm run firestore:export`):** elimina necessidade de upgrade para plano Blaze apenas para exportação do Firestore.
5. **Consultas paginadas e sem listeners globais ilimitados:** mantém leituras controladas sob uso concorrente.

---

## 3. Protocolo de Contenção de Custos (Gatilho US$ 40 — Gate 4)

Embora o projeto opere com custo zero (US$ 0,00), o plano de governança define ações obrigatórias caso o ambiente venha a migrar para um plano pago (Firebase Blaze / Cloud Run / Render Starter) e atinja alertas de orçamento:

| Gatilho Orçamentário | Nível de Alerta | Ações Obrigatórias de Contenção | Responsável |
| :--- | :---: | :--- | :--- |
| **50% do teto (US$ 20)** | Atenção | Auditar relatórios de faturamento (GCP Billing / Render Usage), identificar coleções com excesso de leituras/escritas e revisar índices compostos. | DevOps |
| **80% do teto (US$ 32)** | Alerta Crítico | Limitar concorrência e escalonamento (`min-instances=0`, reduzir `max-instances`), aumentar TTL de cache de leitura e suspender deploys de preview não essenciais. | DevOps + Tech Lead |
| **100% / Gatilho US$ 40** | **Contenção Imediata** | 1. **Reduzir instâncias** da API para `min-instances=0` e `max-instances=1` (ou reverter para tier gratuito).<br>2. **Pausar Scheduler / Monitoramento externo** (pausar UptimeRobot / Cloud Scheduler para permitir hibernação imediata).<br>3. **Desligar recursos não críticos** (remover canais temporários de preview, desativar jobs agendados e ambientes auxiliares de homologação).<br>4. Registrar incidente e causa raiz em `docs/finops/estouro-cp4.md`. | DevOps + Tech Lead + PO |

---

## 4. Referências
- [Relatório FinOps CP2](./relatorio-gastos-cp2.md)
- [Monitoramento UptimeRobot e Análise FinOps (750h)](../cloud/monitoramento-uptime-rollback.md)
- [Exportação Manual do Firestore (Plano Spark)](../cloud/backup-firestore-spark.md)
