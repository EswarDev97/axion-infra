"""
Complaint Service Work search by UTR number tests.

PaymentService.list(search=...) also matches the UTR number, in any letter
case and from any part of it, within the caller's tenant only.
"""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from services.auth.models import Tenant
from services.complaint.models.payment import Payment
from services.complaint.schemas.payment import PaymentCreateRequest
from services.complaint.services.payment_service import PaymentService

from .factories import create_client, create_executive

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


async def _create_transfer_payment(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    *,
    case_reference: str,
    utr_number: str,
) -> Payment:
    client = await create_client(db, tenant_id, user_id)
    executive = await create_executive(db, tenant_id)
    return await PaymentService(db).create(
        PaymentCreateRequest(
            case_reference=case_reference,
            case_type="RETAIL",
            vehicle_type="FOUR_WHEELER",
            client_id=client.id,
            vehicle_registration_number=f"KA01{uuid4().hex[:6].upper()}",
            executive_employee_id=executive.id,
            case_status="ASSIGNED",
            billing_status="CUSTOMER_BILLING",
            payment_mode="TRANSFER",
            utr_number=utr_number,
            transaction_datetime="2026-07-01T10:00:00Z",
            amount=Decimal("500.00"),
        ),
        tenant_id,
        user_id,
    )


class TestSearchByUtrNumber:
    async def test_matches_the_middle_of_a_utr_number_in_another_letter_case(
        self, db_session, test_tenant, test_user
    ):
        wanted = await _create_transfer_payment(
            db_session, test_tenant.id, test_user.id,
            case_reference="CASE-A", utr_number="SBIN2026ABC123456",
        )
        await _create_transfer_payment(
            db_session, test_tenant.id, test_user.id,
            case_reference="CASE-B", utr_number="HDFC2026XYZ654321",
        )

        result = await PaymentService(db_session).list(test_tenant.id, search="26abc1")

        assert [item.id for item in result.items] == [wanted.id]
        assert result.total == 1

    async def test_does_not_return_another_tenants_utr_number(
        self, db_session, test_tenant, test_user
    ):
        other_tenant = Tenant(
            name="Other Co", slug=f"other-co-{uuid4().hex[:8]}", status="ACTIVE"
        )
        db_session.add(other_tenant)
        await db_session.commit()
        await db_session.refresh(other_tenant)

        mine = await _create_transfer_payment(
            db_session, test_tenant.id, test_user.id,
            case_reference="CASE-MINE", utr_number="SHARED-UTR-001",
        )
        await _create_transfer_payment(
            db_session, other_tenant.id, test_user.id,
            case_reference="CASE-THEIRS", utr_number="SHARED-UTR-001",
        )

        result = await PaymentService(db_session).list(test_tenant.id, search="shared-utr")

        assert [item.id for item in result.items] == [mine.id]

    async def test_still_matches_the_case_reference(
        self, db_session, test_tenant, test_user
    ):
        wanted = await _create_transfer_payment(
            db_session, test_tenant.id, test_user.id,
            case_reference="CASE-FIND-ME", utr_number="UTR-UNRELATED-1",
        )
        await _create_transfer_payment(
            db_session, test_tenant.id, test_user.id,
            case_reference="CASE-OTHER", utr_number="UTR-UNRELATED-2",
        )

        result = await PaymentService(db_session).list(test_tenant.id, search="find-me")

        assert [item.id for item in result.items] == [wanted.id]
