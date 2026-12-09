"""
Billing Service: client names in the invoice list (T25)

The invoice list shows a Client Name column. `invoices.client_id` has no
foreign key and the clients table belongs to the complaint service, so the
name is resolved by a tenant-scoped lookup of the page's client ids. A client
that cannot be resolved gives `clientName: null`; it never fails the list.

Each test builds a standalone app that mounts only the invoices router (like
`payments_client` in the complaint tests).
"""

from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

# The real auth models must load before anything pulls in the HR models
# (see tests/unit/complaint/factories.py).
import services.auth.models  # noqa: F401
from services.billing.models import Invoice
from services.billing.services.invoice_service import InvoiceService
from services.complaint.models.client import Client
from shared.dependencies import (
    CurrentUser,
    get_current_user,
    get_db_session,
    get_tenant_id,
)

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

LIST_URL = "/api/v1/billing/invoices"


@pytest_asyncio.fixture
async def invoices_client(
    db_session: AsyncSession, test_tenant: Any, test_user: Any
) -> AsyncClient:
    """Standalone ASGI app mounting only the invoices router."""
    from services.billing.api.invoices import router as invoices_router
    from shared.middleware import setup_exception_handlers

    app = FastAPI()
    app.include_router(invoices_router, prefix="/api/v1/billing")
    setup_exception_handlers(app)

    current_user = CurrentUser(
        user_id=test_user.id,
        tenant_id=test_tenant.id,
        email=test_user.email,
        roles=["HR_ADMIN"],
        permissions=["billing:read:all"],
        jti="test-jti",
    )

    async def override_get_db_session():
        yield db_session

    async def override_get_current_user():
        return current_user

    async def override_get_tenant_id():
        return test_tenant.id

    app.dependency_overrides[get_db_session] = override_get_db_session
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.dependency_overrides[get_tenant_id] = override_get_tenant_id

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client

    app.dependency_overrides.clear()


async def _create_client(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    name: str,
    is_active: bool = True,
) -> Client:
    client = Client(
        tenant_id=tenant_id,
        name=name,
        code=f"C-{uuid4().hex[:8]}",
        type="CLIENT",
        is_active=is_active,
        created_by=user_id,
        updated_by=user_id,
    )
    db.add(client)
    await db.commit()
    await db.refresh(client)
    return client


async def _create_invoice(
    db: AsyncSession,
    tenant_id: UUID,
    user_id: UUID,
    client_id: UUID,
    number: str,
) -> Invoice:
    invoice = Invoice(
        tenant_id=tenant_id,
        client_id=client_id,
        invoice_number=number,
        title=f"Invoice {number}",
        currency="INR",
        subtotal=Decimal("1000.00"),
        total_amount=Decimal("1000.00"),
        status="DRAFT",
        created_by=user_id,
        updated_by=user_id,
    )
    db.add(invoice)
    await db.commit()
    await db.refresh(invoice)
    return invoice


def _names_by_number(body: dict[str, Any]) -> dict[str, str | None]:
    return {
        item["invoiceNumber"]: item["clientName"] for item in body["data"]["items"]
    }


class TestInvoiceListClientName:
    async def test_list_returns_the_name_of_each_invoices_client(
        self,
        invoices_client: AsyncClient,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
    ) -> None:
        acme = await _create_client(db_session, test_tenant.id, test_user.id, "Acme Insurer")
        zenith = await _create_client(db_session, test_tenant.id, test_user.id, "Zenith Motors")
        await _create_invoice(db_session, test_tenant.id, test_user.id, acme.id, "INV-1")
        await _create_invoice(db_session, test_tenant.id, test_user.id, acme.id, "INV-2")
        await _create_invoice(db_session, test_tenant.id, test_user.id, zenith.id, "INV-3")

        response = await invoices_client.get(LIST_URL)

        assert response.status_code == 200
        assert _names_by_number(response.json()) == {
            "INV-1": "Acme Insurer",
            "INV-2": "Acme Insurer",
            "INV-3": "Zenith Motors",
        }

    async def test_list_names_an_inactive_client(
        self,
        invoices_client: AsyncClient,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
    ) -> None:
        client = await _create_client(
            db_session, test_tenant.id, test_user.id, "Dormant Client", is_active=False
        )
        await _create_invoice(db_session, test_tenant.id, test_user.id, client.id, "INV-1")

        response = await invoices_client.get(LIST_URL)

        assert _names_by_number(response.json()) == {"INV-1": "Dormant Client"}

    async def test_list_gives_null_when_the_client_does_not_exist(
        self,
        invoices_client: AsyncClient,
        db_session: AsyncSession,
        test_tenant: Any,
        test_user: Any,
    ) -> None:
        known = await _create_client(db_session, test_tenant.id, test_user.id, "Acme Insurer")
        await _create_invoice(db_session, test_tenant.id, test_user.id, known.id, "INV-1")
        await _create_invoice(db_session, test_tenant.id, test_user.id, uuid4(), "INV-2")

        response = await invoices_client.get(LIST_URL)

        assert response.status_code == 200
        assert _names_by_number(response.json()) == {
            "INV-1": "Acme Insurer",
            "INV-2": None,
        }

    async def test_list_does_not_use_a_client_of_another_tenant(
        self,
        invoices_client: AsyncClient,
        db_session: AsyncSession,
        test_tenant: Any,
        test_tenant_2: Any,
        test_user: Any,
        tenant_2_user: Any,
    ) -> None:
        foreign = await _create_client(
            db_session, test_tenant_2.id, tenant_2_user.id, "Other Tenant Client"
        )
        await _create_invoice(db_session, test_tenant.id, test_user.id, foreign.id, "INV-1")

        response = await invoices_client.get(LIST_URL)

        assert response.status_code == 200
        assert _names_by_number(response.json()) == {"INV-1": None}


class TestGetClientNames:
    async def test_returns_nothing_for_no_client_ids(
        self, db_session: AsyncSession, test_tenant: Any
    ) -> None:
        names = await InvoiceService(db_session).get_client_names([], test_tenant.id)

        assert names == {}
