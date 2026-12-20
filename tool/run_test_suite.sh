#!/usr/bin/env bash
# Run the GOKEYA browser/API test suites one at a time.
#
# WHY THIS EXISTS
#   Several suites spawn a headless Chromium on a fixed debugging port and do
#   not always reap it on exit. Running the whole suite back-to-back in one
#   shell can leave 10+ Chromium processes alive, exhaust the 3.8 GB of RAM on
#   this device and collide on the fixed ports (9333, 9555, 9575, …). The
#   symptom is a cascade of "Chromium did not start" / "ECONNREFUSED" /
#   "fetch failed" failures that have nothing to do with the application.
#
#   This runner executes each suite in isolation and reclaims the Chromium
#   processes it leaves behind. Failures still need diagnosis: resource/network
#   problems can persist, and a later retry is not a clean first-attempt pass.
#
# Usage
#   tool/run_test_suite.sh                 # run every suite
#   tool/run_test_suite.sh test_web_login  # run one suite
#   GOKEYA_DELIVERY_FIXTURE=/private/fixture.json tool/run_test_suite.sh test_delivery_journey_staging
#     Explicit opt-in only, after guarded setup; operator MUST clean up afterward.
#     Invoke under: flock -x /tmp/opencode/gokeya-human-test.lock ... so only
#     the owning process holds the serialized browser lock for this suite.
#
# Prerequisites
#   python3 tool/prepare_test_sessions.py
#   cd web && node dev-server.mjs
#   cd merchant-dashboard && node dev-server.mjs
#
# NOTE ON FIXTURES
#   tool/test_all_accounts.mjs is not idempotent. Apply
#   supabase/tests/reset_audit_fixtures.sql on staging before and after it.
#   test_product_discovery seeds and removes its own review fixture.
#   test_voucher_flow creates its own vouchers through the merchant session
#   and removes them again. Its "voucher belonging to another store" case
#   needs the staging-only second store, whose id is passed in below; the
#   case is reported as SKIPPED (never PASS) when it is not available.
set -u

cd "$(dirname "$0")/.." || exit 1

ALL_SUITES=(
  website_smoke_test
  test_web_login
  test_mobile_menu
  test_portals_carousel
  test_home_ux
  test_carousel_human
  test_guest_to_account
  test_reviews_ui
  test_merchant_flow
  test_portal_ui_actions
  test_responsive_human
  test_gokeya_brand_check
  test_human_browse
  test_auth_flows
  test_auth_access_control
  test_product_discovery
  test_voucher_flow
  test_site_navigation
  test_portal_back_navigation
  test_human_payment_journey
  test_human_portal_audit
  test_courier_browser
  test_commission_browser
  test_portal_join_browser
  test_storefront_ui_browser
)

if [ "$#" -gt 0 ]; then
  SUITES=("$@")
else
  SUITES=("${ALL_SUITES[@]}")
fi

LOG_DIR="${GOKEYA_TEST_LOG_DIR:-/tmp/opencode}"
mkdir -p "$LOG_DIR" || exit 1

# Generated journey manifest/inventory check. Reads only reviewed fields and
# artifact names; never prints private credentials or applies any SQL/Auth op.
journey_preflight() {
  local manifest="${GOKEYA_DELIVERY_FIXTURE:-}"
  if [ -z "$manifest" ] || [ ! -f "$manifest" ] || [ -L "$manifest" ]; then
    echo 'ERROR: reviewed GOKEYA_DELIVERY_FIXTURE manifest is missing or symlinked.'
    return 1
  fi
  python3 - "$manifest" <<'PY'
import json
import pathlib
import sys
path = pathlib.Path(sys.argv[1])
manifest = json.loads(path.read_text())
expected = 'https://ychrpqszowkdaywtfmca.supabase.co'
if manifest.get('projectUrl') != expected or manifest.get('syntheticEvidenceOnly') is not True:
    raise SystemExit('ERROR: journey fixture target/synthetic contract mismatch')
ids = manifest.get('ids') or {}
required = ('order', 'cancel_order', 'race_order', 'courier', 'store', 'admin')
if any(not ids.get(name) for name in required):
    raise SystemExit('ERROR: journey fixture inventory incomplete')
for name in ('setup.sql', 'detach.sql', 'cleanup.sql', 'expiry-prerequisite.sql'):
    artifact = path.parent / name
    if not artifact.is_file() or artifact.is_symlink():
        raise SystemExit('ERROR: missing or symlinked generated artifact ' + name)
PY
}

