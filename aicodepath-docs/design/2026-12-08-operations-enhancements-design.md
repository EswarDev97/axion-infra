# Operations Enhancements — Design Document

**Date**: 2026-12-08
**Status**: DESIGN APPROVED
**CR**: CR-2026-12-08-operations-enhancements
**Trigger**: Feature request. PRD `aicodepath-docs/prds/operations-enhancements-v1.0-prd.md` (approved 2026-12-08, defaults D1–D9)
**Scope**: Next.js frontend; `hr`, `complaint`, `billing` and `expense` services; one Alembic migration

---

## 1. Problem Statement

- **Field Executive pay** cannot be recorded. Pay is per case plus conveyance, so it has to be worked out outside the app.
- **Client rates** are not stored on the client record.
- **Work search** cannot find a record by its UTR number.
- **Invoice list** hides the client and the GST split.
- **Expense numbers** are random (`EXP-` + 8 digits), so they give no order and no way to spot a missing voucher.
- **Employee list** cannot be filtered by role.

## 2. Exploration Findings

| Finding | Source | Impact on design |
|---------|--------|------------------|
| "Work" is the payment management feature | `frontend/src/app/(app)/dashboard/payments/`, `backend/services/complaint/` | FE fields go on `payments` |
| Work already joins the HR `employees` table through a SQLAlchemy `table()` reference | `services/complaint/services/payment_service.py` | Same pattern for reading rates |
| Search covers case reference and vehicle number only | `payment_service.py` `list()` | Add `utr_number` |
| Employee update ignores `null`, so salary cannot be cleared | `services/hr/services/employee_service.py` | Must distinguish omitted from `null` |
| Role is held in `user_tenant_roles`; active means `revoked_at IS NULL` | `services/hr/api/employees.py` `_get_employee_roles` | Role filter uses the same condition |
| The Field Executive lookup returns salary | `GET /employees/field-executives` | Stop returning it |
| Add Client drops `defaultTaxType` and `defaultTaxRate` | `services/complaint/services/client_service.py` `create()` | Fix with the rate fields |
| Invoice subtotal, tax and total are already stored; the list has no client name | `services/billing/` | UI change plus `clientName` |
| Expense numbers are generated randomly | `expense_service.py` `_generate_request_number` | Replace with a counter |
| The repo has two Alembic heads, `20260519_000000` and `20260825_000000`; both are applied on the server | `backend/alembic/versions/`, server `alembic_version` | New revision merges them |
| Server: 27 Field Executives, none with a salary; 16 expenses; 195 Work records | Read-only query, 2026-12-08 | D1 removes no data today |
| Server `permissions` and `role_permissions` are empty | Read-only query | Only `SUPER_ADMIN` passes permission checks |

## 3. Constraints Discovered

