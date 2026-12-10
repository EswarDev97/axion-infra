# Mindflow Operations Enhancements - Product Requirements Document (PRD)

**Status:** Approved on 2026-12-08, including defaults D1 to D9

## Agreed defaults

These were proposed during requirements and approved with the PRD.

| # | Topic | Proposed |
|---|-------|----------|
| D1 | Employee moves to or from Field Executive | On save, the fields that are disabled are cleared. **This also removes any salary already recorded for a Field Executive** when that record is next saved. |
| D2 | Field Executive has no rates entered | Work can still be saved, with a warning. FE fee amounts stay blank, not zero. |
| D3 | Work record with no stored rate (including all old records) | It picks up the executive's current rate the next time it is saved. No bulk update. |
| D4 | FE fee values in the Work list and Excel export | Added to the Excel export only, not to the on-screen table. |
| D5 | Invoice "Client Name" | The name from Client Master, not the editable "Bill To" name. |
| D6 | Client Commercials | Optional, and shown for both the Client and Financer types. |
| D7 | Existing expenses | Keep their current numbers. |
| D8 | Expense number label | "Request #" is renamed to "Voucher #". |
| D9 | Uncommitted edit that hides Super Admin in the employee Role dropdown | Included in this release as a separate change. |

## Requirements Description

### Background
- **Business problem:** The app cannot record per-case and conveyance pay for Field Executives or client rates. The invoice list does not show the client or the GST split. Expense numbers are random.
- **Target users:** Admins, managers, back office users and Field Executives.
- **Value:** FE pay is calculated on each Work record, and billing and expense records are easier to read and trace.

### Feature Overview
- **Core features:** the seven changes below.
- **Not included:** using client rates in Work or invoices, FE payout or payroll processing, changes to quotes or the invoice PDF, and fixing existing server problems.
- **Typical scenario:** An admin sets a Field Executive's rates. A back office user adds Work, picks that executive and enters the KMs. The app shows the total FE fees.

### Detailed Requirements

#### 1. Client: Commercials (Add and Edit Client)
New section **Commercials** with **2 Wh Rate**, **4 Wh Rate**, **Comm Rate** and **Conv Rate**. Numbers of zero or more, up to 2 decimals. The rates are saved and shown only.

#### 2. Employees: filter by Role
Add a **Role** filter that works together with the existing search and filters. Role names match the Role column.

#### 3. Employees: Field Executive pay (Add and Edit Employee)

| Position | Salary | Rate per Case | Conv Rate (per km) |
|----------|--------|---------------|--------------------|
| Field Executive | Disabled | Enabled | Enabled |
| Any other | Enabled | Disabled | Disabled |

The fields switch as soon as the position is changed. Rates are optional numbers of zero or more, up to 2 decimals. The employee profile shows the two rates for Field Executives.

#### 4. Work: search by UTR Number
The Work search box also matches **UTR Number** (part of the number is enough). Case Reference and Vehicle Reg. No. search stays as it is.

#### 5. Work: FE fees (Add and Edit Work)

| Field | Editable | Value |
|-------|----------|-------|
| FE Fees | No | Executive's Rate per Case |
| FE Conv Rate | No | Executive's Conv Rate |
| Conv KMs | Yes, except by Field Executives | Number of zero or more, up to 2 decimals. Blank counts as 0. |
| FE Conv | No | FE Conv Rate x Conv KMs |
| Total FE Fees | No | FE Fees + FE Conv |

- Values are saved with the Work record. Later changes to an employee's rates do not change saved records (except as in D3).
- Changing the executive on a record reloads the rates and recalculates.
- Amounts are rounded to 2 decimals.
- Field Executives can see Conv KMs but cannot change it.
- The existing Amount field is unchanged.

#### 6. Invoices: list columns
New order:

**Invoice # | Created | Client Name | Title | Currency | Invoice Amount | GST Amount | Total Invoice Amount | Status**

