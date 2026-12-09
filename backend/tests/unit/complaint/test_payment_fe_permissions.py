"""
Complaint Service: Field Executives cannot change Conv KMs (T32)

A login whose employee record has the position "Field Executive" may see Conv
KMs on a Work record but not set, change or clear it. The read-only field on
the Work form is only a convenience; this is the check that holds through the
API. A Super Admin, back-office users, and users with no employee record (or
only a deleted or non-Field-Executive one) are not restricted.

Every case runs against a standalone app mounting only the payments router,
with the caller's identity supplied by `_client_as`.
"""

from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from typing import Any, AsyncIterator
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

# The real auth models must load before the HR models (see factories.py).
import services.auth.models  # noqa: F401
from services.complaint.models.payment import Payment
from services.hr.models import Employee, Position
from shared.dependencies import (
    CurrentUser,
    get_current_user,
    get_db_session,
    get_tenant_id,
)

from .factories import create_client, create_executive

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

PAYMENTS_URL = "/api/v1/complaints/payments"
PAYMENT_PERMISSIONS = [
    "payments:create",
    "payments:read",
    "payments:update",
    "payments:delete",
]


@asynccontextmanager
async def _client_as(
    db_session: AsyncSession, tenant_id: UUID, user: Any, roles: list[str]
) -> AsyncIterator[AsyncClient]:
    """An API client acting as `user` with the given roles."""
    from services.complaint.api.payments import router as payments_router
    from shared.middleware import setup_exception_handlers

    app = FastAPI()
    app.include_router(payments_router, prefix="/api/v1/complaints")
    setup_exception_handlers(app)

    current_user = CurrentUser(
        user_id=user.id,
        tenant_id=tenant_id,
        email=user.email,
        roles=roles,
        permissions=PAYMENT_PERMISSIONS,
        jti="test-jti",
    )

    async def override_get_db_session() -> AsyncIterator[AsyncSession]:
        yield db_session

    async def override_get_current_user() -> CurrentUser:
        return current_user

    async def override_get_tenant_id() -> UUID:
        return tenant_id

    app.dependency_overrides[get_db_session] = override_get_db_session
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.dependency_overrides[get_tenant_id] = override_get_tenant_id

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client

    app.dependency_overrides.clear()


async def _link_employee(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    position_title: str,
    is_deleted: bool = False,
) -> Employee:
    """An employee record, with the given position, that belongs to a login."""
    position = Position(
        tenant_id=tenant_id,
        title=position_title,
        code=f"P-{uuid4().hex[:8]}",
    )
    db.add(position)
    await db.flush()
    employee = Employee(
        tenant_id=tenant_id,
        employee_code=f"E-{uuid4().hex[:8]}",
        first_name="Linked",
        last_name="Employee",
        email=f"linked.{uuid4().hex[:8]}@example.com",
        position_id=position.id,
        date_of_joining=date.today(),
        user_id=user_id,
        is_deleted=is_deleted,
    )
    db.add(employee)
    await db.commit()
    return employee


async def _create_payment(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    conv_kms: Decimal | None,
) -> UUID:
    """A stored Work record; returns its id."""
    client = await create_client(db, tenant_id, user_id)
    executive = await create_executive(db, tenant_id)
    payment = Payment(
        tenant_id=tenant_id,
        case_reference=f"CASE-{uuid4().hex[:8]}",
        case_type="RETAIL",
        vehicle_type="TWO_WHEELER",
        client_id=client.id,
        vehicle_registration_number="KA01FE0099",
        executive_employee_id=executive.id,
        case_status="ASSIGNED",
        billing_status="COMPANY_BILLING",
        fe_fee=Decimal("300.00"),
        fe_conv_rate=Decimal("5.00"),
        conv_kms=conv_kms,
        created_by=user_id,
        updated_by=user_id,
    )
    db.add(payment)
    await db.commit()
    return payment.id