# Validate every target before any server, credential or fixture action. A
# misspelled/path-like suite must not perform prerequisites and then run code.
for suite in "${SUITES[@]}"; do
  if [[ ! "$suite" =~ ^[a-z][a-z0-9_]*$ ]] || [ ! -f "tool/${suite}.mjs" ]; then
    echo "ERROR: unknown or unsafe suite name. No tests started."
    exit 1
  fi
  if compgen -G "$LOG_DIR/${suite}*.log" >/dev/null; then
    echo "ERROR: existing logs for $suite; use a new GOKEYA_TEST_LOG_DIR to preserve evidence."
    exit 1
  fi
  # The staging journey has its own generated manifest and must be validated
  # before any server, credential, session or fixture side effect. It NEVER
  # uses shared session preparation or unrelated seeders/resets.
  if [ "$suite" = "test_delivery_journey_staging" ]; then
    journey_preflight || exit 1
  fi
done

# Staging-only id of the second store used by the "voucher from another store"
# case in tool/test_voucher_flow.mjs.
export GOKEYA_VOUCHER_OTHER_MERCHANT_ID="${GOKEYA_VOUCHER_OTHER_MERCHANT_ID:-77777777-7777-4777-8777-777777777777}"

WEB_URL="http://127.0.0.1:8788"
MERCHANT_URL="http://127.0.0.1:8789"

# A detached server must not inherit flock's descriptor. setsid/nohup alone
# preserve it, which can leave every later browser run waiting forever after
# this runner exits. Python is already required for session preparation.
start_server() {
  local directory="$1" log="$2"
  python3 - "$directory" "$log" <<'PY'
import subprocess
import sys

with open(sys.argv[2], 'ab', buffering=0) as output:
    subprocess.Popen(
        ['node', 'dev-server.mjs'],
        cwd=sys.argv[1],
        stdin=subprocess.DEVNULL,
        stdout=output,
        stderr=subprocess.STDOUT,
        start_new_session=True,
        close_fds=True,
    )
PY
}

# The dev servers can be killed by the OS under memory pressure, and DNS can
# fail transiently on a saturated device. Make sure both are up before each
# suite and give the network a moment to settle.
ensure_servers() {
  local web_ok=0 merchant_ok=0
  curl -fsS -o /dev/null --max-time 5 "$WEB_URL" >/dev/null 2>&1 && web_ok=1
  curl -fsS -o /dev/null --max-time 5 "$MERCHANT_URL" >/dev/null 2>&1 && merchant_ok=1

  if [ "$web_ok" -eq 0 ]; then
    start_server web "$LOG_DIR/paxi-web.log" >/dev/null 2>&1
  fi
  if [ "$merchant_ok" -eq 0 ]; then
    start_server merchant-dashboard "$LOG_DIR/paxi-merchant.log" >/dev/null 2>&1
  fi

  # The device has 3.8 GB of RAM under heavy swap, and the development
  # servers import a fifty-file module graph. On a saturated machine the
  # server can need well over the old twenty-second window to answer its
  # first request, which used to be reported as an application failure.
  for _ in $(seq 1 30); do
    curl -fsS -o /dev/null --max-time 5 "$WEB_URL" >/dev/null 2>&1 && \
    curl -fsS -o /dev/null --max-time 5 "$MERCHANT_URL" >/dev/null 2>&1 && return 0
    sleep 2
  done
  echo "WARNING: a dev server did not come up; the next suite may fail for that reason."
  return 1
}

# A saturated device also fails to resolve the staging host for a few
# seconds at a time (EAI_AGAIN). Resolving it before a suite keeps a
# transient resolver failure out of the result.
settle_network() {
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if getent hosts ychrpqszowkdaywtfmca.supabase.co >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "WARNING: the staging host did not resolve; the next suite may fail for that reason."
  return 1
}

# Name resolution is not enough: the resolver can answer while the route to
# the host is still failing. This asks the staging API itself, with the
# public key, until it answers. A suite that runs while the network is
# unreachable fails for a transport reason, not an application reason.
wait_for_staging() {
  local url="https://ychrpqszowkdaywtfmca.supabase.co/rest/v1/rpc/search_public_catalog"
  local key=""
  if [ -f web/.dev.vars ]; then
    key=$(grep '^SUPABASE_ANON_KEY=' web/.dev.vars | head -1 | cut -d= -f2- | tr -d '"'"'"'')
  fi
  for _ in $(seq 1 20); do
    if [ -n "$key" ] && curl -fsS --max-time 8 -o /dev/null \
        -X POST "$url" \
        -H "apikey: $key" -H "Authorization: Bearer $key" \
        -H "Content-Type: application/json" \
        -d '{"p_limit":1}'; then
      return 0
    fi
    sleep 3
  done
  echo "WARNING: the staging API did not answer; the next suite may fail for that reason."
  return 1
}

