"""
HR Service employee pay rate tests (Rate per Case and Conv Rate).

Field Executives are paid per case plus a conveyance rate. Both live on the
employee record as nullable NUMERIC(10,2), exposed as ratePerCase / convRate.

The server keeps salary and the rates mutually exclusive by position: a
Field Executive has rates and no salary, every other position has a salary
and no rates.
"""

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
import pytest_asyncio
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


# --- Position pay rule (T18) -------------------------------------------------

FIELD_EXECUTIVE = "Field Executive"
OFFICE_POSITION = "Accountant"


async def _position(db_session, tenant_id, title: str) -> Position:
    position = Position(tenant_id=tenant_id, title=title, code=f"P-{uuid4().hex[:8]}")
    db_session.add(position)
    await db_session.commit()
    await db_session.refresh(position)
    return position


async def _create(db_session, test_tenant, test_user, position: Position, **pay):
    from services.hr.services.employee_service import EmployeeService

    return await EmployeeService(db_session).create_employee(
        tenant_id=test_tenant.id,
        employee_code=f"E-{uuid4().hex[:8]}",
        first_name="Pat",
        last_name="Lee",
        email=f"pat.{uuid4().hex[:8]}@example.com",
        position_id=position.id,
        date_of_joining=date(2026, 1, 1),
        created_by=test_user.id,
        **pay,
    )


async def _update(db_session, test_tenant, test_user, employee: Employee, **changes):
    from services.hr.services.employee_service import EmployeeService

    updated = await EmployeeService(db_session).update_employee(
        employee_id=employee.id,
        tenant_id=test_tenant.id,
        updated_by=test_user.id,
        **changes,
    )
    await db_session.refresh(updated)
    return updated


class TestPayRuleOnCreate:
    @pytest.mark.asyncio
    async def test_field_executive_keeps_rates_and_drops_salary(
        self, db_session, test_tenant, test_user
    ):
        position = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)

        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            position,
            salary=Decimal("50000"),
            rate_per_case=Decimal("300.00"),
            conveyance_rate=Decimal("5.00"),
        )

        assert employee.salary is None
        assert employee.rate_per_case == Decimal("300.00")
        assert employee.conveyance_rate == Decimal("5.00")

    @pytest.mark.asyncio
    async def test_other_position_keeps_salary_and_drops_rates(
        self, db_session, test_tenant, test_user
    ):
        position = await _position(db_session, test_tenant.id, OFFICE_POSITION)

        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            position,
            salary=Decimal("50000"),
            rate_per_case=Decimal("300.00"),
            conveyance_rate=Decimal("5.00"),
        )

        assert employee.salary == Decimal("50000.00")
        assert employee.rate_per_case is None
        assert employee.conveyance_rate is None


