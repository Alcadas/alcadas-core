#!/usr/bin/env bash
# Smoke test da URL publicada — Gate do Checkpoint 3 (DoD).
#
# Confere, contra a produção, que:
#   1. a API está de pé                       GET  /api/healthz
#   2. a API fala com o Firestore             GET  /api/readyz
#   3. rota protegida recusa quem não logou   GET  /api/solicitacoes          → 401
#   4. o login no Firebase Auth funciona      POST accounts:signInWithPassword
#   5. a leitura autenticada funciona         GET  /api/solicitacoes?limit=1  → 200
#   6. (opcional) o frontend responde e o CORS libera a origem oficial
#
# Só faz leituras e chamadas avulsas, sem laços nem escrita: custa no máximo ~3 leituras do
# Firestore por execução (o /readyz saudável fica em cache por 60 s) — dentro do plano Spark.
#
# Uso (Git Bash, Linux ou macOS):
#   export SMOKE_API_URL=https://alcadas-core.onrender.com/api
#   export SMOKE_WEB_URL=https://alcadas-producao-f40ec.web.app
#   export SMOKE_EMAIL=<e-mail de um usuário de teste>
#   export SMOKE_PASSWORD='<senha>'
#   bash scripts/smoke-test.sh
#
# FIREBASE_API_KEY (chave Web pública) é opcional quando SMOKE_WEB_URL está definida: o script a
# lê de $SMOKE_WEB_URL/__/firebase/init.json, como o frontend faz.
# Sem SMOKE_WEB_URL, as checagens do frontend e do CORS são puladas.
# Senha e token nunca são impressos nem passados na linha de comando do curl.
# Sai com código 0 só quando TODAS as checagens passam.

set -uo pipefail

API="${SMOKE_API_URL:-}"
WEB="${SMOKE_WEB_URL:-}"
CHAVE="${FIREBASE_API_KEY:-}"
EMAIL="${SMOKE_EMAIL:-}"
SENHA="${SMOKE_PASSWORD:-}"
IDENTITY_URL="${SMOKE_IDENTITY_URL:-https://identitytoolkit.googleapis.com/v1}"

command -v curl >/dev/null || { echo "✖ curl não encontrado." >&2; exit 2; }

API="${API%/}"
WEB="${WEB%/}"

