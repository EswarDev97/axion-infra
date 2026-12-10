# Architecture decision log

## ADR-001: Backend test environment and baseline (T1, 2026-12-09)

**Decision**: `proceed`. Run backend tests from `backend/.venv` against a throwaway `postgres:15` container on `127.0.0.1:5435` (`aicodepath-docs/baseline/test-db.sh start|reset|stop`). Never against port 5432: the fixtures truncate every table.

**Versions**

- The four service images (hr, complaint, billing, expense) all run Python 3.11.15. The venv uses CPython 3.11.16 (uv), the closest available.
- 86 packages are common to all four images. Billing has three more (`charset-normalizer`, `pillow`, `reportlab`).
- 14 packages differ between complaint and the other three, all patch or minor releases (for example `fastapi` 0.136.3 against 0.136.1, `starlette` 1.2.1 against 1.0.0, `sqlalchemy` 2.0.50 against 2.0.49, `pyjwt`, `uvicorn`, `certifi`, `click`, `coverage`, `greenlet`, `httptools`, `idna`, `platformdirs`, `python-multipart`). The venv uses the complaint service's versions.
- The images already include `pytest` 8.4.2, `pytest-asyncio` 0.26.0 (below 1.0, which the conftest's own `event_loop` fixture needs), `pytest-cov` 4.1.0 and `httpx` 0.28.1. Added on top: `psycopg2-binary` 2.9.13 and `pytest-timeout` 2.4.0.
- Packages were read with `pip list --format=freeze --disable-pip-version-check` from the running containers. No other command ran on the server.

**Two environment problems and their fixes**

1. A container run as root left `__pycache__` files in `backend/tests` whose paths point at `/app/...`. pytest-asyncio reads fixture source through those paths and failed all 115 tests with `OSError: could not get source code`. The files are root-owned, so they are not deleted. Runs set `PYTHONPYCACHEPREFIX=.venv/pycache` instead.
2. The `db_session` fixture truncates all 65 tables with `CASCADE` after every test. On durable storage that took 49 s per test (about 94 minutes for the baseline set). The test database keeps its data in memory (`--tmpfs`) with `fsync`, `synchronous_commit` and `full_page_writes` off; the same file now takes 10 s.

**Baseline** (`tests/unit/complaint tests/unit/hr tests/unit/expense`, 115 tests): 55 passed, 38 failed, 22 errors, 0 collection errors, about 50 s. Two consecutive runs gave the identical list of 60 IDs (`aicodepath-docs/baseline/2026-12-08-pytest-failures.txt`).

56 of the 60 fail with a message that shows the test is out of step with the code, which the environment cannot cause. The other 4 are assertion failures that were not investigated.

| Cause | Tests |
|-------|-------|
| Setup error: the fixture `test_employee` does not exist | 22 |
| `Employee(hire_date=...)`: the field no longer exists | 9 |
| `payments.vehicle_type` is `NOT NULL` and the test does not set it (`case_type` for 1 more) | 8 + 1 |
| Class missing or renamed (`Attendance` 3, `SLAConfig` 2, `DepartmentCreate`, `DepartmentUpdate`, `EmployeeCreate`) | 8 |
| Other removed model fields (`ComplaintAction.created_by`, `ComplaintAttachment.file_name`, `EscalationRule.trigger_condition`, `ExpenseCategory.daily_limit`, `Position.grade`) | 5 |
| `DepartmentService` has no `get_by_id`, `list` or `soft_delete` | 3 |
| Expected `IntegrityError` was not raised (not investigated) | 3 |
| `assert True is False` (not investigated) | 1 |

`tests/unit/complaint/test_payments_api.py` has 8 of these. The plan adds tests in new files only, so none of them is edited.

## ADR-002: Rehearsal copy and merge-migration probe (T7, 2026-12-09)

**Decision**: `proceed`. One additive migration with `down_revision = ('20260519_000000', '20260825_000000')` merges the two heads. Its downgrade is `alembic downgrade 20260825_000000`.

**Rehearsal copy**

- Source: a schema-only `pg_dump` (`--schema-only --no-owner --no-privileges`) of the server database, taken with the owner's approval in a read-only session. It has 71 tables and no `COPY` or `INSERT` statements. The file is kept outside the repository and is never committed.
- Restored into `mindflow_migration` inside the throwaway test container (`psql` 15.18 accepts the dump). The dump holds an empty `alembic_version`, so the two version rows `20260519_000000` and `20260825_000000` were inserted by hand, as on the server.
- `alembic current` on the copy lists both revisions, each marked `(head)`.

**Probe** (a throwaway `alembic merge -m probe 20260519_000000 20260825_000000`, deleted afterwards)

| Command | Result |
|---------|--------|
| `alembic heads` | one head, the merge revision |
| `alembic upgrade head` | `Running upgrade 20260519_000000, 20260825_000000 -> <merge>`; `current` shows `(head) (mergepoint)`, one version row |
| `alembic downgrade 20260825_000000` | `Running downgrade <merge> -> 20260519_000000, 20260825_000000`; both version rows are back |
| `alembic upgrade head` | works again |

The generated merge file has empty `upgrade()` and `downgrade()`. The real migration (T16) changes columns, so T16 repeats upgrade, downgrade, upgrade on a fresh copy.

**Operating notes**

- `env.py` reads `DATABASE_URL` and falls back to another project's database on port 5432. Always set it, for example `postgresql://mindflow_test:mindflow_test@localhost:5435/mindflow_migration`.
- A fresh copy is rebuilt by: drop and create `mindflow_migration`, restore the dump, insert the two version rows. The copy lives in the in-memory test container, so it is lost when that container is removed.
