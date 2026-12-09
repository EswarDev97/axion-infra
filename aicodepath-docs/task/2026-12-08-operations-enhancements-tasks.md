# Tasks: Operations Enhancements

Design: `aicodepath-docs/design/2026-12-08-operations-enhancements-design.md`
Plan: `aicodepath-docs/plan/2026-12-08-operations-enhancements-plan.md`

`BT`, `FT`, `RESET` and `CHECK` are defined in the plan under "Running the commands". Safety rules there apply to every task.

| Task | Agent | Content | DoD | Depends | Batch | Status |
|------|-------|---------|-----|---------|-------|--------|
| T1 | aicodepath-test-engineer | [SPIKE] Backend test environment and baseline | `RESET` exits 0; `BT tests/unit/complaint tests/unit/hr tests/unit/expense` ends in a summary with no collection errors; baseline file exists; ADR says `proceed` | — | 1 | DONE |
| T2 | aicodepath-react-expert | Commit the Super Admin dropdown fix with a test | `FT tests/components/employees/EmployeeForm.test.tsx` exits 0; its commit lists exactly 2 files | — | 1 | DONE |
| T3 | aicodepath-typescript-expert | FE fee preview calculation and employee rate types | `FT tests/utils/feFees.test.ts` exits 0; `tsc --noEmit` reports nothing for that file | — | 1 | DONE |
| T4 | aicodepath-react-expert | Shared role label helper | `FT tests/utils/roleLabels.test.ts` exits 0 | — | 1 | DONE |
| T5 | aicodepath-frontend-architect | Invoice list columns | `FT tests/pages/invoicesPage.test.tsx` exits 0 | T25 | 7 | DONE |
| T6 | aicodepath-test-engineer | Baseline comparison script | `bash aicodepath-docs/baseline/check-baseline.test.sh` exits 0; `CHECK` exits 0 | T1 | 2 | DONE |
| T7 | aicodepath-database-architect | [SPIKE] Rehearsal copy and merge downgrade probe | `alembic current` on the copy lists both revisions as head; ADR records the probe result | T1 | 2 | DONE |
| T8 | aicodepath-python-expert | FE amount calculation | `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0 | T1 | 2 | DONE |
| T9 | aicodepath-fastapi-expert | Work search by UTR number | `BT tests/unit/complaint/test_payment_utr_search.py` exits 0 | T1 | 2 | DONE |
| T10 | aicodepath-python-expert | Expense number counter model | `BT tests/unit/expense/test_voucher_numbers.py` exits 0 | T1 | 3 | DONE |
| T11 | aicodepath-fastapi-expert | Client rate columns and validation | `BT tests/unit/complaint/test_client_rates.py` exits 0 | T1 | 3 | DONE |
| T12 | aicodepath-fastapi-expert | Employee rate columns and validation | `BT tests/unit/hr/test_employee_rates.py` exits 0 | T1 | 2 | DONE |
| T13 | aicodepath-react-expert | Employee form pay fields by position | `FT tests/components/employees/EmployeeForm.test.tsx` exits 0 | T2, T3, T26 | 5 | DONE |
| T14 | aicodepath-react-expert | Role filter control | `FT tests/components/employees/EmployeeFilters.test.tsx` exits 0 | T4 | 5 | DONE |
| T15 | aicodepath-fastapi-expert | Running expense voucher numbers | `BT tests/unit/expense/test_voucher_numbers.py` exits 0 | T10 | 4 | DONE |
| T16 | aicodepath-database-architect | Migration merging both heads | `alembic heads` prints 1 line; upgrade, downgrade, upgrade exits 0 on the copy; new columns are nullable `numeric(10,2)` | T7 | 3 | DONE |
| T17 | aicodepath-fastapi-expert | Save client rates and tax defaults | `BT tests/unit/complaint/test_client_rates.py` exits 0 | T11 | 4 | DONE |
| T18 | aicodepath-fastapi-expert | Position pay rule on the server | `BT tests/unit/hr/test_employee_rates.py` exits 0 | T12 | 3 | DONE |
| T19 | aicodepath-fastapi-expert | Work FE columns and response fields | `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0; `CHECK` exits 0 | T8 | 3 | DONE |
| T20 | aicodepath-react-expert | Field Executive Fees block on the Work form | `FT tests/pages/paymentsPage.test.tsx` exits 0; `CHECK` exits 0 | T3, T26, T28 | 5 | DONE |
| T21 | aicodepath-react-expert | Rates on the employee profile | `FT tests/components/employees/EmployeeProfile.test.tsx` exits 0 | T3, T26 | 6 | DONE |
| T22 | aicodepath-react-expert | Employee list applies the role filter | `FT tests/components/employees/EmployeeList.test.tsx` exits 0 | T13, T14, T31 | 6 | DONE |
| T23 | aicodepath-react-expert | Conv KMs read-only for Field Executive users | `FT tests/pages/paymentsPage.test.tsx` exits 0 | T20 | 6 | DONE |
| T24 | aicodepath-react-expert | Commercials block on the client form | `FT tests/pages/clientsPage.test.tsx` exits 0 | T17 | 5 | DONE |
| T25 | aicodepath-fastapi-expert | Client names in the invoice list API | `BT tests/unit/billing/test_invoice_client_name.py` exits 0 | T1 | 6 | DONE |
| T26 | aicodepath-fastapi-expert | Employee API returns rates | `BT tests/unit/hr/test_employee_rates.py` exits 0 | T18 | 4 | DONE |
| T27 | aicodepath-fastapi-expert | Role filter in the employee service | `BT tests/unit/hr/test_employee_role_filter.py` exits 0 | T18 | 4 | DONE |
| T28 | aicodepath-fastapi-expert | Copy executive rates onto Work records | `BT tests/unit/complaint/test_payment_fe_fees.py` exits 0; `CHECK` exits 0 | T9, T12, T19 | 4 | DONE |
| T29 | aicodepath-react-expert | Work export columns and search hint | `FT tests/pages/paymentsPage.test.tsx` exits 0 | T23 | 7 | DONE |
| T30 | aicodepath-react-expert | Voucher # column header | `FT tests/pages/expenseApprovalsPage.test.tsx` exits 0; `CHECK` exits 0 | T15 | 7 | DONE |
| T31 | aicodepath-fastapi-expert | `role` query parameter on the employee list | `BT tests/unit/hr/test_employee_role_filter.py` exits 0 | T26, T27 | 5 | DONE |
| T32 | aicodepath-fastapi-expert | Block Field Executives from changing Conv KMs | `BT tests/unit/complaint/test_payment_fe_permissions.py` exits 0; `CHECK` exits 0 | T28 | 6 | DONE |
| T33 | aicodepath-qa | PRD walkthrough on a local stack and acceptance | PRD functional and quality items and design section 8 criteria pass with evidence; owner confirmed the seven screens; `CHECK` and `npm run build` exit 0 | T5, T6, T16, T21, T22, T24, T25, T29, T30, T31, T32 | 8 | TODO |