async def _create_body(db: AsyncSession, tenant_id: UUID, user_id: UUID) -> dict[str, str]:
    client = await create_client(db, tenant_id, user_id)
    executive = await create_executive(db, tenant_id)
    return {
        "caseReference": f"CASE-{uuid4().hex[:8]}",
        "caseType": "RETAIL",
        "vehicleType": "FOUR_WHEELER",
        "clientId": str(client.id),
        "vehicleRegistrationNumber": "KA01AB1234",
        "executiveEmployeeId": str(executive.id),
        "caseStatus": "ASSIGNED",
        "billingStatus": "COMPANY_BILLING",
    }


async def _stored(db: AsyncSession, payment_id: UUID) -> tuple[Decimal | None, str]:
    """Conv KMs and case status as stored, ignoring anything uncommitted."""
    await db.rollback()
    row = (
        await db.execute(
            select(Payment.conv_kms, Payment.case_status).where(Payment.id == payment_id)
        )
    ).one()
    return row.conv_kms, row.case_status


async def _payment_count(db: AsyncSession) -> int:
    await db.rollback()
    return (await db.execute(select(func.count()).select_from(Payment))).scalar_one()


class TestFieldExecutiveCreate:
    async def test_is_forbidden_to_set_conv_kms_and_nothing_is_saved(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, employee_user: Any
    ) -> None:
        await _link_employee(db_session, test_tenant.id, employee_user.id, "Field Executive")
        body = await _create_body(db_session, test_tenant.id, test_user.id)

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            response = await api.post(PAYMENTS_URL, json={**body, "convKms": "12.5"})

        assert response.status_code == 403
        assert response.json()["error"]["code"] == "AUTHZ_INSUFFICIENT_PERMISSION"
        assert await _payment_count(db_session) == 0

    @pytest.mark.parametrize(
        "extra",
        [{}, {"convKms": None}],
        ids=["omitted", "null"],
    )
    async def test_may_create_without_conv_kms(
        self,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
        employee_user: Any,
        extra: dict[str, None],
    ) -> None:
        await _link_employee(db_session, test_tenant.id, employee_user.id, "Field Executive")
        body = await _create_body(db_session, test_tenant.id, test_user.id)

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            response = await api.post(PAYMENTS_URL, json={**body, **extra})

        assert response.status_code == 201, response.text
        assert response.json()["data"]["convKms"] is None


class TestFieldExecutiveUpdate:
    @pytest.mark.parametrize(
        ("stored", "sent"),
        [
            (Decimal("20.00"), "30"),
            (Decimal("20.00"), None),
            (None, "5"),
        ],
        ids=["changed", "cleared", "set-where-blank"],
    )
    async def test_is_forbidden_to_change_conv_kms_and_nothing_is_saved(
        self,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
        employee_user: Any,
        stored: Decimal | None,
        sent: str | None,
    ) -> None:
        await _link_employee(db_session, test_tenant.id, employee_user.id, "Field Executive")
        payment_id = await _create_payment(db_session, test_tenant.id, test_user.id, stored)

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            # caseStatus rides along to show the whole update is refused.
            response = await api.put(
                f"{PAYMENTS_URL}/{payment_id}",
                json={"convKms": sent, "caseStatus": "COMPLETED"},
            )

        assert response.status_code == 403
        assert response.json()["error"]["code"] == "AUTHZ_INSUFFICIENT_PERMISSION"
        assert await _stored(db_session, payment_id) == (stored, "ASSIGNED")

    async def test_may_update_other_fields_when_conv_kms_is_omitted(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, employee_user: Any
    ) -> None:
        await _link_employee(db_session, test_tenant.id, employee_user.id, "Field Executive")
        payment_id = await _create_payment(
            db_session, test_tenant.id, test_user.id, Decimal("20.00")
        )

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            response = await api.put(
                f"{PAYMENTS_URL}/{payment_id}", json={"caseStatus": "COMPLETED"}
            )

        assert response.status_code == 200, response.text
        assert await _stored(db_session, payment_id) == (Decimal("20.00"), "COMPLETED")

    @pytest.mark.parametrize(
        ("stored", "sent"),
        [
            (Decimal("20.00"), "20"),
            (Decimal("20.00"), "20.00"),
            (None, None),
        ],
        ids=["same-value-fewer-decimals", "same-value", "blank-stays-blank"],
    )
    async def test_may_resend_the_stored_conv_kms(
        self,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
        employee_user: Any,
        stored: Decimal | None,
        sent: str | None,
    ) -> None:
        await _link_employee(db_session, test_tenant.id, employee_user.id, "Field Executive")
        payment_id = await _create_payment(db_session, test_tenant.id, test_user.id, stored)

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            response = await api.put(
                f"{PAYMENTS_URL}/{payment_id}",
                json={"convKms": sent, "caseStatus": "COMPLETED"},
            )

        assert response.status_code == 200, response.text
        assert await _stored(db_session, payment_id) == (stored, "COMPLETED")