# The admin AAL2 session minted by the MFA challenge has a short lifetime, and a
# full run can easily outlive it ("JWT expired"). Refresh the staging sessions
# before every suite that talks to the live API.
refresh_sessions() {
  local log="$1"
  python3 tool/prepare_test_sessions.py >"$log" 2>&1 || {
    echo "ERROR: could not refresh staging sessions (see $log)"
    return 1
  }
  return 0
}

# The courier contract suite intercepts every remote request and uses only a
# synthetic session. It must not acquire real credentials or depend on staging.
requires_staging() {
  case "$1" in
    test_courier_browser|test_commission_browser|test_auth_transport_browser|test_portal_join_browser|test_storefront_ui_browser|test_passkey_browser) return 1 ;;
    *) return 0 ;;
  esac
}

# These inspected suites never read the shared real-role session fixture.
# Do not acquire unrelated merchant/admin sessions (or enroll MFA) for them.
requires_sessions() {
  case "$1" in
    test_web_login|test_human_browse|test_courier_browser|test_commission_browser|test_auth_transport_browser|test_portal_join_browser|test_storefront_ui_browser|test_passkey_browser|test_delivery_journey_staging) return 1 ;;
    *) return 0 ;;
  esac
}

check_staging_target() {
  local expected='https://ychrpqszowkdaywtfmca.supabase.co'
  local configured file
  if [ "${GOKEYA_SUPABASE_URL:-$expected}" != "$expected" ]; then
    echo 'ERROR: refusing a non-staging Supabase override.'
    return 1
  fi
  for file in web/.dev.vars merchant-dashboard/.dev.vars; do
    configured=$(grep '^SUPABASE_URL=' "$file" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'"'"'')
    if [ "$configured" != "$expected" ]; then
      echo "ERROR: staging SUPABASE_URL is missing or mismatched in $file."
      return 1
    fi
  done
}

suite_prerequisites() {
  local suite="$1" session_log="$2"
  if requires_staging "$suite"; then check_staging_target || return 1; fi
  # The journey uses its own generated fixture and real UI logins. No shared
  # prepare_test_sessions.py, no provider probe, no unrelated seeder/reset.
  if [ "$suite" = "test_delivery_journey_staging" ]; then
    journey_preflight || return 1
    ensure_servers || return 1
    return 0
  fi
  ensure_servers || return 1
  if requires_staging "$suite"; then
    settle_network || return 1
    wait_for_staging || return 1
    if requires_sessions "$suite"; then refresh_sessions "$session_log" || return 1; fi
  fi
}

# A suite can fail for reasons that have nothing to do with the application:
# a transient DNS error (EAI_AGAIN), a stale keep-alive socket, or a headless
# Chromium that needs longer than the suite's patience window to load the
# 51-file module graph on a saturated device (3.8 GB RAM, swap in use, a
# volume that is 100% full). The measured app start-up time on this device
# varies between 3 and 8 seconds, and can exceed the window under load.
#
# Only the inspected read-only browse suite is automatically replayable.
# Unknown/mutating suites (including Auth grants) get one attempt: a timeout
# does not prove a mutation failed. Keep every attempt and report later passes
# explicitly; a retry does not diagnose or repair a transport/product defect.
SUITE_ATTEMPTS=0
run_suite() {
  local suite="$1" log="$2"
  local attempt=1
  local max_attempts=1
  if [ "$suite" = 'test_human_browse' ]; then max_attempts=3; fi
  local status=1
  while [ "$attempt" -le "$max_attempts" ]; do
    # Every attempt writes its own log, and the suite log always holds the
    # last attempt, so a failure can be inspected attempt by attempt.
    local attempt_log="${log%.log}.attempt${attempt}.log"
    printf 'ATTEMPT START UTC %s | suite=%s | attempt=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)" "$suite" "$attempt" >"$attempt_log"
    GOKEYA_TEST_ATTEMPT="$attempt" node "tool/${suite}.mjs" >>"$attempt_log" 2>&1
    status=$?
    printf 'ATTEMPT END UTC %s | exit=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)" "$status" >>"$attempt_log"
    cp "$attempt_log" "$log" 2>/dev/null || true
    SUITE_ATTEMPTS="$attempt"
    if [ "$status" -eq 0 ]; then
      return 0
    fi
    if [ "$attempt" -eq "$max_attempts" ]; then
      return "$status"
    fi
    echo "  $suite failed on attempt $attempt — retrying (attempt $((attempt + 1))/$max_attempts); first failure in ${log%.log}.attempt1.log"
    attempt=$((attempt + 1))
    sleep 20
    local prerequisite_log="${log%.log}.attempt${attempt}.prerequisites.log"
    if ! suite_prerequisites "$suite" "${log%.log}.attempt${attempt}.sessions.log" >"$prerequisite_log" 2>&1; then
      echo "BLOCKED: retry prerequisites failed (see $prerequisite_log)" >>"$log"
      return 1
    fi
    pkill -9 chromium >/dev/null 2>&1
  done
  return "$status"
}

# Some suites need a specific staging fixture state before they can be
# meaningful.
#
# test_product_discovery needs ONE genuine approved customer review on the
# audit fixture product, because a product card may only show a rating when an
# approved review really exists. The review is created through the real
# customer path (admin delivery override -> customer review -> admin
# moderation) by tool/seed_review_fixture.mjs — never as a hand-written row.
prepare_suite() {
  [ "$1" = "test_delivery_journey_staging" ] && return 0
  case "$1" in
    test_product_discovery)
      node tool/seed_review_fixture.mjs >"$LOG_DIR/seed_review_fixture.log" 2>&1 || {
        echo "WARNING: could not seed the review fixture (see $LOG_DIR/seed_review_fixture.log)"
        return 1
      }
      ;;
  esac
  return 0
}

