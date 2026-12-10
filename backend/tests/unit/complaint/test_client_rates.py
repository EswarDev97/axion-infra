"""
Complaint Service client rate (Commercials) unit tests.

A client carries four optional rates: 2 Wh, 4 Wh, Commercial and Conveyance.
They are stored as NUMERIC(10,2) and are validated in the request schemas:
0 to 99,999,999.99 with at most 2 decimals.
"""

from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import Numeric

from services.complaint.schemas.client import (
    ClientCreateRequest,
    ClientResponse,
    ClientUpdateRequest,
)

RATE_ALIASES = ("twoWheelerRate", "fourWheelerRate", "commercialRate", "convRate")
RATE_ATTRIBUTES = (
    "two_wheeler_rate",
    "four_wheeler_rate",
    "commercial_rate",
    "conveyance_rate",
)
BAD_RATES = ["-1", "100000000.00", "1.234"]


def _create_payload(**extra: Any) -> dict[str, Any]:
    return {"name": "Acme Insurer", "code": "ACME", **extra}


class TestClientRateRequests:
    @pytest.mark.unit
    def test_create_accepts_the_four_rates(self) -> None:
        body = ClientCreateRequest.model_validate(
            _create_payload(
                twoWheelerRate="100.50",
                fourWheelerRate="200",
                commercialRate="0",
                convRate="99999999.99",
            )
        )
        assert body.two_wheeler_rate == Decimal("100.50")
        assert body.four_wheeler_rate == Decimal("200")
        assert body.commercial_rate == Decimal("0")
        assert body.conveyance_rate == Decimal("99999999.99")

    @pytest.mark.unit
    def test_update_accepts_the_four_rates(self) -> None:
        body = ClientUpdateRequest.model_validate(
            {
                "twoWheelerRate": "1.5",
                "fourWheelerRate": "2",
                "commercialRate": "3.25",
                "convRate": "4",
            }
        )
        assert body.two_wheeler_rate == Decimal("1.5")
        assert body.four_wheeler_rate == Decimal("2")
        assert body.commercial_rate == Decimal("3.25")
        assert body.conveyance_rate == Decimal("4")

    @pytest.mark.unit
    def test_rates_are_optional_and_default_to_none(self) -> None:
        body = ClientCreateRequest.model_validate(_create_payload())
        assert all(getattr(body, name) is None for name in RATE_ATTRIBUTES)

    @pytest.mark.unit
    def test_update_tells_an_omitted_rate_from_an_explicit_null(self) -> None:
        body = ClientUpdateRequest.model_validate({"twoWheelerRate": None})
        assert body.model_dump(exclude_unset=True) == {"two_wheeler_rate": None}

    @pytest.mark.unit
    @pytest.mark.parametrize("alias", RATE_ALIASES)
    @pytest.mark.parametrize("bad", BAD_RATES)
    def test_create_rejects_out_of_range_or_over_precise_rates(
        self, alias: str, bad: str
    ) -> None:
        with pytest.raises(ValidationError):
            ClientCreateRequest.model_validate(_create_payload(**{alias: bad}))

    @pytest.mark.unit
    @pytest.mark.parametrize("alias", RATE_ALIASES)
    @pytest.mark.parametrize("bad", BAD_RATES)
    def test_update_rejects_out_of_range_or_over_precise_rates(
        self, alias: str, bad: str
    ) -> None:
        with pytest.raises(ValidationError):
            ClientUpdateRequest.model_validate({alias: bad})


class TestClientRateResponse:
    @pytest.mark.unit
    def test_response_dumps_the_four_rate_aliases(self) -> None:
        now = datetime.now(timezone.utc)
        row = SimpleNamespace(
            id=uuid4(),
            name="Acme Insurer",
            code="ACME",
            type="CLIENT",
            contact_person=None,
            email=None,
            phone=None,
            address=None,
            is_active=True,
            default_tax_type=None,
            default_tax_rate=None,
            two_wheeler_rate=Decimal("100.00"),
            four_wheeler_rate=Decimal("200.00"),
            commercial_rate=None,
            conveyance_rate=Decimal("7.50"),
            created_at=now,
            updated_at=now,
        )
        dumped = ClientResponse.model_validate(row).model_dump(by_alias=True)
        assert dumped["twoWheelerRate"] == Decimal("100.00")
        assert dumped["fourWheelerRate"] == Decimal("200.00")
        assert dumped["commercialRate"] is None
        assert dumped["convRate"] == Decimal("7.50")