class TestUsersWhoAreNotRestricted:
    async def test_back_office_user_without_an_employee_record_may_change_conv_kms(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, manager_user: Any
    ) -> None:
        payment_id = await _create_payment(
            db_session, test_tenant.id, test_user.id, Decimal("20.00")
        )

        async with _client_as(db_session, test_tenant.id, manager_user, ["MANAGER"]) as api:
            response = await api.put(f"{PAYMENTS_URL}/{payment_id}", json={"convKms": "30"})

        assert response.status_code == 200, response.text
        assert (await _stored(db_session, payment_id))[0] == Decimal("30.00")

    async def test_back_office_user_may_set_conv_kms_on_create(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, manager_user: Any
    ) -> None:
        body = await _create_body(db_session, test_tenant.id, test_user.id)

        async with _client_as(db_session, test_tenant.id, manager_user, ["MANAGER"]) as api:
            response = await api.post(PAYMENTS_URL, json={**body, "convKms": "12.5"})

        assert response.status_code == 201, response.text
        assert response.json()["data"]["convKms"] == "12.50"

    async def test_user_whose_employee_has_another_position_may_change_conv_kms(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, manager_user: Any
    ) -> None:
        await _link_employee(db_session, test_tenant.id, manager_user.id, "Operations Manager")
        payment_id = await _create_payment(
            db_session, test_tenant.id, test_user.id, Decimal("20.00")
        )

        async with _client_as(db_session, test_tenant.id, manager_user, ["MANAGER"]) as api:
            response = await api.put(f"{PAYMENTS_URL}/{payment_id}", json={"convKms": "30"})

        assert response.status_code == 200, response.text
        assert (await _stored(db_session, payment_id))[0] == Decimal("30.00")

    async def test_deleted_field_executive_record_does_not_restrict_the_user(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, employee_user: Any
    ) -> None:
        await _link_employee(
            db_session, test_tenant.id, employee_user.id, "Field Executive", is_deleted=True
        )
        payment_id = await _create_payment(
            db_session, test_tenant.id, test_user.id, Decimal("20.00")
        )

        async with _client_as(db_session, test_tenant.id, employee_user, ["EMPLOYEE"]) as api:
            response = await api.put(f"{PAYMENTS_URL}/{payment_id}", json={"convKms": "30"})

        assert response.status_code == 200, response.text
        assert (await _stored(db_session, payment_id))[0] == Decimal("30.00")

    async def test_super_admin_with_a_field_executive_record_may_change_conv_kms(
        self, db_session: AsyncSession, test_tenant: Any, test_user: Any, admin_user: Any
    ) -> None:
        await _link_employee(db_session, test_tenant.id, admin_user.id, "Field Executive")
        payment_id = await _create_payment(
            db_session, test_tenant.id, test_user.id, Decimal("20.00")
        )

        async with _client_as(db_session, test_tenant.id, admin_user, ["SUPER_ADMIN"]) as api:
            response = await api.put(f"{PAYMENTS_URL}/{payment_id}", json={"convKms": "30"})

        assert response.status_code == 200, response.text
        assert (await _stored(db_session, payment_id))[0] == Decimal("30.00")
