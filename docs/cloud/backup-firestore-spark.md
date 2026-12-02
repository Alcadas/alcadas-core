# Exportação Manual do Cloud Firestore — Plano Spark (Issue #130)

Este documento descreve o procedimento reproduzível de **exportação manual (backup lógico)** do Cloud Firestore na plataforma Alçadas, atendendo ao requisito de **Operação e Custo** do **Checkpoint 4 (Qualidade e Estabilização)** sob a política de **Custo Zero (ADR-011)**.

---

## 1. Por que usar Exportação via Admin SDK no Plano Spark?

O comando nativo gerenciado `gcloud firestore export gs://<bucket>` exige um bucket do Cloud Storage vinculado a uma conta de faturamento ativa (**plano Blaze**). Como o projeto opera estritamente no **plano Spark (sem cartão de crédito — ADR-011)**, a exportação manual é realizada de forma segura e reproduzível através do script [`scripts/export-firestore.ts`](../../scripts/export-firestore.ts) utilizando o **Firebase Admin SDK**:

- Percorre recursivamente todas as coleções raiz e subcoleções (`tenants`, `requests`, `audit_blocks`, `approval_tiers`, `cost_centers`, `workflows`, etc.).
- Serializa todos os documentos com chaves ordenadas e timestamps em ISO-8601 UTC.
- Grava o snapshot na pasta local `backups/` (**ignorada pelo `.gitignore`** para evitar qualquer vazamento de dados no Git — `RNF09`).
- Gera automaticamente um arquivo auxiliar `.sha256` para verificação criptográfica de integridade do backup.

---

## 2. Como Executar

### 2.1. Contra Produção (`alcadas-producao-f40ec`)

```bash
FIREBASE_PROJECT_ID=alcadas-producao-f40ec \
FIREBASE_SERVICE_ACCOUNT_JSON='<json da conta de serviço, puro ou base64>' \
npm run firestore:export
```

### 2.2. Ensaio Local com Emuladores Firebase (Sem Credenciais)

```bash
npx firebase-tools emulators:exec --project demo-alcadas \
  "npm run seed && npm run firestore:export"
```

---

## 3. Verificação de Integridade do Snapshot

Após a geração do arquivo em `backups/firestore-export-<projeto>-<timestamp>.json`, valide o checksum SHA-256:

```bash
sha256sum -c backups/firestore-export-*.json.sha256
# Saída esperada: firestore-export-<projeto>-<timestamp>.json: OK
```

---

## 4. Segurança e Privacidade (`RNF09`)

1. **Nunca versionar backups:** a pasta `backups/` está bloqueada no `.gitignore` e a esteira CI bloqueia segredos via Gitleaks.
2. **Logs higienizados:** o script imprime exclusivamente metadados agregados (nome do projeto, quantidade de coleções, quantidade de documentos, duração e hash SHA-256) — nenhum dado pessoal ou conteúdo de documento vai para o stdout.
3. **Armazenamento seguro:** caso o snapshot precise ser retido fora da máquina do operador, armazene-o criptografado em mídia/cofre restrito da equipe e elimine cópias temporárias após uso.
