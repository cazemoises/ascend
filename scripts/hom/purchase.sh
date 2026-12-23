#!/usr/bin/env bash
# Buys a course for real in the payment provider's sandbox: opens the invoice,
# simulates the payment there, and checks that access follows it, through the
# refund and the cancellation. No money and no real person involved.
#
#   ASAAS_API_KEY=<sandbox key> scripts/hom/purchase.sh
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
if [ -z "${ASAAS_API_KEY:-}" ]; then
  echo "::warning::no sandbox key (ASAAS_API_KEY_HOM); the purchase was not tested"
  exit 0
fi
# shellcheck source=scripts/hom/env.sh
. scripts/hom/env.sh
export COMPOSE_IGNORE_ORPHANS=1
command -v jq >/dev/null || jq() { docker run -i --rm ghcr.io/jqlang/jq:1.7.1 "$@"; }

API="http://127.0.0.1:$ASCEND_PORT/ascend/api/v1/courses/teste-assinatura"
BANK=https://api-sandbox.asaas.com/v3
who="compra-$(date +%s)@example.com"

app() { # method path [body]
  curl -sS -m 40 -X "$1" -b "ascend_as=${who/@/%40}" -H 'Content-Type: application/json' ${3:+-d "$3"} "$API$2"
}
bank() { # method path: the key goes through a file descriptor, not the process list
  curl -sS -m 40 -X "$1" -H @<(printf 'access_token: %s' "$ASAAS_API_KEY") -H 'User-Agent: ascend-hom' \
    -H 'Content-Type: application/json' ${3:+-d "$3"} "$BANK$2"
}
db() { docker compose exec -T postgres psql -qXAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"; }
fail() { echo "::error::$*"; exit 1; }
opens() { # true|false: whether the course is open within half a minute
  for _ in $(seq 6); do
    app GET /purchase >/dev/null
    [ "$(app GET '' | jq .open)" = "$1" ] && return 0
    sleep 5
  done
  return 1
}

ref=
clean() {
  [ -z "$ref" ] || bank DELETE "/subscriptions/$ref" >/dev/null || true
  db "DELETE FROM class_members WHERE email = '$who'; DELETE FROM users WHERE email = '$who'" || true
}
trap clean EXIT

# The sample CPF used in documentation: valid digits, nobody in particular.
bought=$(app POST /purchase '{"name":"Pessoa de Teste","cpf":"529.982.247-25"}')
jq -e '.invoice_url | startswith("https://")' <<<"$bought" >/dev/null || fail "no invoice: $(jq -r '.error // .' <<<"$bought")"
echo "ok    invoice opened"
opens_now=$(app GET '' | jq .open)
[ "$opens_now" = false ] || fail "open before paying"
echo "ok    closed until paid"

ref=$(db "SELECT p.provider_ref FROM purchases p JOIN users u ON u.id = p.user_id WHERE u.email = '$who'")
charge=$(bank GET "/subscriptions/$ref/payments" | jq -r '.data[0].id')
paid=$(bank POST "/sandbox/payment/$charge/confirm" '{}')
jq -e '.id' <<<"$paid" >/dev/null || fail "the sandbox didn't confirm the payment: $(jq -c '.errors // .' <<<"$paid")"
opens true || fail "paid and still closed: $(app GET /purchase | jq -c 'del(.invoice_url)')"
echo "ok    opens after paying, until $(app GET /purchase | jq -r .paid_until)"

refund=$(bank POST "/payments/$charge/refund" '{}')
if jq -e '.id' <<<"$refund" >/dev/null; then
  # The rounds look at an active purchase every few hours; ask now instead.
  db "UPDATE purchases SET synced_at = now() - interval '1 day', invoice_url = 'x' WHERE provider_ref = '$ref'"
  opens false || fail "refunded and still open"
  echo "ok    refund closes"
else
  echo "::warning::refund not tested, the sandbox refused it: $(jq -c '[.errors[]?.code]' <<<"$refund")"
fi

[ "$(app DELETE /purchase | wc -c)" = 0 ] || fail "could not cancel"
[ "$(bank GET "/subscriptions/$ref" | jq '.deleted == true or .status == "INACTIVE" or .errors != null')" = true ] || fail "cancelled here, still charging there"
echo "ok    cancelling stops the charges there"