class TestClientRateColumns:
    @pytest.mark.unit
    @pytest.mark.parametrize("attribute", RATE_ATTRIBUTES)
    def test_rate_columns_are_nullable_numeric_10_2(self, attribute: str) -> None:
        from services.complaint.models.client import Client

        column = Client.__table__.c[attribute]
        assert isinstance(column.type, Numeric)
        assert (column.type.precision, column.type.scale) == (10, 2)
        assert column.nullable is True

    @pytest.mark.unit
    @pytest.mark.asyncio
    async def test_rates_round_trip_through_the_database(
        self, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.models.client import Client

        client = Client(
            tenant_id=test_tenant.id,
            name="Rated Client",
            code="RATED",
            type="CLIENT",
            is_active=True,
            two_wheeler_rate=Decimal("100.50"),
            four_wheeler_rate=Decimal("200.00"),
            commercial_rate=None,
            conveyance_rate=Decimal("6.25"),
            created_by=test_user.id,
            updated_by=test_user.id,
        )
        db_session.add(client)
        await db_session.commit()
        await db_session.refresh(client)

        assert client.two_wheeler_rate == Decimal("100.50")
        assert client.four_wheeler_rate == Decimal("200.00")
        assert client.commercial_rate is None
        assert client.conveyance_rate == Decimal("6.25")


class TestClientServiceSavesRates:
    @pytest.mark.unit
    @pytest.mark.asyncio
    async def test_create_stores_the_four_rates_and_the_tax_defaults(
        self, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.services.client_service import ClientService

        client = await ClientService(db_session).create(
            ClientCreateRequest.model_validate(
                _create_payload(
                    twoWheelerRate="100.50",
                    fourWheelerRate="200",
                    commercialRate="300.25",
                    convRate="7",
                    defaultTaxType="IGST",
                    defaultTaxRate="18",
                )
            ),
            test_tenant.id,
            test_user.id,
        )

        assert client.two_wheeler_rate == Decimal("100.50")
        assert client.four_wheeler_rate == Decimal("200.00")
        assert client.commercial_rate == Decimal("300.25")
        assert client.conveyance_rate == Decimal("7.00")
        assert client.default_tax_type == "IGST"
        assert client.default_tax_rate == Decimal("18.00")

    @pytest.mark.unit
    @pytest.mark.asyncio
    async def test_create_without_rates_or_tax_type_stores_nulls_and_none(
        self, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.services.client_service import ClientService

        client = await ClientService(db_session).create(
            ClientCreateRequest.model_validate(_create_payload()),
            test_tenant.id,
            test_user.id,
        )

        assert client.default_tax_type == "NONE"
        assert client.default_tax_rate is None
        assert all(getattr(client, name) is None for name in RATE_ATTRIBUTES)

    @pytest.mark.unit
    @pytest.mark.asyncio
    async def test_update_changes_clears_and_keeps_rates(
        self, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.models.client import Client
        from services.complaint.services.client_service import ClientService

        stored = Client(
            tenant_id=test_tenant.id,
            name="Rated Client",
            code="RATED-UPDATE",
            type="CLIENT",
            is_active=True,
            two_wheeler_rate=Decimal("100.00"),
            four_wheeler_rate=Decimal("200.00"),
            commercial_rate=Decimal("300.00"),
            conveyance_rate=Decimal("7.00"),
            created_by=test_user.id,
            updated_by=test_user.id,
        )
        db_session.add(stored)
        await db_session.commit()

        updated = await ClientService(db_session).update(
            stored,
            ClientUpdateRequest.model_validate(
                {"twoWheelerRate": "150", "commercialRate": None}
            ),
            test_user.id,
        )

        assert updated.two_wheeler_rate == Decimal("150.00")
        assert updated.commercial_rate is None
        assert updated.four_wheeler_rate == Decimal("200.00")
        assert updated.conveyance_rate == Decimal("7.00")