# Sem FIREBASE_API_KEY, usa a mesma chave pública que o frontend lê do Firebase Hosting.
if [ -z "$CHAVE" ] && [ -n "$WEB" ]; then
  CHAVE="$(curl -sS --max-time 30 "$WEB/__/firebase/init.json" 2>/dev/null | tr -d '\n\r ' \
    | sed -n 's/.*"apiKey":"\([^"]*\)".*/\1/p')"
fi

faltando=()
[ -n "$API" ]   || faltando+=(SMOKE_API_URL)
[ -n "$CHAVE" ] || faltando+=("FIREBASE_API_KEY (ou SMOKE_WEB_URL para buscá-la no Hosting)")
[ -n "$EMAIL" ] || faltando+=(SMOKE_EMAIL)
[ -n "$SENHA" ] || faltando+=(SMOKE_PASSWORD)
if [ "${#faltando[@]}" -gt 0 ]; then
  echo "✖ Variáveis obrigatórias ausentes: ${faltando[*]}" >&2
  echo "  Veja o cabeçalho de scripts/smoke-test.sh para o modo de uso." >&2
  exit 2
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

PASSOU=0
FALHOU=0
STATUS=000

# Valor de um cabeçalho da última resposta (nome sem diferenciar maiúsculas).
cabecalho() {
  tr -d '\r' <"$TMP/cab" | awk -v nome="$1" '
    tolower($0) ~ "^" tolower(nome) ":" { sub(/^[^:]*:[ \t]*/, ""); valor = $0 } END { print valor }'
}

ok()    { PASSOU=$((PASSOU + 1)); printf '  ✔ %s\n' "$1"; }
falha() {
  FALHOU=$((FALHOU + 1))
  printf '  ✖ %s (HTTP %s' "$1" "$STATUS"
  local rid
  rid="$(cabecalho x-request-id)"
  [ -n "$rid" ] && printf ', X-Request-Id %s' "$rid"
  printf ')\n'
  [ -s "$TMP/erro" ] && sed 's/^/      /' "$TMP/erro"
  return 0
}

# requisitar <timeout-s> <args do curl...>
# Define STATUS; guarda corpo em $TMP/corpo e cabeçalhos em $TMP/cab.
requisitar() {
  local tempo="$1"; shift
  : >"$TMP/corpo"; : >"$TMP/cab"; : >"$TMP/erro"
  STATUS="$(curl -sS --max-time "$tempo" -o "$TMP/corpo" -D "$TMP/cab" -w '%{http_code}' "$@" 2>"$TMP/erro")" \
    || STATUS=000
}

corpo_contem() { tr -d '\n\r ' <"$TMP/corpo" | grep -q "$1"; }

# Escapa \ e " para montar o JSON do login.
escapar_json() { local s="${1//\\/\\\\}"; printf '%s' "${s//\"/\\\"}"; }

echo "🔎 Smoke test — $API"
echo "   $(date -u '+%Y-%m-%dT%H:%M:%SZ')"

# 1. Liveness. O plano free do Render hiberna: a 1ª chamada pode levar ~1 min para acordar.
for tentativa in 1 2; do
  requisitar 90 "$API/healthz"
  [ "$STATUS" = 200 ] && break
  [ "$tentativa" = 1 ] && echo "  … /healthz não respondeu (HTTP $STATUS); tentando de novo"
done
if [ "$STATUS" = 200 ] && corpo_contem '"status":"ok"'; then
  commit="$(tr -d '\n\r ' <"$TMP/corpo" | sed -n 's/.*"commit":"\([^"]*\)".*/\1/p')"
  ok "/healthz respondeu ok${commit:+ (commit $commit)}"
else
  falha "/healthz"
fi

# 2. Readiness (Firestore).
requisitar 30 "$API/readyz"
if [ "$STATUS" = 200 ] && corpo_contem '"firestore":"ok"'; then
  ok "/readyz: Firestore acessível"
else
  falha "/readyz"
fi

# 3. Sem token a rota protegida tem de recusar (o guard barra antes de tocar no banco).
requisitar 30 "$API/solicitacoes?limit=1"
if [ "$STATUS" = 401 ]; then
  ok "/solicitacoes sem token → 401"
else
  falha "/solicitacoes sem token deveria dar 401"
fi

# 4. Login no Firebase Auth, igual ao frontend. A senha vai pelo stdin, não pela linha de comando.
# A chave Web costuma ter restrição de referrer no Google Cloud: enviamos o do frontend, como o navegador.
TOKEN=""
REFERER=()
[ -n "$WEB" ] && REFERER=(-H "Referer: $WEB/")
requisitar 30 -X POST -H 'Content-Type: application/json' "${REFERER[@]}" --data-binary @- \
  "$IDENTITY_URL/accounts:signInWithPassword?key=$CHAVE" \
  < <(printf '{"email":"%s","password":"%s","returnSecureToken":true}' \
        "$(escapar_json "$EMAIL")" "$(escapar_json "$SENHA")")
if [ "$STATUS" = 200 ]; then
  TOKEN="$(tr -d '\n\r ' <"$TMP/corpo" | sed -n 's/.*"idToken":"\([^"]*\)".*/\1/p')"
fi
if [ -n "$TOKEN" ]; then
  ok "login no Firebase Auth"
else
  motivo="$(tr -d '\n\r' <"$TMP/corpo" | sed -n 's/.*"message": *"\([^"]*\)".*/\1/p')"
  falha "login no Firebase Auth${motivo:+ — $motivo}"
fi

# 5. Leitura autenticada (1 item só, para poupar cota). O token também vai pelo stdin.
if [ -n "$TOKEN" ]; then
  requisitar 30 -H @- "$API/solicitacoes?limit=1" < <(printf 'Authorization: Bearer %s\n' "$TOKEN")
  if [ "$STATUS" = 200 ]; then
    ok "/solicitacoes autenticado → 200"
  else
    falha "/solicitacoes autenticado"
  fi
else
  STATUS=—; : >"$TMP/cab"; : >"$TMP/erro"
  falha "/solicitacoes autenticado (pulado: sem token)"
fi

# 6. Frontend publicado e CORS para a origem oficial.
if [ -n "$WEB" ]; then
  requisitar 30 "$WEB/"
  if [ "$STATUS" = 200 ]; then
    ok "frontend $WEB respondeu 200"
  else
    falha "frontend $WEB"
  fi

  requisitar 30 -H "Origin: $WEB" "$API/healthz"
  if [ "$(cabecalho access-control-allow-origin)" = "$WEB" ]; then
    ok "CORS libera a origem $WEB"
  else
    falha "CORS não devolveu Access-Control-Allow-Origin: $WEB"
  fi
else
  echo "  – frontend e CORS pulados (SMOKE_WEB_URL não definida)"
fi

TOTAL=$((PASSOU + FALHOU))
echo
if [ "$FALHOU" -eq 0 ]; then
  echo "✅ $PASSOU/$TOTAL checagens passaram."
  exit 0
fi
echo "❌ $FALHOU de $TOTAL checagens falharam."
exit 1
