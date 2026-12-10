# Acceptance Record: Operations Enhancements

**Date**: 2026-12-09
**Branch**: `feature/operations-enhancements` (base `main` `6ebcb3b`, last batch commit `5ac617b`)
**Scope**: local only. Nothing was deployed. No production system was touched.
**Status**: all automated and API-level checks pass, and the owner confirmed all seven changes on screen at the local frontend on 2026-12-10.

## 1. Design section 8 criteria (11 of 11 pass)

Each command was run exactly as written in the design, one after another. Machine-readable copy: `2026-12-08-operations-enhancements-acceptance-report.json`.

| # | Criterion | Result |
|---|-----------|--------|
| 1 | Client rates save, reload, update; tax defaults kept | exit 0, 37 passed |
| 2 | Role filter returns only that role, correct total | exit 0, 10 passed |
| 3 | Position rule clears salary or rates | exit 0, 35 passed |
| 4 | Part of a UTR number finds the record | exit 0, 3 passed |
| 5 | 300 / 5 / 20 gives 100 and 400; saved values survive a rate change | exit 0, 46 passed |
| 6 | A Field Executive cannot change Conv KMs through the API | exit 0, 15 passed |
| 7 | Invoice list returns the client name | exit 0, 5 passed |
| 8 | Expense numbers consecutive, including parallel saves | exit 0, 8 passed |
| 9 | Invoice columns, Work FE block, employee field enabling | exit 0, 3 files, 83 tests passed |
| 10 | One migration head | exit 0 |
| 11 | No new test failures or type errors (`check-baseline.sh`) | exit 0: vitest 77 of 77, type errors 142 of 142, pytest 60 of 60 |

Also run: `cd frontend && npm run build` exit 0. Debug audit of lines added since `main` (console.log, debugger, print, breakpoint): clean.

## 2. PRD walkthrough on the local stack

Run through the gateway at `http://localhost:3001/api/v1` with real logins and labelled test data (prefix `T33-`). 27 checks, 27 pass.

| PRD item | Seen |
|----------|------|
| Four client rates save and reload | 150.50 / 250.00 / 400.25 / 7.50 returned |
| Client rates can be edited and cleared | 2 Wheeler 160, Conv Rate cleared, others unchanged |
| Employee Field Executive: salary dropped, rates kept | salary null, 20, 5 |
| Employee other position: salary kept, rates dropped | 40000, null, null |
| Changing position to Field Executive, and back | salary nulled and rates kept; then rates cleared and salary kept |
| Role filter with a correct total | EMPLOYEE 7 of 7, HR_ADMIN 2 of 2, WINGS_MANAGER 0 of 0 (page size 1 gives the same totals) |
| Work: 300 / 5 / 20 | FE Conv 100, Total FE Fees 400, rates copied from the employee at save |
| Changing employee rates leaves a saved Work unchanged | saved Work still 300 / 5 / 400 after the employee moved to 777 / 9 |
| UTR partial search | a fragment finds one Work; the shared prefix finds both |
| Invoice list | Client Name returned; Invoice Amount 1000 + GST 180 = Total 1180 |
| Voucher numbers | EXP-00001 then EXP-00002; ten parallel saves got ten distinct consecutive numbers |
| Field Executive cannot change Conv KMs | refused with "Field Executives cannot change Conv KMs" on create, change and clear; re-sending the stored value is allowed; admin and a non-Field-Executive may set it; stored value unchanged after the refusals |

Method note for the last row: the local Employee role has no Work permissions, so that login is stopped earlier by the general permission gate (recorded as a control). The restriction was exercised with a Field Executive whose role has Work permissions.

## 3. Not run, or not done as planned

| Item | Why |
|------|-----|
| On-screen check at `http://localhost:3002` by Claude | Needed a browser the owner selects, so it was not done by Claude. The owner checked all seven screens and approved them on 2026-12-10. |
| Reviewer steps T20 (frontend-architect) and T32 (security-engineer), batch reviews, independent code review | The owner declined agents. Not done. T32 has its own tests and the live-stack check above. |
| GICL gate and `/simplify` | Not run. |
| Lint | Dropped by the owner. |
| Sprint archival, learn and checkpoint steps of the acceptance skill | The node tooling fails here (`better-sqlite3` missing), and the gate is not closed yet. |

## 4. Deviations and findings

1. **Subset stack.** Started postgres, redis, minio, auth, hr, complaint, billing, expense, gateway and frontend only. The other services are not involved in the seven changes.
2. **MinIO image.** The repo's MinIO Dockerfile downloads without `-f`; the download host now answers "410 Gone", so a fresh build produces an image whose binary is an HTML page. Worked around locally with a gitignored compose override using the upstream image. The Dockerfile is unchanged. Any fresh MinIO build, including on a server, would hit this.
3. **Migration chain does not match the models (existing on `main`).** A database built only from the migrations lacks columns that the `main` billing and expense models use and production has (for example `invoices.bill_date`, `invoice_items.item_name`, `expense_requests.due_date`, `expense_requests.collected_by`). On such a database, creating or listing invoices fails. The columns were added to the local database only so the screens work. Nothing was added to the branch. Worth a separate fix.
4. **Baseline count.** The PRD says 75 failures; the recorded baseline file says 77. CHECK compares against the file.
5. **Conv KMs for a Field Executive with a Manager role.** `GET /employees/me` returns 403 for that login, so by the owner's decision the Work form leaves Conv KMs editable. The API still refuses the change. The screen therefore shows a field that will be rejected on save.
6. **CHECK harness.** Three CHECK attempts failed before the passing run: tsc returned 2 because the build rewrote `tsconfig.tsbuildinfo` (`incremental` with `noEmit`), and vitest aborted twice with a Node runtime assertion (exit 134). A direct full vitest run and a later CHECK completed normally. No test result was involved.
7. **Local data.** The walkthrough left labelled `T33-` clients, employees, Works, an invoice and expenses in the local database.