class TestPayRuleOnUpdate:
    @pytest.mark.asyncio
    async def test_moving_to_field_executive_clears_salary(
        self, db_session, test_tenant, test_user
    ):
        office = await _position(db_session, test_tenant.id, OFFICE_POSITION)
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session, test_tenant, test_user, office, salary=Decimal("40000")
        )

        updated = await _update(
            db_session,
            test_tenant,
            test_user,
            employee,
            position_id=field.id,
            pay_fields={
                "rate_per_case": Decimal("300"),
                "conveyance_rate": Decimal("5"),
            },
        )

        assert updated.salary is None
        assert updated.rate_per_case == Decimal("300.00")
        assert updated.conveyance_rate == Decimal("5.00")

    @pytest.mark.asyncio
    async def test_moving_away_from_field_executive_clears_rates(
        self, db_session, test_tenant, test_user
    ):
        office = await _position(db_session, test_tenant.id, OFFICE_POSITION)
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )

        updated = await _update(
            db_session,
            test_tenant,
            test_user,
            employee,
            position_id=office.id,
            pay_fields={"salary": Decimal("40000")},
        )

        assert updated.rate_per_case is None
        assert updated.conveyance_rate is None
        assert updated.salary == Decimal("40000.00")

    @pytest.mark.asyncio
    async def test_other_position_cannot_be_given_rates_on_update(
        self, db_session, test_tenant, test_user
    ):
        office = await _position(db_session, test_tenant.id, OFFICE_POSITION)
        employee = await _create(
            db_session, test_tenant, test_user, office, salary=Decimal("40000")
        )

        updated = await _update(
            db_session,
            test_tenant,
            test_user,
            employee,
            pay_fields={"rate_per_case": Decimal("300")},
        )

        assert updated.rate_per_case is None
        assert updated.salary == Decimal("40000.00")

    @pytest.mark.asyncio
    async def test_omitted_rate_on_a_field_executive_is_kept(
        self, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )

        updated = await _update(
            db_session,
            test_tenant,
            test_user,
            employee,
            pay_fields={"conveyance_rate": Decimal("6")},
        )

        assert updated.rate_per_case == Decimal("300.00")
        assert updated.conveyance_rate == Decimal("6.00")

    @pytest.mark.asyncio
    async def test_explicit_null_clears_a_field_executive_rate(
        self, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )

        updated = await _update(
            db_session,
            test_tenant,
            test_user,
            employee,
            pay_fields={"rate_per_case": None},
        )

        assert updated.rate_per_case is None
        assert updated.conveyance_rate == Decimal("5.00")

    @pytest.mark.asyncio
    async def test_saving_a_field_executive_who_still_has_a_salary_clears_it(
        self, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(db_session, test_tenant, test_user, field)
        # A salary recorded before the rule existed.
        employee.salary = Decimal("1000")
        await db_session.commit()

        updated = await _update(
            db_session, test_tenant, test_user, employee, pay_fields={}
        )

        assert updated.salary is None

    @pytest.mark.asyncio
    async def test_status_change_alone_leaves_pay_untouched(
        self, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(db_session, test_tenant, test_user, field)
        employee.salary = Decimal("1000")
        await db_session.commit()

        updated = await _update(
            db_session, test_tenant, test_user, employee, status="INACTIVE"
        )

        assert updated.status == "INACTIVE"
        assert updated.salary == Decimal("1000.00")


@pytest_asyncio.fixture
async def hr_client(db_session, test_tenant, test_user):
    """Employees router with create, update, read and payments access."""
    from tests.unit.hr.test_employees_api import _make_employees_client

    async for client in _make_employees_client(
        db_session,
        test_tenant,
        test_user,
        ["hr:create:all", "hr:update:all", "hr:read:all", "payments:read"],
    ):
        yield client


class TestPayRuleThroughTheApi:
    @pytest.mark.asyncio
    async def test_post_applies_the_rule_to_a_new_field_executive(
        self, hr_client, db_session, test_tenant
    ):
        position = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)

        response = await hr_client.post(
            "/api/v1/hr/employees",
            json=_create_payload(
                positionId=str(position.id),
                salary="50000",
                ratePerCase="300",
                convRate="5",
            ),
        )

        assert response.status_code == 201, response.text
        stored = await db_session.get(Employee, response.json()["data"]["id"])
        await db_session.refresh(stored)
        assert stored.salary is None
        assert stored.rate_per_case == Decimal("300.00")
        assert stored.conveyance_rate == Decimal("5.00")

    @pytest.mark.asyncio
    async def test_put_distinguishes_an_omitted_rate_from_an_explicit_null(
        self, hr_client, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )

        response = await hr_client.put(
            f"/api/v1/hr/employees/{employee.id}", json={"convRate": None}
        )

        assert response.status_code == 200, response.text
        await db_session.refresh(employee)
        assert employee.rate_per_case == Decimal("300.00")
        assert employee.conveyance_rate is None

    @pytest.mark.asyncio
    async def test_put_applies_the_rule_to_an_office_employee(
        self, hr_client, db_session, test_tenant, test_user
    ):
        office = await _position(db_session, test_tenant.id, OFFICE_POSITION)
        employee = await _create(db_session, test_tenant, test_user, office)

        response = await hr_client.put(
            f"/api/v1/hr/employees/{employee.id}",
            json={"salary": "40000", "ratePerCase": "300"},
        )

        assert response.status_code == 200, response.text
        await db_session.refresh(employee)
        assert employee.salary == Decimal("40000.00")
        assert employee.rate_per_case is None


class TestRatesInResponses:
    @pytest.mark.asyncio
    async def test_create_read_and_list_return_the_rates(
        self, hr_client, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )

        fetched = await hr_client.get(f"/api/v1/hr/employees/{employee.id}")
        listed = await hr_client.get("/api/v1/hr/employees")

        assert fetched.status_code == 200, fetched.text
        assert listed.status_code == 200, listed.text
        for item in (fetched.json()["data"], listed.json()["data"]["items"][0]):
            assert item["ratePerCase"] == "300.00"
            assert item["convRate"] == "5.00"

    @pytest.mark.asyncio
    async def test_put_response_returns_the_saved_rates(
        self, hr_client, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(db_session, test_tenant, test_user, field)

        response = await hr_client.put(
            f"/api/v1/hr/employees/{employee.id}",
            json={"ratePerCase": "300", "convRate": "5"},
        )

        assert response.status_code == 200, response.text
        # The save echoes the values as sent ("300"); a fresh read pads to 2
        # decimals ("300.00"), like salary. Compare the amounts.
        assert Decimal(response.json()["data"]["ratePerCase"]) == Decimal("300")
        assert Decimal(response.json()["data"]["convRate"]) == Decimal("5")

    @pytest.mark.asyncio
    async def test_other_positions_return_null_rates(
        self, hr_client, db_session, test_tenant, test_user
    ):
        office = await _position(db_session, test_tenant.id, OFFICE_POSITION)
        employee = await _create(
            db_session, test_tenant, test_user, office, salary=Decimal("40000")
        )

        fetched = await hr_client.get(f"/api/v1/hr/employees/{employee.id}")

        assert fetched.json()["data"]["ratePerCase"] is None
        assert fetched.json()["data"]["convRate"] is None
        assert fetched.json()["data"]["salary"] == "40000.00"

    @pytest.mark.asyncio
    async def test_field_executives_return_rates_and_never_a_salary(
        self, hr_client, db_session, test_tenant, test_user
    ):
        field = await _position(db_session, test_tenant.id, FIELD_EXECUTIVE)
        employee = await _create(
            db_session,
            test_tenant,
            test_user,
            field,
            rate_per_case=Decimal("300"),
            conveyance_rate=Decimal("5"),
        )
        # A salary recorded before the pay rule existed must not leak either.
        employee.salary = Decimal("1000")
        await db_session.commit()

        response = await hr_client.get("/api/v1/hr/employees/field-executives")

        assert response.status_code == 200, response.text
        [item] = response.json()["data"]["items"]
        assert item["ratePerCase"] == "300.00"
        assert item["convRate"] == "5.00"
        assert item["salary"] is None
