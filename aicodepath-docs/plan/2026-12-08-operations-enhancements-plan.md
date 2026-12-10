# Implementation Plan: Operations Enhancements

**Goal**: Deliver the client commercials, Field Executive pay, Work search, invoice list and expense voucher changes from the approved design, test-first, on `feature/operations-enhancements`.
**Design doc**: `aicodepath-docs/design/2026-12-08-operations-enhancements-design.md`
**Task file**: `aicodepath-docs/task/2026-12-08-operations-enhancements-tasks.md`
**CR**: CR-2026-12-08-operations-enhancements
**Estimated tasks**: 33 in 8 batches
**Tech stack**: Next.js, React, TypeScript, Vitest; FastAPI, Pydantic v2, SQLAlchemy (async), Alembic; PostgreSQL 15; pytest

---

## Running the commands

Run from the repository root. `BT`, `FT`, `RESET` and `CHECK` below stand for:

```bash
BT:    cd backend && PYTHONPYCACHEPREFIX="$PWD/.venv/pycache" TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov -p no:cacheprovider --timeout=120
FT:    cd frontend && npx vitest run
RESET: bash aicodepath-docs/baseline/test-db.sh reset
CHECK: bash aicodepath-docs/baseline/check-baseline.sh
```

## Safety rules

- The test fixtures **truncate every table** and default to port 5432, which on this machine belongs to another project. Never run pytest without `TEST_DATABASE_URL`.
- Alembic also defaults to port 5432. Never run it without `DATABASE_URL` (`alembic heads` is the exception: it does not connect).
- The fixtures create missing tables but never alter existing ones. Run `RESET` after any model change.
- Backend tests share one database. Run them one at a time.
- `backend/tests` holds root-owned `__pycache__` files from a container, with paths under `/app`. Without `PYTHONPYCACHEPREFIX` every test fails with `OSError: could not get source code`. Do not delete them (they are root-owned); keep the variable in `BT`. See ADR-001.
- Pydantic sends decimals as strings, so new money and distance fields are `string | null` in TypeScript. `tsconfig.json` sets no `target`, so use `BigInt()`, not `1n` literals. No `any`.
- Change only the files a task lists.

## Commits, status and approvals

- One commit per batch, in the batch's last task. T2 also has its own commit (PRD D9).
- Every commit waits for the owner's confirmation. Nothing is pushed without a further confirmation.
- Before each batch commit the batch diff is reviewed in the working session. A separate reviewer agent (including the ones named under **Reviewer**) is started only with the owner's approval.
- Set each row in the task file to `DONE` as that task finishes.
- A batch commit includes its code, the task file and this plan's ticked lifecycle entries.
- Separate approval is needed for: **T1** (list package versions on the running server, read-only) and **T7** (schema-only dump of the server database, no rows).
- Deployment is not part of this plan.

## Where this plan departs from the planning skill

- A task changes at most 2 production files plus tests, not 1. T1, T7, T20, T28 and T33 will take longer than 5 minutes.
- Batches are plain numbers of at most 5 tasks, so one batch is one commit.
- Commits are per batch, not per task.

## Architecture notes

- All services share one database. A service reads another service's table through a SQLAlchemy `table()` reference, never an ORM import (each image holds only its own service and `shared`).
- Work stores `fe_fee`, `fe_conv_rate` and `conv_kms`. FE Conv and Total FE Fees are derived.
- Executive rates are copied onto the Work record, so later rate changes do not alter saved cases.
- Voucher numbers come from one counter row per tenant, updated in the same transaction as the expense.
- One additive migration merges the two Alembic heads.
- No permission changes.
- Differences from the design's file list: the FE amount calculation is a new module `services/complaint/fe_fees.py` (placing it under `services/` risks an import cycle with the response schema), and `billing/schemas/invoice.py` is not changed (the invoice list returns plain dictionaries).

## Recommended Agents
> From `/aicodepath-classify-component`: database, api, service, security, test, frontend, devops.

### Design Phase
- ⟶ **aicodepath-database-architect** — Schema and migration decisions
- ⟶ **aicodepath-api-designer** — API contract
- ⟶ **aicodepath-architect** — Component boundaries
- ⟶ **aicodepath-security-engineer** — Threat modeling, authorization design
- ⟶ **aicodepath-compliance-auditor** — Compliance review
- ⟶ **aicodepath-devops-architect** — Deployment design
- ⟶ **aicodepath-frontend-architect** — Component hierarchy, state
- ⟶ **aicodepath-codebase-pattern-finder** — Existing pattern discovery

### Plan Phase
- ⟶ **aicodepath-security-engineer** — Authorization rules
- ⟶ **aicodepath-compliance-auditor** — Compliance review
- ⟶ **aicodepath-plan-critic** — Plan quality gate
- ⟶ **aicodepath-plan-analyst** — Effort, risk, sequencing
- ⟶ **aicodepath-test-engineer** — TDD strategy
- ⟶ **aicodepath-qa** — Quality gates

### Construction Phase
- ⟶ **aicodepath-fastapi-expert** — Service and API changes
- ⟶ **aicodepath-python-expert** — Typed Python
- ⟶ **aicodepath-database-architect** — Migration
- ⟶ **aicodepath-react-expert** — Screens
- ⟶ **aicodepath-typescript-expert** — Strict types
- ⟶ **aicodepath-frontend-architect** — Screen structure
- ⟶ **aicodepath-test-engineer** — Test environment and baseline
- ⟶ **aicodepath-qa** — Acceptance walkthrough
- ⟶ **aicodepath-code-reviewer** — Review before each commit
- ⟶ **aicodepath-security-engineer** — Reviewer for the Conv KMs restriction

---

## Tasks

## Batch 1

### T1: [SPIKE] Set up the backend test environment and record a baseline

**Why**: Backend tests have never run on this machine, so there is no safety net yet.
**Agent**: aicodepath-test-engineer
**Files**: new `aicodepath-docs/baseline/test-db.sh`, new `aicodepath-docs/baseline/2026-12-08-pytest-failures.txt`, new `aicodepath-docs/adr-log.md`, `.gitignore`
**Time box**: 2 hours

