#!/usr/bin/env bash
# Tests for check-baseline.sh. The first case runs the real checks once (a few
# minutes); the other cases reuse its saved results through CHECK_REUSE.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
check="$here/check-baseline.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=0

assert_exit() { # name expected actual
  if [ "$2" -eq "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: expected exit $2, got $3"; failed=1; fi
}

assert_output_has() { # name text file
  if grep -Fq -- "$2" "$3"; then echo "PASS  $1"; else echo "FAIL  $1: output lacks: $2"; failed=1; fi
}

# A baseline folder holding copies of the three real files, for editing.
copy_baselines() { # target
  mkdir -p "$1"
  cp "$here"/*-vitest-failures.txt "$here"/*-type-errors.txt "$here"/*-pytest-failures.txt "$1/"
}

reuse_results() { # extra env assignments are passed as arguments
  env CHECK_OUT_DIR="$work/results" CHECK_REUSE=1 "$@" bash "$check"
}

# 1. The real baselines: nothing new, whatever the order TypeScript prints unions in.
CHECK_OUT_DIR="$work/results" bash "$check" >"$work/out1" 2>&1
code=$?
assert_exit "real baselines exit 0" 0 "$code"
if [ "$code" -ne 0 ]; then
  tail -n 25 "$work/out1"
  echo "Real run failed; the remaining cases need its results."
  exit 1
fi

# 2. One type-error line missing from the baseline: reported, exit 1.
copy_baselines "$work/b2"
removed=$(grep -vF '" | "' "$work"/b2/*-type-errors.txt | head -n 1)
grep -vxF -- "$removed" "$work"/b2/*-type-errors.txt >"$work/b2/trimmed" || true
mv "$work/b2/trimmed" "$work"/b2/*-type-errors.txt
reuse_results BASELINE_DIR="$work/b2" >"$work/out2" 2>&1
assert_exit "missing baseline line exits 1" 1 "$?"
assert_output_has "missing baseline line is printed" "$removed" "$work/out2"

# 3. The same union members in another order: still exit 0.
copy_baselines "$work/b3"
python3 -I - "$work"/b3/*-type-errors.txt <<'PY'
import re
import sys

path = sys.argv[1]
union = re.compile(r'"[^"]*"(?: \| "[^"]*")+')
lines = open(path, encoding="utf-8").read().splitlines()
changed = False
for i, line in enumerate(lines):
    if "AttendanceCorrectionModal.tsx" in line and union.search(line):
        lines[i] = union.sub(lambda m: " | ".join(reversed(m.group(0).split(" | "))), line)
        changed = changed or lines[i] != line
if not changed:
    sys.exit("no AttendanceCorrectionModal.tsx union line to reorder in the baseline")
open(path, "w", encoding="utf-8").write("\n".join(lines) + "\n")
PY
assert_exit "baseline fixture reordered" 0 "$?"
reuse_results BASELINE_DIR="$work/b3" >"$work/out3" 2>&1
assert_exit "reordered union members exit 0" 0 "$?"

# 4. A second identical error is still reported (no de-duplication).
mkdir -p "$work/results4"
cp "$work"/results/* "$work/results4/"
duplicate=$(head -n 1 "$work/results4/tsc.now")
{ cat "$work/results4/tsc.now"; printf '%s\n' "$duplicate"; } | LC_ALL=C sort >"$work/results4/tsc.sorted"
mv "$work/results4/tsc.sorted" "$work/results4/tsc.now"
env CHECK_OUT_DIR="$work/results4" CHECK_REUSE=1 bash "$check" >"$work/out4" 2>&1
assert_exit "duplicate error exits 1" 1 "$?"
assert_output_has "duplicate error is printed" "$duplicate" "$work/out4"

# 5. An empty backend folder: runner problem, exit 2, before anything slow runs.
mkdir -p "$work/empty"
BACKEND_DIR="$work/empty" CHECK_OUT_DIR="$work/results5" bash "$check" >"$work/out5" 2>&1
assert_exit "empty BACKEND_DIR exits 2" 2 "$?"

# 6. A pytest that prints no summary line is never a pass.
mkdir -p "$work/fake/.venv/bin"
printf '#!/bin/sh\nexit 0\n' >"$work/fake/.venv/bin/pytest"
chmod +x "$work/fake/.venv/bin/pytest"
BACKEND_DIR="$work/fake" CHECK_OUT_DIR="$work/results6" bash "$check" >"$work/out6" 2>&1
assert_exit "pytest without a summary line exits 2" 2 "$?"
assert_output_has "missing summary line is named" "no summary line" "$work/out6"

exit "$failed"