- Each service image contains only its own service and `shared`, so no cross-service ORM imports.
- The server's project folder is not a git repository. Deployment is file copy plus `docker compose build`.
- Python dependencies are unpinned.
- `next.config.js` ignores type errors at build time.
- Lint is not configured.
- `backend/pytest.ini` sets `--cov-fail-under=80`, so single-file runs need `--no-cov`.
- Test fixtures default to port 5432, which on the development machine belongs to another project.
- `tests/conftest.py` does not register billing models.
- `scripts/sql/init_database.sql` does not include recent modules, so it is left alone.
- Baseline before any change: 75 of 502 frontend tests fail and there are 142 type errors (139 in tests). Backend tests have not been run: pytest is not installed and there is no local database container.
- No permission changes in this release (owner's decision).

### Guideline waivers

The owner waived four rules for this release on 2026-12-08. All are pre-existing and unchanged by this work: deployment outside CI/CD, a database account shared by all services, secrets handling in the compose file, and container hardening (root user, untagged images). Follow-up details were reported to the owner and are deliberately not written here.

Also noted: `.aicodepath/guidelines/data-modeling-rules.json` is invalid JSON, so its checks were read as text.

## 4. Decision Log

| Decision | Options considered | Rationale |
|----------|--------------------|-----------|
| Services read each other's tables directly | Shared database / HTTP calls / calculate in browser | One transaction, existing precedent. HTTP adds failure modes; browser calculation trusts the client |
| Store `fe_fee`, `fe_conv_rate`, `conv_kms`; derive FE Conv and Total | Store three / store five / generated columns | Derived values cannot drift |
| Copy rates onto the Work record | Snapshot / read employee rates live | A later rate change must not alter saved cases |
| Per-tenant counter table for expense numbers | Counter table / Postgres sequence / `MAX()+1` | Rolls back with the insert and is safe under concurrency. A sequence is not per tenant; `MAX()+1` races |
| New migration merges both heads | Merge / keep two heads | `alembic upgrade head` works again |
| Server enforces the salary/rate rule | Server / form only | The form can be bypassed |
| Field Executive = position title `Field Executive` | Title / position code | Matches the existing executive dropdown and lookup |
| No permission changes | None / add back office / add back office and FEs | Owner's choice. The Conv KMs rule is built so it holds once access is granted |
| One query per page for invoice client names | Batch query / join / browser lookup | No per-row queries, and no 200-client ceiling |
| Run the migration from the workstation over an SSH tunnel | Tunnel / one-off container / hand-written SQL | Server images lack the synchronous driver Alembic needs |
| Acceptance compares against the baseline | Baseline / fix all existing failures | Existing failures are unrelated to this work |

## 5. Design Specification

### 5.1 Data and migration

New revision `backend/alembic/versions/20261208_000000_operations_enhancements.py`, with `down_revision = ("20260519_000000", "20260825_000000")`. Additive only.

| Table | Columns | Type |
|-------|---------|------|
| `clients` | `two_wheeler_rate`, `four_wheeler_rate`, `commercial_rate`, `conveyance_rate` | `NUMERIC(10,2) NULL` |
| `employees` | `rate_per_case`, `conveyance_rate` | `NUMERIC(10,2) NULL` |
| `payments` | `fe_fee`, `fe_conv_rate`, `conv_kms` | `NUMERIC(10,2) NULL` |
| `expense_number_counters` (new) | `tenant_id UUID PRIMARY KEY`, `last_number INTEGER NOT NULL` | |

Money values: 0 to 99,999,999.99. `conv_kms`: 0 to 99,999.99. At most 2 decimals. Validated in the request schemas.

### 5.2 API contracts

| API | Change |
|-----|--------|
| Client create, update, read | `twoWheelerRate`, `fourWheelerRate`, `commercialRate`, `convRate` |
| `GET /employees` | New query parameter `role` (role code), applied before count and paging |
| Employee create, update, read | `ratePerCase`, `convRate` |
| `GET /employees/field-executives` | Returns the rates; `salary` is always `null` |
| `GET /payments` | `search` also matches `utr_number` |
| Work create, update | Accepts `convKms` only. `feFee` and `feConvRate` are never accepted from the client |
| Work read | `feFee`, `feConvRate`, `convKms`, `feConv`, `totalFeFees` |
| Invoice list | `clientName` (`null` if the client no longer exists) |
| Expense create | `requestNumber` = `EXP-` + counter, zero-padded to at least 5 digits |

### 5.3 Server rules

**Employee position rule.** After a create or update is applied: if the resulting position is `Field Executive`, set `salary` to `null`; otherwise set `rate_per_case` and `conveyance_rate` to `null`. Use the request's set fields to tell "omitted" from "`null`".

**Role filter.** `EXISTS` over `user_tenant_roles` joined to `roles`, with tenant, `revoked_at IS NULL` and the role code as bound parameters.

**Rate copying.**

| Situation | Behaviour |
|-----------|-----------|
| Create | Copy both rates from the executive. `422` if the executive does not exist in the tenant or is deleted |
| Update, executive changed | Same as create; overwrite both |
| Update, executive unchanged | Fill each blank stored value from the executive's current rate; keep the rest. Never `422` |

**Amounts.** `feConv` = `fe_conv_rate × (conv_kms or 0)`, `ROUND_HALF_UP` to 2 decimals; `null` if the rate is `null`. `totalFeFees` = `fe_fee + feConv`; `null` if either is `null`. A rate of 0 is a value, not blank.

**Conv KMs restriction.** If the caller's employee record has position `Field Executive` and the caller is not `SUPER_ADMIN`: `403` on create with a non-null `convKms`, and on update when `convKms` differs from the stored value. A caller with no employee record is not a Field Executive.

**Invoice names.** One query for the page's client IDs, filtered by tenant, through a `table()` reference.

**Expense numbers.** `INSERT … ON CONFLICT (tenant_id) DO UPDATE SET last_number = last_number + 1 RETURNING last_number`, in the same transaction as the expense insert.

### 5.4 Screens

- **Client form:** a "Commercials" block with four number inputs. Clearing one on edit sends `null`.
- **Employee list:** "All Roles" filter kept in the URL, using the same role labels as the table (shared helper).
- **Employee form:** Rate per Case and Conv Rate beside Salary. Disabled fields appear empty, while typed values are kept in form state until save.
- **Employee profile:** Field Executives show the two rates in place of Salary.
- **Work form:** a "Field Executive Fees" block under Executive with FE Fees, FE Conv Rate, Conv KMs, FE Conv and Total FE Fees.
  - Preview follows the rate-copying rules and uses integer (`BigInt`) arithmetic to match server rounding.
  - Missing rate: "Rates not set for this executive". Save stays enabled.
  - Conv KMs is read-only for a Field Executive user, checked through `GET /employees/me` (`404` means not one). If the check fails, it stays read-only and shows the error.
  - Excel export gains the five columns. The search placeholder mentions UTR.
- **Invoice list:** Invoice # · Created · Client Name · Title · Currency · Invoice Amount · GST Amount · Total Invoice Amount · Status. `—` for a missing client.
- **Expense approvals:** "Request #" becomes "Voucher #".
- **D9:** the existing uncommitted edit hiding Super Admin in the Role dropdown is committed separately.

### 5.5 Errors

| Case | Result |
|------|--------|
| Value negative or over limit | `422`, shown in the form |
| Field Executive changes Conv KMs | `403` |
| Executive being set does not exist | `422`, nothing saved |
| Expense counter fails | Whole save fails; no random-number fallback |

### 5.6 Testing

Tests are written first.

- **Environment:** a virtual environment at `backend/.venv` and a dedicated Postgres container on port 5435. Never port 5432.
- **Backend:** amounts and rounding, rate copying, the `403`, the position rule, the role filter, UTR search, parallel expense saves, invoice client names, Add Client.
- **Existing tests to update:** `test_payments_api.py` and `test_payment_service.py` use random executive IDs, which the new `422` rejects. They need real employee rows.
- **Migration:** upgrade, downgrade and upgrade again from the server's two current revisions.
- **Frontend:** preview rounding, field enabling, invoice columns.
- **Walkthrough:** each PRD acceptance item on a local stack (`http://localhost:3002`).

### 5.7 Deployment

Starts only on the owner's confirmation.

1. Run checks against the baseline and a local production build.
2. Back up the database, archive the files being replaced, tag the running images.
3. Copy only this release's files.
4. Build `hr-service`, `complaint-service`, `billing-service`, `expense-service`, `frontend`.
5. Compare Python package versions in new and running images. Stop and ask if they differ.
6. Apply the migration over an SSH tunnel.
7. Restart one service at a time with `up -d --no-deps`, checking health and logs.
8. Verify the screens. The owner enters rates for the Field Executives.

**Rollback:** restore the tagged images. No database restore is needed because the schema change is additive.

## 6. Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| ⚠️ SPIKE: backend tests have never run on this machine | Medium | High: no safety net | First task: set up the environment and record a baseline |
| ⚠️ SPIKE: migration from two heads, including downgrade syntax | Medium | High: failed deployment | Rehearse on a schema-only copy of the server (needs the owner's OK) |
| Rebuild pulls newer Python packages | High | High: service fails | Compare versions before restarting; keep tagged images |
| Old Work records pick up today's rate when next saved (D3) | Certain | Medium | Accepted in the PRD |
| Saving a Field Executive clears salary (D1) | Low | Low: none recorded today | Accepted in the PRD |
| Redis is failing health checks on the server | Present | Medium | Not touched. The four backend services' `main.py` files do not reference it |
| Work and billing depend on tables they do not own | Low | Medium | Tests cover the columns read |

## 7. Appendix: Files Impact Summary

### New files
- `backend/alembic/versions/20261208_000000_operations_enhancements.py` — merge and schema change
- `backend/services/expense/models/expense_number_counter.py` — counter model
- `backend/tests/unit/complaint/{test_client_rates,test_payment_utr_search,test_payment_fe_fees,test_payment_fe_permissions}.py`
- `backend/tests/unit/hr/{test_employee_rates,test_employee_role_filter}.py`
- `backend/tests/unit/billing/test_invoice_client_name.py`
- `backend/tests/unit/expense/test_voucher_numbers.py`
- `frontend/tests/pages/invoicesPage.test.tsx`, `frontend/tests/components/employees/EmployeeForm.test.tsx`
- `aicodepath-docs/baseline/check-baseline.sh` — fails on any test failure or type error not in the baseline files

### Modified files
- `backend/services/complaint/`: `models/{client,payment}.py`, `schemas/{client,payment}.py`, `services/{client_service,payment_service}.py`, `api/payments.py`
- `backend/services/hr/`: `models/employee.py`, `schemas/employee.py`, `services/employee_service.py`, `api/employees.py`
- `backend/services/billing/`: `schemas/invoice.py`, `services/invoice_service.py`, `api/invoices.py`
- `backend/services/expense/`: `models/__init__.py`, `services/expense_service.py`
- `backend/tests/conftest.py` — register billing models; `tests/unit/complaint/{test_payments_api,test_payment_service}.py`
- `frontend/src/app/(app)/dashboard/`: `clients/ClientsPageClient.tsx`, `employees/page.tsx`, `payments/PaymentsPageClient.tsx`, `invoices/page.tsx`, `expenses/approvals/page.tsx`
- `frontend/src/components/employees/`: `EmployeeForm.tsx`, `EmployeeFilters.tsx`, `EmployeeList.tsx`, `EmployeeProfile.tsx`
- `frontend/src/services/`: `complaint/{clientService,paymentService}.ts`, `hr/types.ts`, `billing/types.ts`
- `frontend/tests/pages/paymentsPage.test.tsx`

### Unchanged (referenced only)
- `backend/shared/dependencies.py` — permission checks
- `api-gateway/` — no new routes
- `scripts/sql/init_database.sql`

## Section 8: Acceptance Criteria

Backend commands need the dedicated test database on port 5435.

| Criterion | Verification | Pass |
|-----------|--------------|------|
| Client rates save, reload and update; Add Client keeps tax defaults | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/complaint/test_client_rates.py` | [x] |
| Role filter returns only that role, with a correct total | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/hr/test_employee_role_filter.py` | [x] |
| Position rule clears salary or rates | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/hr/test_employee_rates.py` | [x] |
| Part of a UTR number finds the record | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/complaint/test_payment_utr_search.py` | [x] |
| Rate 300, Conv Rate 5, 20 KMs gives 100 and 400; saved values survive a rate change | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/complaint/test_payment_fe_fees.py` | [x] |
| A Field Executive cannot change Conv KMs through the API | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/complaint/test_payment_fe_permissions.py` | [x] |
| Invoice list returns the client name | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/billing/test_invoice_client_name.py` | [x] |
| Expense numbers are consecutive, including parallel saves | `cd backend && TEST_DATABASE_URL=postgresql+asyncpg://mindflow_test:mindflow_test@localhost:5435/mindflow_test .venv/bin/pytest --no-cov tests/unit/expense/test_voucher_numbers.py` | [x] |
| Invoice columns, Work FE block and employee field enabling | `cd frontend && npx vitest run tests/pages/invoicesPage.test.tsx tests/pages/paymentsPage.test.tsx tests/components/employees/EmployeeForm.test.tsx` | [x] |
| One migration head remains | `cd backend && test "$(.venv/bin/alembic heads \| wc -l)" -eq 1` | [x] |
| No new test failures or type errors | `bash aicodepath-docs/baseline/check-baseline.sh` | [x] |
