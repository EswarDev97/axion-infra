"""
HR Service employee pay rate tests (Rate per Case and Conv Rate).

Field Executives are paid per case plus a conveyance rate. Both live on the
employee record as nullable NUMERIC(10,2), exposed as ratePerCase / convRate.
"""

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

# The real auth models must load before the HR models, which would otherwise
# register stub "tenants"/"users" tables that clash with them (shared/models.py).
import services.auth.models  # noqa: F401
from services.hr.models import Employee, Position
from services.hr.schemas.employee import (
    EmployeeCreateRequest,
    EmployeeResponse,
    EmployeeUpdateRequest,
)

pytestmark = pytest.mark.unit

RATE_ALIASES = ("ratePerCase", "convRate")
INVALID_RATES = ("-1", "100000000.00", "1.234")


def _create_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "employeeCode": "E-RATES",
        "firstName": "Field",
        "lastName": "Executive",
        "email": "field.executive@example.com",
        "password": "secret1",
        "positionId": uuid4(),
        "dateOfJoining": "2026-01-01",
    }
    payload.update(overrides)
    return payload


def _response_payload(**overrides: object) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    payload: dict[str, object] = {
        "id": uuid4(),
        "employeeCode": "E-RATES",
        "firstName": "Field",
        "lastName": "Executive",
        "fullName": "Field Executive",
        "email": "field.executive@example.com",
        "positionId": uuid4(),
        "positionTitle": "Field Executive",
        "dateOfJoining": date(2026, 1, 1),
        "status": "ACTIVE",
        "employmentType": "FULL_TIME",
        "tenantId": uuid4(),
        "createdAt": now,
        "updatedAt": now,
    }
    payload.update(overrides)
    return payload


class TestRateValidation:
    def test_create_request_accepts_both_rates(self):
        request = EmployeeCreateRequest(
            **_create_payload(ratePerCase="300.50", convRate="5")
        )

        assert request.rate_per_case == Decimal("300.50")
        assert request.conveyance_rate == Decimal("5")

    def test_update_request_accepts_both_rates(self):
        request = EmployeeUpdateRequest(ratePerCase="0", convRate="99999999.99")

        assert request.rate_per_case == Decimal("0")
        assert request.conveyance_rate == Decimal("99999999.99")

    def test_rates_are_optional_and_may_be_null(self):
        created = EmployeeCreateRequest(**_create_payload())
        cleared = EmployeeUpdateRequest(ratePerCase=None, convRate=None)

        assert (created.rate_per_case, created.conveyance_rate) == (None, None)
        assert (cleared.rate_per_case, cleared.conveyance_rate) == (None, None)
        assert cleared.model_fields_set == {"rate_per_case", "conveyance_rate"}
        assert EmployeeUpdateRequest().model_fields_set == set()

    @pytest.mark.parametrize("alias", RATE_ALIASES)
    @pytest.mark.parametrize("value", INVALID_RATES)
    def test_create_request_rejects_an_invalid_rate(self, alias: str, value: str):
        with pytest.raises(ValidationError) as caught:
            EmployeeCreateRequest(**_create_payload(**{alias: value}))

        assert [error["loc"] for error in caught.value.errors()] == [(alias,)]

    @pytest.mark.parametrize("alias", RATE_ALIASES)
    @pytest.mark.parametrize("value", INVALID_RATES)
    def test_update_request_rejects_an_invalid_rate(self, alias: str, value: str):
        with pytest.raises(ValidationError) as caught:
            EmployeeUpdateRequest(**{alias: value})

        assert [error["loc"] for error in caught.value.errors()] == [(alias,)]


class TestRateResponse:
    def test_response_dumps_both_rates_under_their_api_names(self):
        response = EmployeeResponse(
            **_response_payload(ratePerCase=Decimal("300.00"), convRate=Decimal("5.50"))
        )

        dumped = response.model_dump(by_alias=True)

        assert dumped["ratePerCase"] == Decimal("300.00")
        assert dumped["convRate"] == Decimal("5.50")

    def test_response_dumps_null_rates_for_other_positions(self):
        dumped = EmployeeResponse(**_response_payload()).model_dump(by_alias=True)

        assert dumped["ratePerCase"] is None
        assert dumped["convRate"] is None


class TestRateColumns:
    @pytest.mark.asyncio
    async def test_rates_round_trip_through_the_database(self, db_session, test_tenant):
        position = Position(
            tenant_id=test_tenant.id, title="Field Executive", code="FE-RATES"
        )
        db_session.add(position)
        await db_session.flush()
        employee = Employee(
            tenant_id=test_tenant.id,
            employee_code="E-RATES",
            first_name="Field",
            last_name="Executive",
            email="field.executive@example.com",
            position_id=position.id,
            date_of_joining=date(2026, 1, 1),
            rate_per_case=Decimal("300.50"),
            conveyance_rate=Decimal("5"),
        )
        db_session.add(employee)
        await db_session.commit()
        await db_session.refresh(employee)

        assert employee.rate_per_case == Decimal("300.50")
        assert employee.conveyance_rate == Decimal("5.00")

    @pytest.mark.asyncio
    async def test_rates_default_to_null(self, db_session, test_tenant):
        position = Position(
            tenant_id=test_tenant.id, title="Accountant", code="ACC-RATES"
        )
        db_session.add(position)
        await db_session.flush()
        employee = Employee(
            tenant_id=test_tenant.id,
            employee_code="E-NO-RATES",
            first_name="Office",
            last_name="Worker",
            email="office.worker@example.com",
            position_id=position.id,
            date_of_joining=date(2026, 1, 1),
        )
        db_session.add(employee)
        await db_session.commit()
        await db_session.refresh(employee)

        assert employee.rate_per_case is None
        assert employee.conveyance_rate is None
