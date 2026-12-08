# Regressões da timeline de execução e da vistoria do pitch

Branch de destino `develop`

## 📌 Tipo de Mudança

- [ ] Nova funcionalidade (`feat`)
- [ ] Correção de bug (`fix`)
- [ ] Documentação (`docs`)
- [ ] Refatoração ou ajuste técnico (`refactor` / `chore`)
- [x] Testes automatizados (`test`)
- [ ] Ajuste de CI/CD (`ci`)

## 📝 Descrição das Alterações

Specs Jest cobrem o ajuste na etapa de decisão, a justificativa da rejeição, o controle aprovado e as contagens do histórico e da etapa. A cobertura inclui a presença do stepper no detalhe, as regras de layout até 767 px, a terminologia da trilha protegida e a recuperação da lista de Riscos após limpar os filtros.

O stepper e a timeline usam **Aguardando ajuste**. A timeline expõe `data-estado="ajuste"` e tem cobertura local para esse estado, para o último ajuste e para a separação das contagens.

O SCSS de Solicitações passou no limite de 46.080 bytes do CA-45.1. Os resultados locais da retomada estão em [Execução de QA](../docs/vistoria/qa-execucao.md#retomada-local-em-08122026).

## 🔗 Issues e Requisitos Relacionados

- BUG-01 a BUG-04. Número de issue GitHub a vincular quando identificado.
- CA-51.1 a CA-51.6, CA-44.1, CA-46.6, CA-40.1 e CA-45.1.

## 🧪 Como Testar?

1. Na raiz do workspace, o Claude/QA roda `python -m pytest` antes e depois e compara os nomes das falhas com a base reportada de 12 falhas, 40 aprovações e 1 ignorado.
2. O CI do PR executa Jest e Playwright. Anexar o link da execução verde conforme CA-51.6.
3. O Claude/QA confere em produção, em leitura, o histórico e a etapa de `#SOL-A949E1B7` contra a Auditoria. Usar `#DEMO-SOL-06` para a recusa e `#DEMO-SOL-05` para o controle aprovado.
4. Validar o stepper em 767 px e 768 px e conferir a cor da etapa em ajuste na resolução do pitch. Repetir o roteiro de contorno com sessões limpas e na configuração da apresentação.

## 📸 Capturas de Tela / Logs (Se aplicável)

- Aceites estáticos locais via `unittest` — 51 aprovados e um ignorado.
- CI verde — pendente de autorização para push e abertura do PR.
- Evidências da vistoria em produção — pendentes.

---

## ✅ Definition of Done

**Autor**

- [ ] Branch e commits no padrão do projeto.
- [ ] `npm run lint`, `npm run test` e `npm run build` passaram localmente.
- [x] Testes novos ligados aos critérios de aceite citados nos nomes.
- [ ] Nenhum segredo no código ou no histórico do PR. Conferir o diff e o histórico finais.
- [ ] Logs sem dados pessoais (RNF09). N/A para esta entrega de specs.
- [ ] Telas tratam carregamento, vazio, erro com **Tentar novamente** e sucesso (RNF08). N/A para esta entrega de specs.
- [ ] Rotas novas ou alteradas refletem o contrato OpenAPI. N/A para esta entrega de specs.
- [ ] Serviços novos obedecem ADR e Plano Custo Zero. N/A para esta entrega de specs.

**Revisor**

- [ ] Conferiu cobertura da regra alterada e CI verde.
- [ ] Conferiu isolamento de tenant e papel nas rotas tocadas. N/A para esta entrega de specs.
