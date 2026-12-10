"""
HR Service employee list role filter tests.

EmployeeService.list_employees(filters=EmployeeFilters(role=<role code>))
keeps only employees whose user holds that role in the caller's tenant. The
filter is applied before counting and paging, so `total` counts every match.
"""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional
from uuid import UUID, uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

# The real auth models must load before the HR models, which would otherwise
# register stub "tenants"/"users" tables that clash with them (shared/models.py).
import services.auth.models  # noqa: F401
from services.auth.models import Role, User, UserTenantRole
from services.hr.models import Employee, Position
from services.hr.schemas.employee import EmployeeFilters
from services.hr.services.employee_service import EmployeeService
from shared.schemas import PaginationParams

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


@dataclass
class Staff:
    tenant_id: UUID
    other_tenant_id: UUID
    actor_id: UUID
    position: Position
    employee_role: Role
    manager_role: Role
    other_tenant_manager_role: Role


async def _user(db: AsyncSession, tenant_id: UUID, email: str) -> User:
    user = User(
        id=uuid4(), tenant_id=tenant_id, email=email, password_hash="x", is_active=True
    )
    db.add(user)
    await db.flush()
    return user


async def _role(db: AsyncSession, tenant_id: UUID, actor_id: UUID, code: str) -> Role:
    role = Role(
        id=uuid4(),
        tenant_id=tenant_id,
        name=code,
        code=code,
        description=code,
        is_system_role=True,
        created_by=actor_id,
        updated_by=actor_id,
    )
    db.add(role)
    await db.flush()
    return role


async def _employee(
    db: AsyncSession,
    staff: Staff,
    first_name: str,
    grants: list[tuple[UUID, Role, bool]],
) -> Employee:
    """An employee whose user holds each (tenant, role, revoked) grant."""
    user = await _user(db, staff.tenant_id, f"{first_name.lower()}.{uuid4().hex[:6]}@example.com")
    for tenant_id, role, revoked in grants:
        db.add(
            UserTenantRole(
                id=uuid4(),
                tenant_id=tenant_id,
                user_id=user.id,
                role_id=role.id,
                assigned_by=staff.actor_id,
                # user_tenant_roles.revoked_at is TIMESTAMP WITHOUT TIME ZONE
                revoked_at=datetime.utcnow() if revoked else None,
            )
        )
    employee = Employee(
        tenant_id=staff.tenant_id,
        employee_code=f"E-{uuid4().hex[:8]}",
        first_name=first_name,
        last_name="Tester",
        email=f"{first_name.lower()}.{uuid4().hex[:6]}@example.com",
        position_id=staff.position.id,
        date_of_joining=date(2026, 1, 1),
        user_id=user.id,
    )
    db.add(employee)
    await db.commit()
    return employee


@pytest.fixture
async def staff(
    db_session: AsyncSession, test_tenant: object, test_tenant_2: object
) -> Staff:
    """Asha and Bala are EMPLOYEEs, Chitra is a MANAGER."""
    tenant_id: UUID = test_tenant.id  # type: ignore[attr-defined]
    other_tenant_id: UUID = test_tenant_2.id  # type: ignore[attr-defined]
    actor = await _user(db_session, tenant_id, "actor@example.com")
    other_actor = await _user(db_session, other_tenant_id, "other.actor@example.com")
    position = Position(tenant_id=tenant_id, title="Executive", code="EXEC")
    db_session.add(position)
    await db_session.flush()
    staff = Staff(
        tenant_id=tenant_id,
        other_tenant_id=other_tenant_id,
        actor_id=actor.id,
        position=position,
        employee_role=await _role(db_session, tenant_id, actor.id, "EMPLOYEE"),
        manager_role=await _role(db_session, tenant_id, actor.id, "MANAGER"),
        other_tenant_manager_role=await _role(
            db_session, other_tenant_id, other_actor.id, "MANAGER"
        ),
    )
    await _employee(db_session, staff, "Asha", [(tenant_id, staff.employee_role, False)])
    await _employee(db_session, staff, "Bala", [(tenant_id, staff.employee_role, False)])
    await _employee(db_session, staff, "Chitra", [(tenant_id, staff.manager_role, False)])
    return staff