# Remove the fixture state the suite created, so the next run starts from a
# known state. The seeded REVIEW is removed here; the fixture ORDER is left
# delivered, and supabase/tests/reset_audit_fixtures.sql restores it.
cleanup_suite() {
  [ "$1" = "test_delivery_journey_staging" ] && return 0
  case "$1" in
    test_product_discovery)
      node tool/seed_review_fixture.mjs --clean >"$LOG_DIR/clean_review_fixture.log" 2>&1 || {
        echo "WARNING: could not remove the review fixture (see $LOG_DIR/clean_review_fixture.log)"
        return 1
      }
      ;;
  esac
  return 0
}

pass=0
fail=0
failed_suites=()

for suite in "${SUITES[@]}"; do
  log="$LOG_DIR/${suite}.log"
  SUITE_ATTEMPTS=0
  status=1
  prepared=0
  prerequisite_log="$LOG_DIR/${suite}.attempt1.prerequisites.log"
  if ! suite_prerequisites "$suite" "$LOG_DIR/${suite}.attempt1.sessions.log" >"$prerequisite_log" 2>&1; then
    echo "BLOCKED: prerequisites failed; no suite attempt (see $prerequisite_log)" >"$log"
  else
    prepared=1
    if prepare_suite "$suite" >>"$prerequisite_log" 2>&1; then
      run_suite "$suite" "$log"
      status=$?
    else
      echo "BLOCKED: fixture preparation failed; no suite attempt (see $prerequisite_log)" >"$log"
    fi
  fi

  # Remove any fixture state this suite created. The journey owns its own
  # browser process group and reaps it itself; a global pkill would terminate
  # unrelated owner Chromium and is forbidden for this locked suite.
  if [ "$prepared" -eq 1 ] && ! cleanup_suite "$suite"; then
    status=1
    echo 'FAIL: fixture cleanup failed; inspect cleanup log before any rerun.' >>"$log"
  fi
  if [ "$suite" != "test_delivery_journey_staging" ]; then
    pkill -9 chromium >/dev/null 2>&1
    sleep 2
  fi

  if [ "$status" -eq 0 ]; then
    pass=$((pass + 1))
    if [ "$SUITE_ATTEMPTS" -gt 1 ]; then
      printf "PASS  %-28s %s [passed on attempt %s]\n" "$suite" "$(tail -1 "$log" | cut -c1-60)" "$SUITE_ATTEMPTS"
    else
      printf "PASS  %-28s %s\n" "$suite" "$(tail -1 "$log" | cut -c1-78)"
    fi
  else
    fail=$((fail + 1))
    failed_suites+=("$suite")
    printf "FAIL  %-28s (see %s)\n" "$suite" "$log"
    tail -10 "$log"
  fi
  sleep 4
done

echo
echo "Suites: $((pass + fail)) | PASS $pass | FAIL $fail"
if [ "$fail" -gt 0 ]; then
  echo "Failed: ${failed_suites[*]}"
  exit 1
fi
exit 0