**Steps**:
1. Write `test-db.sh start|reset|stop` with `set -euo pipefail`: a `postgres:15` container `mindflow-test-db` bound to `127.0.0.1:5435`, user, password and database all `mindflow_test`. `start` waits until the database accepts connections. `reset` drops and recreates the database. Any other argument exits 2.
2. Ask the owner, then read package versions from the running `hr`, `complaint`, `billing` and `expense` containers (`pip list --format=freeze`, read-only).
3. `uv venv backend/.venv --python 3.11`; install those versions (where two services differ, use the complaint service's and record the others) plus `psycopg2-binary`, `pytest`, `pytest-asyncio<1` (the conftest defines its own `event_loop` fixture), `pytest-cov`, `pytest-timeout` and `httpx`.
4. Add `backend/.venv/` to `.gitignore`.
5. Run `bash aicodepath-docs/baseline/test-db.sh start`, then `BT tests/unit/complaint tests/unit/hr tests/unit/expense`.
6. Save the sorted `FAILED` test IDs (message stripped) to the baseline file. An empty file means no failures.
7. Record in `adr-log.md`: versions used, pass and fail counts, and `proceed` or `needs-more-research`.
8. Mark T1 `DONE`.

**Done when**: `RESET` exits 0; `BT tests/unit/complaint tests/unit/hr tests/unit/expense` ends in a pytest summary line with no collection errors; the baseline file exists; the ADR says `proceed` (Batch 2 does not start otherwise).

### T2: Commit the Super Admin dropdown fix with a test

**Why**: PRD D9 ships the existing uncommitted edit as a separate change.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/components/employees/EmployeeForm.tsx` (existing edit, no new change), new `frontend/tests/components/employees/EmployeeForm.test.tsx`

**Steps**:
1. Write the failing test "does not offer Super Admin in the Role dropdown": the role service returns `SUPER_ADMIN` and `EMPLOYEE`; only the second appears as an option.
2. `git stash push frontend/src/components/employees/EmployeeForm.tsx`, run `FT tests/components/employees/EmployeeForm.test.tsx`, confirm it fails on the Super Admin assertion, then `git stash pop`.
3. Implementation: none. Confirm `git diff frontend/src/components/employees/EmployeeForm.tsx` shows the edit again.
4. Run `FT tests/components/employees/EmployeeForm.test.tsx`; it passes.
5. With the owner's confirmation, commit only these two files: `fix: hide Super Admin in the employee role dropdown`.
6. Mark T2 `DONE`.

**Done when**: `FT tests/components/employees/EmployeeForm.test.tsx` exits 0 and `git log -1 --stat` lists exactly the two files.

### T3: Add the FE fee preview calculation and employee rate types

**Why**: The Work form must preview the same amounts the server calculates, and three screens need the rate types.
**Agent**: aicodepath-typescript-expert
**Files**: new `frontend/src/app/(app)/dashboard/payments/feFees.ts`, `frontend/src/services/hr/types.ts`, new `frontend/tests/utils/feFees.test.ts`

**Steps**:
1. Write failing tests for `computeFeFees({ feFee, feConvRate, convKms })`:

   | feFee | feConvRate | convKms | feConv | totalFeFees |
   |-------|-----------|---------|--------|-------------|
   | `"300"` | `"5"` | `"20"` | `"100.00"` | `"400.00"` |
   | `"0"` | `"5.55"` | `"0.10"` | `"0.56"` | `"0.56"` |
   | `"300"` | `null` | `"20"` | `null` | `null` |
   | `null` | `"5"` | `"20"` | `"100.00"` | `null` |
   | `"300"` | `"5"` | `""` | `"0.00"` | `"300.00"` |
   | `"300"` | `"0"` | `"20"` | `"0.00"` | `"300.00"` |

   Plus: `""` or `null` KMs count as 0. Any other non-empty value that is not a non-negative number with at most 2 decimals (`"abc"`, `"-1"`, `"1.234"`, `"."`) throws. A trailing dot (`"1."`) is accepted. In the same file, declare a `Pick<Employee, 'ratePerCase' | 'convRate'>` value so that `tsc` fails until the type has both.
2. Run `FT tests/utils/feFees.test.ts`; it fails because the module does not exist.
3. Implement with integer hundredths using `BigInt()`: `feConv` hundredths = `(rate * kms + BigInt(50)) / BigInt(100)`. Add `ratePerCase?: string | null` and `convRate?: string | null` to `Employee`.
4. Run `FT tests/utils/feFees.test.ts`; it passes.
5. Mark T3 `DONE`.

**Done when**: `FT tests/utils/feFees.test.ts` exits 0 with all 6 table rows and the invalid-input case; `cd frontend && npx tsc --noEmit` reports nothing for `feFees.test.ts`.

### T4: Move the role label helper into a shared module

**Why**: The new role filter must show the same labels as the table.
**Agent**: aicodepath-react-expert
**Files**: new `frontend/src/components/employees/roleLabels.ts`, `frontend/src/components/employees/EmployeeList.tsx`, new `frontend/tests/utils/roleLabels.test.ts`

**Steps**:
1. Write failing test: `formatRoleLabel('MANAGER')` is `Wings Manager`; `formatRoleLabel('HR_ADMIN')` is `HR ADMIN`.
2. Run `FT tests/utils/roleLabels.test.ts`; it fails because the module does not exist.
3. Move `roleDisplayLabels` and `formatRoleLabel` (with their comment) into `roleLabels.ts`, export the function, import it in `EmployeeList.tsx`.
4. Run `FT tests/utils/roleLabels.test.ts`; it passes.
5. Run `/aicodepath-verify` for Batch 1. `CHECK` does not exist yet, so compare `FT` and `cd frontend && npx tsc --noEmit` with the 2026-12-08 baseline files by hand.
6. Mark T4 `DONE`.
7. With the owner's confirmation, commit Batch 1 (T1, T3, T4): `feat: add FE fee preview, shared role labels and backend test setup`.

**Done when**: `FT tests/utils/roleLabels.test.ts` exits 0 and `! grep -q "function formatRoleLabel" frontend/src/components/employees/EmployeeList.tsx` succeeds.

## Batch 2

### T7: [SPIKE] Build a rehearsal copy and probe the merge downgrade

**Why**: Alembic's environment notes that tables are created by SQL scripts, so an empty database is not a faithful starting point for the migration.
**Agent**: aicodepath-database-architect
**Files**: `aicodepath-docs/adr-log.md`
**Time box**: 2 hours

**Steps**:
1. Ask the owner. Then take `pg_dump --schema-only --no-owner --no-privileges` of the server database over SSH. Save it outside the repository and never commit it.
2. `docker exec mindflow-test-db createdb -U mindflow_test mindflow_migration`, then restore: `docker exec -i mindflow-test-db psql -U mindflow_test -d mindflow_migration -v ON_ERROR_STOP=1 < <dump file>`.
3. Insert the two version rows `20260519_000000` and `20260825_000000` into `alembic_version`.
4. Run `cd backend && DATABASE_URL=postgresql://mindflow_test:mindflow_test@localhost:5435/mindflow_migration .venv/bin/alembic current`.
5. Probe the two-parent downgrade before the real revision is written: `alembic merge -m probe 20260519_000000 20260825_000000`, then on the copy `upgrade head`, `downgrade 20260825_000000`, `current`, `upgrade head`. Delete the probe file and recreate the copy from the dump (steps 2 and 3).
6. Record in `adr-log.md` the downgrade command that works and the version rows it leaves. If any probe command fails, or the owner declines the dump, stop and ask.
7. Mark T7 `DONE`.

**Done when**: `alembic current` lists both revisions, each marked `(head)`; the ADR records the probe result; `git status --short backend/alembic` is empty.

### T8: Add the FE amount calculation

**Why**: One server-side definition of FE Conv and Total FE Fees.
**Agent**: aicodepath-python-expert
**Files**: new `backend/services/complaint/fe_fees.py`, new `backend/tests/unit/complaint/test_payment_fe_fees.py`

**Steps**:
1. Write failing tests for `compute_fe_amounts` using the six rows of T3's table with `Decimal` and `None` (a blank `conv_kms` is `None`).
2. Run `BT tests/unit/complaint/test_payment_fe_fees.py`; it fails with `ModuleNotFoundError`.
3. Implement `compute_fe_amounts(fe_fee: Decimal | None, fe_conv_rate: Decimal | None, conv_kms: Decimal | None) -> FeAmounts` (a `NamedTuple` of `fe_conv`, `total_fe_fees`), quantized to `Decimal("0.01")` with `ROUND_HALF_UP`.
4. Run `BT tests/unit/complaint/test_payment_fe_fees.py`; it passes.
5. Mark T8 `DONE`.

**Done when**: `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0.

### T9: Search Work by UTR number

**Why**: A requested change.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/complaint/services/payment_service.py`, new `backend/tests/unit/complaint/factories.py`, new `backend/tests/unit/complaint/test_payment_utr_search.py`

**Steps**:
1. Write failing tests, using a new `create_executive(db, tenant_id)` in `factories.py` (a Field Executive position and employee, so T28's executive check does not break these tests): two TRANSFER records with different UTR numbers; `list(search=<middle of one UTR, other letter case>)` returns only that record; the same UTR in another tenant is not returned.
2. Run `BT tests/unit/complaint/test_payment_utr_search.py`; it fails with 0 items.
3. Add `| Payment.utr_number.ilike(term)` to the search condition in `list()`.
4. Run `BT tests/unit/complaint/test_payment_utr_search.py`; it passes.
5. Mark T9 `DONE`.

**Done when**: `BT tests/unit/complaint/test_payment_utr_search.py` exits 0.

### T12: Add employee rate columns and validation

**Why**: Rate per Case and Conv Rate live on the employee record.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/hr/models/employee.py`, `backend/services/hr/schemas/employee.py`, new `backend/tests/unit/hr/test_employee_rates.py`

**Steps**:
1. Write failing tests: create and update requests accept `ratePerCase` and `convRate` and reject `-1`, `100000000.00` and `1.234`; `EmployeeResponse` dumps both.
2. Run `BT tests/unit/hr/test_employee_rates.py`; it fails.
3. Add `rate_per_case` and `conveyance_rate` as nullable `Numeric(10, 2)`; add the fields to the three schemas, requests with `Field(None, ge=0, le=Decimal("99999999.99"), decimal_places=2, alias=...)`; the aliases are `ratePerCase` and `convRate`.
4. Run `RESET`, then `BT tests/unit/hr/test_employee_rates.py`; it passes.
5. Mark T12 `DONE`.

**Done when**: `BT tests/unit/hr/test_employee_rates.py` exits 0.

### T6: Add the baseline comparison script

**Why**: Acceptance is "no new test failures or type errors", which needs a repeatable check.
**Agent**: aicodepath-test-engineer
**Files**: new `aicodepath-docs/baseline/check-baseline.sh`, new `aicodepath-docs/baseline/check-baseline.test.sh`

**Steps**:
1. Write the failing test script. It asserts: with the real baselines the check exits 0; with `BASELINE_DIR` pointing at a copy that has one type-error line removed, it exits 1 and prints that line; with a copy whose `AttendanceCorrectionModal.tsx` line lists the same union members in another order, it still exits 0; with `BACKEND_DIR` pointing at an empty folder, it exits 2.
2. Run `bash aicodepath-docs/baseline/check-baseline.test.sh`; it fails because the check script does not exist.
3. Implement with `set -euo pipefail`: run vitest, `tsc --noEmit` and, after resetting the test database (a stale schema gives false failures), pytest on port 5435 on exactly `tests/unit/complaint tests/unit/hr tests/unit/expense`, plus `tests/unit/billing` and `tests/unit/test_alembic_heads.py` when they exist. `tsc` and vitest run in `frontend`. `BASELINE_DIR` (default: the script's folder) and `BACKEND_DIR` (default `backend`) can be overridden for the test. Normalize like the baseline files (type errors: strip `(line,col)` and, on both sides, sort the members of each quoted union such as `"A" | "B"`, because TypeScript prints union members in an order that changes when files are added, as it did for `AttendanceCorrectionModal.tsx` in Batch 1; test failures: ID only), `LC_ALL=C sort` both sides without `-u` (so a second identical error is still reported), and print any line not in the baseline (exit 1). A runner that produces no summary line is exit 2, never a pass.
4. Run `bash aicodepath-docs/baseline/check-baseline.test.sh`; it passes.
5. Run `/aicodepath-verify` for Batch 2 and `CHECK`.
6. Mark T6 `DONE`.
7. With the owner's confirmation, commit Batch 2: `feat: add FE amount calculation, UTR search, employee rate columns and baseline check`.

**Done when**: `bash aicodepath-docs/baseline/check-baseline.test.sh` exits 0; `CHECK` exits 0.

## Batch 3

### T10: Add the expense number counter model

**Why**: Running voucher numbers need a per-tenant counter.
**Agent**: aicodepath-python-expert
**Files**: new `backend/services/expense/models/expense_number_counter.py`, `backend/services/expense/models/__init__.py`, new `backend/tests/unit/expense/test_voucher_numbers.py`

**Steps**:
1. Write failing test: a `ExpenseNumberCounter(tenant_id, last_number=1)` row can be saved and read; a second row for the same tenant raises `IntegrityError`.
2. Run `BT tests/unit/expense/test_voucher_numbers.py`; it fails with `ImportError`.
3. Implement the model on table `expense_number_counters` (`tenant_id` UUID primary key, `last_number` Integer not null) and export it.
4. Run `RESET`, then `BT tests/unit/expense/test_voucher_numbers.py`; it passes.
5. Mark T10 `DONE`.

**Done when**: `BT tests/unit/expense/test_voucher_numbers.py` exits 0.

### T11: Add client rate columns and validation

**Why**: Client commercials need storage and an API contract.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/complaint/models/client.py`, `backend/services/complaint/schemas/client.py`, new `backend/tests/unit/complaint/test_client_rates.py`

**Steps**:
1. Write failing tests: `ClientCreateRequest` and `ClientUpdateRequest` accept `twoWheelerRate`, `fourWheelerRate`, `commercialRate`, `convRate`; reject `-1`, `100000000.00` and `1.234`; `ClientResponse` dumps the four aliases.
2. Run `BT tests/unit/complaint/test_client_rates.py`; it fails (unknown fields are ignored, so nothing is rejected).
3. Add `two_wheeler_rate`, `four_wheeler_rate`, `commercial_rate`, `conveyance_rate` as nullable `Numeric(10, 2)`. In both request schemas: `Field(None, ge=0, le=Decimal("99999999.99"), decimal_places=2, alias=...)`; `conveyance_rate` uses alias `convRate`.
4. Run `RESET`, then `BT tests/unit/complaint/test_client_rates.py`; it passes.
5. Mark T11 `DONE`.

**Done when**: `BT tests/unit/complaint/test_client_rates.py` exits 0.

### T16: Write the migration

**Why**: The server needs the new columns and counter table, and a single head.
**Agent**: aicodepath-database-architect
**Files**: new `backend/alembic/versions/20261208_000000_operations_enhancements.py`, new `backend/tests/unit/test_alembic_heads.py`

**Steps**:
1. Write failing test: `ScriptDirectory.from_config(...)` reports exactly one head, `20261208_000000`.
2. Run `BT tests/unit/test_alembic_heads.py`; it fails with two heads.
3. Write the revision: `down_revision = ("20260519_000000", "20260825_000000")`; add the columns and `expense_number_counters` exactly as in design section 5.1; `downgrade` drops only what `upgrade` added.
4. Run `BT tests/unit/test_alembic_heads.py`; it passes.
5. On the T7 copy, with its `DATABASE_URL`: `alembic upgrade head`, the downgrade command T7 recorded, `alembic upgrade head`. If it behaves differently from the probe, stop and report; do not work around it.
6. Check in `information_schema.columns` that the 9 new columns are `numeric(10,2)` and nullable, and that the counter table exists.
7. Mark T16 `DONE`.

**Done when**: `cd backend && test "$(.venv/bin/alembic heads | wc -l)" -eq 1` exits 0 and the upgrade, downgrade, upgrade sequence exits 0 on the copy; the 9 new columns there are nullable `numeric(10,2)` and the counter table exists.

### T18: Enforce the position pay rule

**Why**: The server, not the form, keeps salary and rates mutually exclusive.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/hr/services/employee_service.py`, `backend/services/hr/api/employees.py`, `backend/tests/unit/hr/test_employee_rates.py`

**Steps**:
1. Write failing tests: creating a Field Executive with a salary stores `salary = None` and keeps the rates; another position stores no rates; moving between the two clears the other side; on update, an omitted rate on a Field Executive is kept and an explicit `null` clears it; saving a Field Executive who still has a salary, position unchanged, clears it (D1).
2. Run `BT tests/unit/hr/test_employee_rates.py`; the new cases fail.
3. `create_employee` takes `rate_per_case` and `conveyance_rate`. `update_employee` replaces its `salary` argument with `pay_fields: Mapping[str, Decimal | None] | None`, applying every key present, including `None`. The API passes `body.model_dump(exclude_unset=True, include={"salary", "rate_per_case", "conveyance_rate"})`. After applying, look up the position title and null `salary` (Field Executive) or both rates (any other).
4. Run `BT tests/unit/hr`; no failure outside the baseline.
5. Mark T18 `DONE`.

**Done when**: `BT tests/unit/hr/test_employee_rates.py` exits 0.

### T19: Add Work FE columns and response fields

**Why**: Work needs storage for the inputs and a contract for the derived amounts.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/complaint/models/payment.py`, `backend/services/complaint/schemas/payment.py`, `backend/tests/unit/complaint/test_payment_fe_fees.py`

**Steps**:
1. Write failing tests: `PaymentResponse` for 300 / 5 / 20 dumps `feFee`, `feConvRate`, `convKms`, `feConv` `100.00`, `totalFeFees` `400.00`; create and update requests accept `convKms`, reject `-1`, `100000` and `1.234`.
2. Run `BT tests/unit/complaint/test_payment_fe_fees.py`; the new cases fail.
3. Add `fe_fee`, `fe_conv_rate`, `conv_kms` as nullable `Numeric(10, 2)`. Requests: `conv_kms` with `ge=0, le=Decimal("99999.99"), decimal_places=2, alias="convKms"`. Response: the three stored fields plus `computed_field`s `feConv` and `totalFeFees` using `compute_fe_amounts`.
4. Run `RESET`, then `BT tests/unit/complaint`; no failure outside the baseline.
5. Run `/aicodepath-verify` for Batch 3 and `CHECK`.
6. Mark T19 `DONE`.
7. With the owner's confirmation, commit Batch 3: `feat: add rate columns, migration, position pay rule and expense counter`.

**Done when**: `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0; `CHECK` exits 0.

## Batch 4

### T15: Issue running expense voucher numbers

**Why**: Voucher numbers must be consecutive.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/expense/services/expense_service.py`, `backend/tests/unit/expense/test_voucher_numbers.py`

**Steps**:
1. Write failing tests: two creates give `EXP-00001` and `EXP-00002`; a second tenant starts at `EXP-00001`; a create whose insert fails after numbering (monkeypatch the session's `flush` to raise) leaves no gap; 10 parallel creates on separate sessions give 10 distinct consecutive numbers.
2. Run `BT tests/unit/expense/test_voucher_numbers.py`; the new cases fail on random numbers.
3. Replace `_generate_request_number` with `async def _next_request_number(self, tenant_id: UUID) -> str` running `INSERT INTO expense_number_counters (tenant_id, last_number) VALUES (:tenant_id, 1) ON CONFLICT (tenant_id) DO UPDATE SET last_number = expense_number_counters.last_number + 1 RETURNING last_number`; format `f"EXP-{n:05d}"`. No separate commit, no fallback. Remove the unused `secrets` and `string` imports.
4. Run `BT tests/unit/expense`; no failure outside the baseline.
5. Mark T15 `DONE`.

**Done when**: `BT tests/unit/expense/test_voucher_numbers.py` exits 0.

### T17: Save client rates and tax defaults on create

**Why**: Add Client must store the rates; it currently drops the tax defaults as well.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/complaint/services/client_service.py`, `backend/tests/unit/complaint/test_client_rates.py`

**Steps**:
1. Write failing tests: `create` stores the four rates, `default_tax_type` and `default_tax_rate`; an omitted tax type is stored as `NONE`; `update` changes a rate, clears one with explicit `null`, and keeps omitted ones.
2. Run `BT tests/unit/complaint/test_client_rates.py`; the create cases fail. The update cases are guards that already pass.
3. Pass the six values in `create()`, with `default_tax_type=data.default_tax_type or "NONE"`. `update()` already uses `exclude_unset` and needs no change.
4. Run `BT tests/unit/complaint/test_client_rates.py`; it passes.
5. Mark T17 `DONE`.

**Done when**: `BT tests/unit/complaint/test_client_rates.py` exits 0.

### T26: Return rates from the employee API

**Why**: The screens and the Work preview read the rates.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/hr/api/employees.py`, `backend/tests/unit/hr/test_employee_rates.py`

**Steps**:
1. Write failing tests: employee responses include `ratePerCase` and `convRate`; `GET /employees/field-executives` returns the rates with `salary: null`, even for a row that still has a salary.
2. Run `BT tests/unit/hr/test_employee_rates.py`; the new cases fail.
3. Add both fields in `_employee_to_response`; in `list_field_executives` use `model_copy(update={"salary": None})`.
4. Run `BT tests/unit/hr/test_employee_rates.py`; it passes.
5. Mark T26 `DONE`.

**Done when**: `BT tests/unit/hr/test_employee_rates.py` exits 0.

### T27: Filter employees by role in the service

**Why**: Filtering must happen before counting and paging.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/hr/schemas/employee.py`, `backend/services/hr/services/employee_service.py`, new `backend/tests/unit/hr/test_employee_role_filter.py`

**Steps**:
1. Write failing tests: with two `EMPLOYEE` and one `MANAGER`, filtering `MANAGER` gives 1 with total 1; page size 1 on `EMPLOYEE` still reports total 2; a revoked role does not match; a role held in another tenant does not match; an unknown code gives nothing; role combined with search narrows further.
2. Run `BT tests/unit/hr/test_employee_role_filter.py`; it fails.
3. Add `role: str | None` to `EmployeeFilters`. In `list_employees` add an `EXISTS` over `table("user_tenant_roles", ...)` joined to `table("roles", ...)` with tenant, `revoked_at IS NULL` and the code as bound parameters. No import from `services.auth`.
4. Run `BT tests/unit/hr/test_employee_role_filter.py`; it passes.
5. Mark T27 `DONE`.

**Done when**: `BT tests/unit/hr/test_employee_role_filter.py` exits 0.

### T28: Copy executive rates onto Work records

**Why**: FE Fees and FE Conv Rate default from the executive and then stay fixed.
**Agent**: aicodepath-fastapi-expert
**Reviewer**: aicodepath-code-reviewer
**Files**: `backend/services/complaint/services/payment_service.py`, `backend/tests/unit/complaint/factories.py`, `backend/tests/unit/complaint/test_payment_fe_fees.py`, `backend/tests/unit/complaint/test_payments_api.py`, `backend/tests/unit/complaint/test_payment_service.py`

**Steps**:
1. Extend `create_executive` with `rate_per_case`, `conveyance_rate` and `user_id` arguments. Write failing tests: create copies 300 and 5 and, with 20 KMs, reports 100 and 400; `conv_kms` is stored; a later employee rate change does not alter the record; changing the executive overwrites both, even with `None`; a blank stored value is filled on the next save (D3); create with an unknown, deleted or other-tenant executive raises `BusinessRuleViolationException` and stores nothing; updating a record whose unchanged executive was deleted succeeds; an executive without rates saves with `fe_fee` and `fe_conv_rate` `None` (D2); through the API, `feFee: "999"` in a create is ignored and the executive's rate is stored, and an unknown executive returns `422`.
2. Run `BT tests/unit/complaint/test_payment_fe_fees.py`; the new cases fail.
3. Extend `_employees_table` with `tenant_id`, `is_deleted`, `rate_per_case`, `conveyance_rate`; add a rate lookup by tenant that skips deleted rows. `create()`: require the executive, copy both rates, and pass `conv_kms=data.conv_kms`. `update()`: decide "executive changed" before the field loop; after it, overwrite both (required) or fill only blanks (optional).
4. Replace the random executive IDs in the two existing test files with `create_executive`. Run `BT tests/unit/complaint`; no failure outside the baseline.
5. Run `/aicodepath-verify` for Batch 4 and `CHECK`.
6. Mark T28 `DONE`.
7. With the owner's confirmation, commit Batch 4: `feat: add running voucher numbers, rate copying, client rate saving and role filtering`.

**Done when**: `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0; `CHECK` exits 0.

## Batch 5

### T13: Enable pay fields by position on the employee form

**Why**: Field Executives have rates instead of a salary.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/services/hr/types.ts`, `frontend/src/components/employees/EmployeeForm.tsx`, `frontend/tests/components/employees/EmployeeForm.test.tsx`

**Steps**:
1. Write failing tests: with position `Field Executive`, Salary is disabled and shows empty, Rate per Case and Conv Rate are enabled; any other position is the reverse; a typed salary reappears after switching away and back; submit sends `salary: null` for a Field Executive and `ratePerCase: null, convRate: null` otherwise; editing an employee pre-fills the rates; a rate that is negative, over `99999999.99` or has 3 decimals shows a message and the save is not called.
2. Run `FT tests/components/employees/EmployeeForm.test.tsx`; the new cases fail.
3. Add `ratePerCase` and `convRate` (`string | null`) to the request types (T3 added them to `Employee`). Derive `isFieldExecutive` from the selected position title and add the two number inputs (min 0, step 0.01) beside Salary.
4. Run `FT tests/components/employees/EmployeeForm.test.tsx`; it passes.
5. Mark T13 `DONE`.

**Done when**: `FT tests/components/employees/EmployeeForm.test.tsx` exits 0.

### T14: Add the role filter control

**Why**: A requested change.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/components/employees/EmployeeFilters.tsx`, `frontend/src/app/(app)/dashboard/employees/page.tsx`, new `frontend/tests/components/employees/EmployeeFilters.test.tsx`

**Steps**:
1. Write failing tests: an `All Roles` select lists the roles with `formatRoleLabel` labels; choosing one puts `role=<CODE>` in the URL and resets paging the way the other filters do; `All Roles` removes it; if roles fail to load, an error message is shown. The list includes every role, Super Admin too, because it only filters (D9 concerns assigning).
2. Run `FT tests/components/employees/EmployeeFilters.test.tsx`; it fails because there is no such control.
3. Add `role?: string` to the page's `searchParams` type and the select to `EmployeeFilters`, loading roles through `roleService`.
4. Run `FT tests/components/employees/EmployeeFilters.test.tsx`; it passes.
5. Mark T14 `DONE`.

**Done when**: `FT tests/components/employees/EmployeeFilters.test.tsx` exits 0.

### T24: Add the Commercials block to the client form

**Why**: A requested change.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/services/complaint/clientService.ts`, `frontend/src/app/(app)/dashboard/clients/ClientsPageClient.tsx`, new `frontend/tests/pages/clientsPage.test.tsx`

**Steps**:
1. Write failing tests: the form has a `Commercials` block with `2 Wh Rate`, `4 Wh Rate`, `Comm Rate`, `Conv Rate`, for both Client and Financer; create sends the typed values and `null` for blanks; edit pre-fills them; clearing one sends `null`; a value that is negative, over `99999999.99` or has 3 decimals shows a message and the save is not called.
2. Run `FT tests/pages/clientsPage.test.tsx`; it fails.
3. Add the four `string | null` fields to the client types and the block of number inputs (min 0, step 0.01).
4. Run `FT tests/pages/clientsPage.test.tsx`; it passes.
5. Mark T24 `DONE`.

**Done when**: `FT tests/pages/clientsPage.test.tsx` exits 0.

### T31: Accept `role` on the employee list endpoint

**Why**: Connects the screen to the service filter.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/hr/api/employees.py`, `backend/tests/unit/hr/test_employee_role_filter.py`

**Steps**:
1. Write failing test: `GET /employees?role=MANAGER` returns only the manager with total 1.
2. Run `BT tests/unit/hr/test_employee_role_filter.py`; the new case fails.
3. Add the `role` query parameter and pass it into `EmployeeFilters`.
4. Run `BT tests/unit/hr/test_employee_role_filter.py`; it passes.
5. Mark T31 `DONE`.

**Done when**: `BT tests/unit/hr/test_employee_role_filter.py` exits 0.

### T20: Add the Field Executive Fees block to the Work form

**Why**: Users enter Conv KMs and see the fees.
**Agent**: aicodepath-react-expert
**Reviewer**: aicodepath-frontend-architect
**Files**: `frontend/src/services/complaint/paymentService.ts`, `frontend/src/app/(app)/dashboard/payments/PaymentsPageClient.tsx`, `frontend/tests/pages/paymentsPage.test.tsx`

**Steps**:
1. Write failing tests: choosing an executive with rates 300 and 5 fills FE Fees and FE Conv Rate (disabled); 20 KMs shows FE Conv `100.00` and Total FE Fees `400.00`; an executive without rates shows `Rates not set for this executive` and Save stays enabled; editing a record with the same executive shows the stored 250 although the employee rate is 300; changing the executive loads the new rates and recalculates; a blank stored value shows the employee's current rate; Conv KMs ignores letters; submit sends `convKms: null` when blank and never sends `feFee` or `feConvRate`.
2. Run `FT tests/pages/paymentsPage.test.tsx`; the new cases fail.
3. Add `feFee, feConvRate, convKms, feConv, totalFeFees` (`string | null`) to the Work type and `convKms` to the request types. Add the block under Executive; preview with `computeFeFees`. Conv KMs is a text input (`inputMode="decimal"`) that accepts only `^(\d{1,5}(\.\d{0,2})?)?$`.
4. Run `FT tests/pages/paymentsPage.test.tsx`; it passes.
5. Run `/aicodepath-verify` for Batch 5 and `CHECK`.
6. Mark T20 `DONE`.
7. With the owner's confirmation, commit Batch 5: `feat: add pay fields, Work FE fee block, Commercials form and role filter control`.

**Done when**: `FT tests/pages/paymentsPage.test.tsx` exits 0; `CHECK` exits 0.

## Batch 6

### T21: Show rates on the employee profile

**Why**: A Field Executive's profile must show rates in place of Salary.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/components/employees/EmployeeProfile.tsx`, new `frontend/tests/components/employees/EmployeeProfile.test.tsx`

**Steps**:
1. Write failing test: a Field Executive shows Rate per Case and Conv Rate and no Salary row; any other position shows Salary and no rates.
2. Run `FT tests/components/employees/EmployeeProfile.test.tsx`; it fails.
3. Switch the rows on `positionTitle === 'Field Executive'`, following the Salary row's formatting and visibility rule.
4. Run `FT tests/components/employees/EmployeeProfile.test.tsx`; it passes.
5. Mark T21 `DONE`.

**Done when**: `FT tests/components/employees/EmployeeProfile.test.tsx` exits 0.

### T22: Apply the role filter to the employee list

**Why**: The control from T14 must filter the table.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/components/employees/EmployeeList.tsx`, `frontend/src/services/hr/types.ts`, new `frontend/tests/components/employees/EmployeeList.test.tsx`

**Steps**:
1. Write failing test: with `searchParams.role = 'MANAGER'` the employee service is called with `role: 'MANAGER'`; without it, no `role` is sent.
2. Run `FT tests/components/employees/EmployeeList.test.tsx`; it fails.
3. Add `role?: string` to the `EmployeeFilters` type and set it from `searchParams` where the other filters are built.
4. Run `FT tests/components/employees/EmployeeList.test.tsx`; it passes.
5. Mark T22 `DONE`.

**Done when**: `FT tests/components/employees/EmployeeList.test.tsx` exits 0.

### T23: Make Conv KMs read-only for Field Executive users

**Why**: Field Executives may see Conv KMs but not change it.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/app/(app)/dashboard/payments/PaymentsPageClient.tsx`, `frontend/tests/pages/paymentsPage.test.tsx`

**Steps**:
1. Write failing tests (mock `employeeService.me`): a Field Executive gets a read-only Conv KMs; a rejection with `status === 404` leaves it editable; any other error keeps it read-only and shows the error; a Super Admin gets an editable field and `me` is not called.
2. Run `FT tests/pages/paymentsPage.test.tsx`; the new cases fail.
3. Implement with `employeeService.me` and the auth store's role check. While the check is pending the field is read-only.
4. Run `FT tests/pages/paymentsPage.test.tsx`; it passes.
5. Mark T23 `DONE`.

**Done when**: `FT tests/pages/paymentsPage.test.tsx` exits 0.

### T25: Return client names in the invoice list

**Why**: The Client Name column needs data.
**Agent**: aicodepath-fastapi-expert
**Files**: `backend/services/billing/services/invoice_service.py`, `backend/services/billing/api/invoices.py`, `backend/tests/conftest.py`, new `backend/tests/unit/billing/__init__.py`, new `backend/tests/unit/billing/test_invoice_client_name.py`

**Steps**:
1. Register the billing models in `conftest.py`'s `async_engine`. Write failing tests: the list endpoint (standalone app, like `payments_client`) returns `clientName`; a client of another tenant with that ID is not used; a missing client gives `null`.
2. Run `RESET`, then `BT tests/unit/billing/test_invoice_client_name.py`; it fails because `clientName` is absent.
3. Add `get_client_names(client_ids, tenant_id) -> dict[UUID, str]`: one query through `table("clients", ...)`, filtered by tenant. In `list_invoices` only, add `clientName` to each item.
4. Run `BT tests/unit/billing/test_invoice_client_name.py`; it passes.
5. Mark T25 `DONE`.

**Done when**: `BT tests/unit/billing/test_invoice_client_name.py` exits 0.

### T32: Block Field Executives from changing Conv KMs

**Why**: The read-only field can be bypassed through the API.
**Agent**: aicodepath-fastapi-expert
**Reviewer**: aicodepath-security-engineer
**Files**: `backend/services/complaint/services/payment_service.py`, `backend/services/complaint/api/payments.py`, new `backend/tests/unit/complaint/test_payment_fe_permissions.py`

**Steps**:
1. Write failing API tests: a Field Executive gets `403` creating with `convKms` and `201` without it; `403` changing or clearing it on update, `200` omitting it or resending the stored value (`20` against `20.00`, or `null` against `null`); back-office users, a Super Admin with a Field Executive record and a user with no employee record are allowed. After a `403`, the stored record is unchanged.
2. Run `BT tests/unit/complaint/test_payment_fe_permissions.py`; the `403` cases fail.
3. Add `is_field_executive_user(user_id, tenant_id) -> bool` (join `employees` and `positions` through `table()`, skipping deleted rows). In the create and update routes, raise `AuthzInsufficientPermissionException` before saving, unless the caller has `SUPER_ADMIN`.
4. Run `BT tests/unit/complaint`; no failure outside the baseline.
5. Run `/aicodepath-verify` for Batch 6 and `CHECK`.
6. Mark T32 `DONE`.
7. With the owner's confirmation, commit Batch 6: `feat: show rates, apply role filter, add invoice client names and restrict Conv KMs`.

**Done when**: `BT tests/unit/complaint/test_payment_fe_permissions.py` exits 0; `CHECK` exits 0.

## Batch 7

### T5: Change the invoice list columns

**Why**: The list must show the client and the GST split, without Due Date.
**Agent**: aicodepath-frontend-architect
**Files**: `frontend/src/app/(app)/dashboard/invoices/page.tsx`, `frontend/src/services/billing/types.ts`, new `frontend/tests/pages/invoicesPage.test.tsx`

**Steps**:
1. Write failing test (wrap in a `QueryClientProvider`, mock the billing service with two invoices): headers are exactly `Invoice #, Created, Client Name, Title, Currency, Invoice Amount, GST Amount, Total Invoice Amount, Status`; no `Due Date`; the three amounts come from `subtotal`, `taxAmount`, `totalAmount`; `clientName: null` shows `—`.
2. Run `FT tests/pages/invoicesPage.test.tsx`; it fails on the headers.
3. Add `clientName?: string | null` to `Invoice`; reorder and add the columns using the existing `formatCurrency`.
4. Run `FT tests/pages/invoicesPage.test.tsx`; it passes.
5. Mark T5 `DONE`.

**Done when**: `FT tests/pages/invoicesPage.test.tsx` exits 0.

### T29: Extend the Work export and search hint

**Why**: The FE values appear in the Excel export (D4), and users need to know UTR is searchable.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/app/(app)/dashboard/payments/PaymentsPageClient.tsx`, `frontend/tests/pages/paymentsPage.test.tsx`

**Steps**:
1. Write failing tests: the search placeholder matches both `Search payments` and `UTR`; exported rows contain `FE Fees`, `FE Conv Rate`, `Conv KMs`, `FE Conv`, `Total FE Fees` (mock the spreadsheet library the page already uses).
2. Run `FT tests/pages/paymentsPage.test.tsx`; the new cases fail.
3. Update the placeholder and add the five export columns, blank when the value is `null`.
4. Run `FT tests/pages/paymentsPage.test.tsx`; it passes.
5. Mark T29 `DONE`.

**Done when**: `FT tests/pages/paymentsPage.test.tsx` exits 0.

### T30: Rename the expense approvals column to Voucher #

**Why**: PRD D8.
**Agent**: aicodepath-react-expert
**Files**: `frontend/src/app/(app)/dashboard/expenses/approvals/page.tsx`, new `frontend/tests/pages/expenseApprovalsPage.test.tsx`

**Steps**:
1. Write failing test: the table has a `Voucher #` header and no `Request #`.
2. Run `FT tests/pages/expenseApprovalsPage.test.tsx`; it fails.
3. Change the header text.
4. Run `FT tests/pages/expenseApprovalsPage.test.tsx`; it passes.
5. Run `/aicodepath-verify` for Batch 7 and `CHECK`.
6. Mark T30 `DONE`.
7. With the owner's confirmation, commit Batch 7: `feat: add invoice list columns, Work export columns and Voucher # header`.

**Done when**: `FT tests/pages/expenseApprovalsPage.test.tsx` exits 0; `CHECK` exits 0.

## Batch 8

### T33: Walk through the PRD on a local stack and run acceptance

**Why**: Proves the parts work together, including the migration against real service code.
**Agent**: aicodepath-qa
**Files**: `aicodepath-docs/task/2026-12-08-operations-enhancements-tasks.md`

**Steps**:
1. Rebuild and start the local stack: `docker compose -f docker-compose.yml -f docker-compose.dev.yml -f docker-compose.override.yml up -d --build`.
2. Apply migrations to the local database on port 5434 with an explicit `DATABASE_URL`. Check that the 9 new columns and the counter table there match the models.
3. At `http://localhost:3002`, check each PRD acceptance item and note pass or fail with what was seen. The Field Executive restriction on Conv KMs is covered by T32's tests, because no Field Executive login can open Work today.
4. Run `/aicodepath-verify`: all checks, no regressions. Record the batch reviews and the security review of T32.
5. Run `cd frontend && npm run build` and `CHECK`.
6. Run `/aicodepath-acceptance`: every design section 8 criterion, one by one. Ask the owner to check the seven changes on screen (PRD User Acceptance).
7. Mark T33 `DONE`.
8. With the owner's confirmation, commit: `docs: operations enhancements acceptance`. Push and open the pull request only on a further confirmation.

**Done when**: every PRD functional and quality item and design section 8 criterion is recorded as passed with evidence; the owner has confirmed the seven screens; `CHECK` and the build exit 0.

---

## Branch Lifecycle

- [x] Branch `feature/operations-enhancements` created from `main` (`6ebcb3b`). No separate worktree.
- [x] Commit: documents and frontend baseline (`97a34b0`)
- [x] Commit: plan and task files (`488117f`)
- [x] Commit: T2 — Super Admin dropdown fix (`0591295`)
- [x] Commit: Batch 1 — T1, T3, T4 (`6448276`)
- [x] Commit: Batch 2 — T6, T7, T8, T9, T12 (`7b234f3`)
- [x] Commit: Batch 3 — T10, T11, T16, T18, T19 (`0d2d493`)
- [x] Commit: Batch 4 — T15, T17, T26, T27, T28 (`3a864bb`)
- [x] Commit: Batch 5 — T13, T14, T20, T24, T31 (`6212216`)
- [x] Commit: Batch 6 — T21, T22, T23, T25, T32 (`e193488`)
- [x] Commit: Batch 7 — T5, T29, T30 (`5ac617b`)
- [ ] Commit: Batch 8 — T33
- [ ] Merge feature branch -> main
- [ ] Remove worktree (N/A: none created)
- [ ] Clear active-worktree.json (N/A if absent)

## Sprint Acceptance

> HARD GATE — Every item verified with evidence (git hash, test output, or explicit confirmation).

- [ ] All batch commits confirmed (hashes listed in Branch Lifecycle above)
- [ ] Feature branch merged to main (merge commit hash: ___)
- [ ] git worktree remove confirmed (N/A)
- [ ] active-worktree.json cleared
- [ ] No new test failures or type errors on main (`CHECK` output attached)
- [x] Acceptance criteria from design section 8 verified one by one (11 of 11, see the acceptance record; owner confirmed the seven screens 2026-12-10)

## Worktree recommendation

The plan touches well over 3 files. They are already isolated on `feature/operations-enhancements`, so a separate worktree is optional.