async def _list(
    db: AsyncSession,
    staff: Staff,
    *,
    role: Optional[str] = None,
    search: Optional[str] = None,
    page_size: int = 20,
) -> tuple[list[str], int]:
    employees, total = await EmployeeService(db).list_employees(
        staff.tenant_id,
        PaginationParams(page_size=page_size),
        EmployeeFilters(role=role, search=search),
    )
    return sorted(employee.first_name for employee in employees), total


class TestRoleFilter:
    async def test_keeps_only_the_employees_holding_the_role(
        self, db_session: AsyncSession, staff: Staff
    ):
        assert await _list(db_session, staff, role="MANAGER") == (["Chitra"], 1)

    async def test_without_a_role_everyone_is_listed(
        self, db_session: AsyncSession, staff: Staff
    ):
        assert await _list(db_session, staff) == (["Asha", "Bala", "Chitra"], 3)

    async def test_total_counts_every_match_not_just_the_page(
        self, db_session: AsyncSession, staff: Staff
    ):
        names, total = await _list(db_session, staff, role="EMPLOYEE", page_size=1)

        assert len(names) == 1
        assert total == 2

    async def test_a_revoked_role_does_not_match(
        self, db_session: AsyncSession, staff: Staff
    ):
        await _employee(
            db_session, staff, "Dev", [(staff.tenant_id, staff.manager_role, True)]
        )

        assert await _list(db_session, staff, role="MANAGER") == (["Chitra"], 1)

    async def test_a_role_held_in_another_tenant_does_not_match(
        self, db_session: AsyncSession, staff: Staff
    ):
        await _employee(
            db_session,
            staff,
            "Esha",
            [(staff.other_tenant_id, staff.other_tenant_manager_role, False)],
        )

        assert await _list(db_session, staff, role="MANAGER") == (["Chitra"], 1)

    async def test_an_unknown_role_code_matches_nothing(
        self, db_session: AsyncSession, staff: Staff
    ):
        assert await _list(db_session, staff, role="NO_SUCH_ROLE") == ([], 0)

    async def test_role_combines_with_search(
        self, db_session: AsyncSession, staff: Staff
    ):
        assert await _list(db_session, staff, role="EMPLOYEE", search="Bala") == (
            ["Bala"],
            1,
        )
        assert await _list(db_session, staff, role="MANAGER", search="Bala") == ([], 0)


@pytest.fixture
async def hr_client(db_session: AsyncSession, test_tenant: object, test_user: object):
    """Employees router with read access, as the list screen calls it."""
    from tests.unit.hr.test_employees_api import _make_employees_client

    async for client in _make_employees_client(
        db_session, test_tenant, test_user, ["hr:read:all"]
    ):
        yield client


class TestRoleQueryParameter:
    async def test_the_list_endpoint_keeps_only_the_employees_holding_the_role(
        self, hr_client, staff: Staff
    ):
        response = await hr_client.get("/api/v1/hr/employees?role=MANAGER")

        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert [item["firstName"] for item in data["items"]] == ["Chitra"]
        assert data["items"][0]["role"] == "MANAGER"
        assert data["pagination"]["totalItems"] == 1

    async def test_without_the_parameter_the_endpoint_lists_everyone(
        self, hr_client, staff: Staff
    ):
        response = await hr_client.get("/api/v1/hr/employees")

        assert response.status_code == 200, response.text
        names = sorted(item["firstName"] for item in response.json()["data"]["items"])
        assert names == ["Asha", "Bala", "Chitra"]

    async def test_an_unknown_role_code_lists_nobody(self, hr_client, staff: Staff):
        response = await hr_client.get("/api/v1/hr/employees?role=NO_SUCH_ROLE")

        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["items"] == []
        assert data["pagination"]["totalItems"] == 0
