#!/usr/bin/env bash
# Runs the frontend tests, the TypeScript type check and the backend tests, and
# compares the failures with the baselines recorded before this work began.
# Anything not in a baseline is printed.
#
# Exit codes: 0 nothing new, 1 something new, 2 a runner gave no usable result
# (never treated as a pass).
#
# Overrides, used by check-baseline.test.sh:
#   BASELINE_DIR   folder with the *-vitest-failures.txt, *-type-errors.txt and
#                  *-pytest-failures.txt files (default: this folder)
#   BACKEND_DIR    backend folder, relative to the repository root (default: backend)
#   CHECK_OUT_DIR  where the normalized current results are kept (default: a temporary folder)
#   CHECK_REUSE=1  skip the runs when CHECK_OUT_DIR already holds results
#
# Type errors are compared without their (line,col) and with the members of each
# quoted union sorted, because TypeScript prints union members in an order that
# changes when files are added. Unions that mix quoted and other members are not
# reordered. Test failures are compared by test ID only.
set -Eeuo pipefail
trap 'echo "check-baseline: unexpected failure at line $LINENO" >&2; exit 2' ERR

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
BASELINE_DIR=${BASELINE_DIR:-$here}
BACKEND_DIR=${BACKEND_DIR:-backend}
case $BACKEND_DIR in /*) ;; *) BACKEND_DIR=$root/$BACKEND_DIR ;; esac
test_database_url=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test

csort() { LC_ALL=C sort "$@"; }
ccomm() { LC_ALL=C comm "$@"; }

runner_failed() { # message [log file]
  echo "check-baseline: $1" >&2
  if [ -n "${2:-}" ] && [ -f "$2" ]; then tail -n 15 "$2" >&2; fi
  exit 2
}

command -v python3 >/dev/null || runner_failed "python3 is needed to normalize type errors"
[ -x "$BACKEND_DIR/.venv/bin/pytest" ] ||
  runner_failed "no $BACKEND_DIR/.venv/bin/pytest (see ADR-001 in aicodepath-docs/adr-log.md)"

baseline_file() { # kind, for example vitest-failures
  local matches=("$BASELINE_DIR"/*-"$1".txt)
  if [ "${#matches[@]}" -ne 1 ] || [ ! -f "${matches[0]}" ]; then
    runner_failed "expected exactly one *-$1.txt in $BASELINE_DIR"
  fi
  printf '%s\n' "${matches[0]}"
}
vitest_baseline=$(baseline_file vitest-failures)
tsc_baseline=$(baseline_file type-errors)
pytest_baseline=$(baseline_file pytest-failures)

if [ -n "${CHECK_OUT_DIR:-}" ]; then
  out=$CHECK_OUT_DIR
  mkdir -p "$out"
else
  out=$(mktemp -d)
  trap 'rm -rf "$out"' EXIT
fi

normalize_type_errors() {
  python3 -I -c '
import re
import sys

union = re.compile(r"\"[^\"]*\"(?: \| \"[^\"]*\")+")
for line in sys.stdin:
    line = line.rstrip("\n")
    if not re.search(r"error TS\d+:", line):
        continue
    line = re.sub(r"\(\d+,\d+\)(?=: error TS)", "", line, count=1)
    print(union.sub(lambda m: " | ".join(sorted(m.group(0).split(" | "))), line))
' | csort
}

run_pytest() {
  local log=$out/pytest.log status=0 paths=(tests/unit/complaint tests/unit/hr tests/unit/expense)
  # A stale schema gives false failures, so start from an empty database.
  bash "$here/test-db.sh" reset >"$out/test-db.log" 2>&1 || runner_failed "could not reset the test database" "$out/test-db.log"
  for extra in tests/unit/billing tests/unit/test_alembic_heads.py; do
    if [ -e "$BACKEND_DIR/$extra" ]; then paths+=("$extra"); fi
  done
  (
    cd "$BACKEND_DIR"
    PYTHONPYCACHEPREFIX="$PWD/.venv/pycache" TEST_DATABASE_URL=$test_database_url \
      .venv/bin/pytest --no-cov -p no:cacheprovider --timeout=120 -rfE "${paths[@]}"
  ) >"$log" 2>&1 || status=$?
  [ "$status" -le 2 ] || runner_failed "pytest exited $status" "$log"
  grep -Eq '^=+ .* in [0-9.]+s' "$log" || runner_failed "pytest printed no summary line" "$log"
  { grep -E '^(FAILED|ERROR) ' "$log" || true; } | sed -E 's/^(FAILED|ERROR) //; s/ - .*$//' | csort >"$out/pytest.now"
  if [ "$status" -eq 2 ] && [ ! -s "$out/pytest.now" ]; then
    runner_failed "pytest was interrupted without reporting a failure" "$log"
  fi
}

run_tsc() {
  local log=$out/tsc.log status=0
  (cd "$root/frontend" && npx tsc --noEmit) >"$log" 2>&1 || status=$?
  [ "$status" -le 1 ] || runner_failed "tsc exited $status" "$log"
  if [ "$status" -eq 1 ] && ! grep -Eq 'error TS[0-9]+:' "$log"; then
    runner_failed "tsc exited 1 without reporting a type error" "$log"
  fi
  normalize_type_errors <"$log" >"$out/tsc.now"
}

run_vitest() {
  local log=$out/vitest.log status=0
  (cd "$root/frontend" && NO_COLOR=1 npx vitest run) >"$log" 2>&1 || status=$?
  [ "$status" -le 1 ] || runner_failed "vitest exited $status" "$log"
  grep -Eq '^ +Tests +' "$log" || runner_failed "vitest printed no summary line" "$log"
  { grep '^ FAIL ' "$log" || true; } | csort >"$out/vitest.now"
}

if [ "${CHECK_REUSE:-}" = 1 ] && [ -e "$out/pytest.now" ] && [ -e "$out/tsc.now" ] && [ -e "$out/vitest.now" ]; then
  echo "check-baseline: reusing results in $out"
else
  run_pytest
  run_tsc
  run_vitest
fi

new_total=0
compare() { # label, baseline file (already sorted), current file (sorted)
  local label=$1 base=$2 now=$3 added fixed
  added=$(ccomm -13 "$base" "$now")
  fixed=$(ccomm -23 "$base" "$now" | wc -l)
  echo "$label: $(wc -l <"$now") now, $(wc -l <"$base") in the baseline, $fixed in the baseline no longer reported"
  if [ -n "$added" ]; then
    echo "NEW $label (not in the baseline):"
    printf '%s\n' "$added"
    new_total=$((new_total + $(printf '%s\n' "$added" | wc -l)))
  fi
}

csort "$vitest_baseline" >"$out/vitest.base"
normalize_type_errors <"$tsc_baseline" >"$out/tsc.base"
csort "$pytest_baseline" >"$out/pytest.base"

compare "vitest failures" "$out/vitest.base" "$out/vitest.now"
compare "type errors" "$out/tsc.base" "$out/tsc.now"
compare "pytest failures" "$out/pytest.base" "$out/pytest.now"

if [ "$new_total" -gt 0 ]; then
  echo "FAILED: $new_total new"
  exit 1
fi
echo "OK: no new failures or type errors"