- **Invoice Amount:** total before GST.
- **GST Amount:** IGST + CGST + SGST.
- **Total Invoice Amount:** Invoice Amount + GST Amount.
- **Due Date** is removed from this table only. It stays on the invoice form, detail page and PDF.

#### 7. Expenses: running voucher number
- New expenses are numbered `EXP-00001`, `EXP-00002` and so on, without restarting.
- The number is assigned when the expense is first saved and is never reused, so gaps are possible.
- Two people saving at the same moment never get the same number.

## Design Decisions

### Technical Approach
- **Architecture:** extend the existing screens and services. No new service.
- **Components:** frontend, plus the HR (employees), complaint (clients and Work), billing (invoice list) and expense services.
- **Data storage:** new database fields for client rates, employee rates and Work FE values, and a counter for expense numbers. Existing invoice amounts are already stored.
- **Interfaces:** existing APIs gain the new fields, a Role filter, UTR search and the invoice client name.

### Constraints
- **Performance:** no noticeable slowdown on list screens.
- **Compatibility:** existing records stay readable and editable.
- **Security:** the server, not only the screen, calculates FE amounts and blocks Field Executives from changing Conv KMs. The executive lookup used by Work should stop returning salary.
- **Scalability:** no specific requirement.

### Risk Assessment
- **Technical:** the database changes run on live data. Back up the database first.
- **Access:** the Conv KMs rule covers that field only. The role setup in the code also lets Employee-role users create, edit, reassign and delete Work records. Live permissions have not been checked.
- **Dependency:** on 8 Dec 2026 the server's Redis was failing health checks, so the auth, task and report services showed unhealthy. It should be looked at before release.
- **Schedule:** no deadline given.

## Acceptance Criteria

### Functional Acceptance
- [ ] The four client rates save, reload and can be edited.
- [ ] Filtering by Role shows only employees with that role, with a correct total count.
- [ ] For a Field Executive, Salary is disabled and both rates are enabled. For other positions it is the reverse.
- [ ] Searching part of a UTR Number returns the matching Work record.
- [ ] With Rate per Case 300, Conv Rate 5 and Conv KMs 20: FE Conv is 100 and Total FE Fees is 400.
- [ ] Changing an employee's rates leaves a saved Work record's values unchanged.
- [ ] A Field Executive cannot change Conv KMs, including by calling the API directly.
- [ ] The invoice table shows the columns in the order above, with no Due Date.
- [ ] Two new expenses get consecutive numbers, including when saved at the same time.

### Quality Standards
- [ ] Code is reviewed.
- [ ] New tests cover the FE calculations, the Conv KMs restriction and expense numbering.
- [ ] No new test failures or type errors compared with the 2026-12-08 baseline (frontend: 75 of 502 tests failing, 142 type errors). Lint is not configured, so it is not required.
- [ ] The permission changes get a security review.

### User Acceptance
- [ ] You check each of the seven changes on screen.
- [ ] No separate documentation or training material.

## Execution Phases

Time is estimated in the implementation plan, after approval.

### Phase 1: Preparation
**Goal:** agree the design.
- [ ] Approve this PRD.
- [ ] Write the design and implementation plan.
- **Deliverables:** design and plan.

### Phase 2: Core Development
**Goal:** build the changes.
- [ ] Small changes: UTR search, invoice columns, Role filter, expense numbering.
- [ ] Client Commercials, employee rates, then Work FE fees (which depend on the rates).
- **Deliverables:** working code with tests.

### Phase 3: Integration and Testing
**Goal:** verify locally.
- [ ] Run all checks and walk through the acceptance criteria.
- **Deliverables:** test results.

### Phase 4: Deployment
**Goal:** release, only after you confirm.
- [ ] Back up the database, copy the files, apply database changes, rebuild the affected services.
- [ ] Check logs and the seven screens.
- [ ] Enter rates for the existing Field Executives.
- **Deliverables:** updated server.

**Document Version**: 1.0
**Created**: 2026-12-08
**Clarification Rounds**: 1
**Quality Score**: 90/100
