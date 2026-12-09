"""
Complaint Service Field Executive fee tests.

FE Conv = FE Conv Rate x Conv KMs and Total FE Fees = FE Fees + FE Conv, both
rounded half up to 2 decimals. The calculation is a pure function; the same
rows are checked on the frontend (tests/utils/feFees.test.ts). A Work record
stores the three inputs (fe_fee, fe_conv_rate, conv_kms) and the response
derives the two amounts.
"""

from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Optional
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import Numeric

from services.complaint.fe_fees import FeAmounts, compute_fe_amounts
from services.complaint.schemas.payment import (
    PaymentCreateRequest,
    PaymentResponse,
    PaymentUpdateRequest,
)

# Fixture: standalone payments router app (shared with the payments API tests).
from .test_payments_api import payments_client  # noqa: F401

pytestmark = pytest.mark.unit


def _dec(value: Optional[str]) -> Optional[Decimal]:
    return None if value is None else Decimal(value)


def _text(value: Optional[Decimal]) -> Optional[str]:
    # str() keeps the exponent, so "100.00" and "100" are told apart.
    return None if value is None else str(value)


@pytest.mark.parametrize(
    ("fe_fee", "fe_conv_rate", "conv_kms", "fe_conv", "total_fe_fees"),
    [
        ("300", "5", "20", "100.00", "400.00"),
        ("0", "5.55", "0.10", "0.56", "0.56"),
        ("300", None, "20", None, None),
        (None, "5", "20", "100.00", None),
        ("300", "5", None, "0.00", "300.00"),
        ("300", "0", "20", "0.00", "300.00"),
    ],
)
def test_amounts_for_each_combination_of_blank_and_set_values(
    fe_fee: Optional[str],
    fe_conv_rate: Optional[str],
    conv_kms: Optional[str],
    fe_conv: Optional[str],
    total_fe_fees: Optional[str],
) -> None:
    result = compute_fe_amounts(_dec(fe_fee), _dec(fe_conv_rate), _dec(conv_kms))

    assert isinstance(result, FeAmounts)
    assert (_text(result.fe_conv), _text(result.total_fe_fees)) == (fe_conv, total_fe_fees)


def test_rounds_half_up_not_half_even() -> None:
    # 0.05 x 0.10 = 0.0050: half up gives 0.01, the default half even gives 0.00.
    result = compute_fe_amounts(Decimal("0"), Decimal("0.05"), Decimal("0.10"))

    assert _text(result.fe_conv) == "0.01"


def test_rounds_down_below_half() -> None:
    result = compute_fe_amounts(Decimal("0"), Decimal("0.04"), Decimal("0.10"))

    assert _text(result.fe_conv) == "0.00"


def test_total_adds_the_rounded_conveyance_to_a_fee_with_decimals() -> None:
    result = compute_fe_amounts(Decimal("10.50"), Decimal("1.25"), Decimal("3"))

    assert (_text(result.fe_conv), _text(result.total_fe_fees)) == ("3.75", "14.25")


# --- Work record columns, request and response (T19) -----------------------

FE_COLUMNS = ("fe_fee", "fe_conv_rate", "conv_kms")
BAD_KMS = ["-1", "100000", "1.234"]


def _create_payload(**extra: Any) -> dict[str, Any]:
    return {
        "caseReference": "CASE-1",
        "caseType": "RETAIL",
        "vehicleType": "TWO_WHEELER",
        "clientId": uuid4(),
        "vehicleRegistrationNumber": "KA01AB1234",
        "executiveEmployeeId": uuid4(),
        "billingStatus": "COMPANY_BILLING",
        **extra,
    }


def _stored_payment(**fe: Optional[Decimal]) -> SimpleNamespace:
    now = datetime.now(timezone.utc)
    return SimpleNamespace(
        id=uuid4(),
        case_reference="CASE-1",
        case_type="RETAIL",
        vehicle_type="TWO_WHEELER",
        client_id=uuid4(),
        finance_id=None,
        vehicle_registration_number="KA01AB1234",
        executive_employee_id=uuid4(),
        case_status="ASSIGNED",
        billing_status="COMPANY_BILLING",
        payment_mode=None,
        utr_number=None,
        transaction_datetime=None,
        amount=None,
        fe_fee=fe.get("fe_fee"),
        fe_conv_rate=fe.get("fe_conv_rate"),
        conv_kms=fe.get("conv_kms"),
        created_at=now,
        updated_at=now,
    )


class TestPaymentResponseFeFields:
    def test_dumps_the_stored_inputs_and_the_two_derived_amounts(self) -> None:
        response = PaymentResponse.model_validate(
            _stored_payment(
                fe_fee=Decimal("300.00"),
                fe_conv_rate=Decimal("5.00"),
                conv_kms=Decimal("20.00"),
            )
        )

        dumped = response.model_dump(by_alias=True)

        assert str(dumped["feFee"]) == "300.00"
        assert str(dumped["feConvRate"]) == "5.00"
        assert str(dumped["convKms"]) == "20.00"
        assert str(dumped["feConv"]) == "100.00"
        assert str(dumped["totalFeFees"]) == "400.00"

    def test_json_carries_the_amounts_as_two_decimal_strings(self) -> None:
        response = PaymentResponse.model_validate(
            _stored_payment(
                fe_fee=Decimal("300.00"),
                fe_conv_rate=Decimal("5.00"),
                conv_kms=Decimal("20.00"),
            )
        )

        dumped = response.model_dump(mode="json", by_alias=True)

        assert dumped["feConv"] == "100.00"
        assert dumped["totalFeFees"] == "400.00"

    def test_amounts_are_null_when_nothing_is_stored(self) -> None:
        dumped = PaymentResponse.model_validate(_stored_payment()).model_dump(
            by_alias=True
        )

        assert dumped["feFee"] is None
        assert dumped["feConvRate"] is None
        assert dumped["convKms"] is None
        assert dumped["feConv"] is None
        assert dumped["totalFeFees"] is None

    def test_total_is_null_without_a_fee_but_conveyance_is_still_shown(self) -> None:
        dumped = PaymentResponse.model_validate(
            _stored_payment(
                fe_conv_rate=Decimal("5.00"), conv_kms=Decimal("20.00")
            )
        ).model_dump(by_alias=True)

        assert str(dumped["feConv"]) == "100.00"
        assert dumped["totalFeFees"] is None


class TestConvKmsOnRequests:
    @pytest.mark.parametrize("value", ["0", "20", "99999.99"])
    def test_create_accepts_conv_kms(self, value: str) -> None:
        body = PaymentCreateRequest.model_validate(_create_payload(convKms=value))

        assert body.conv_kms == Decimal(value)

    @pytest.mark.parametrize("value", ["0", "20", "99999.99"])
    def test_update_accepts_conv_kms(self, value: str) -> None:
        body = PaymentUpdateRequest.model_validate({"convKms": value})

        assert body.conv_kms == Decimal(value)

    @pytest.mark.parametrize("bad", BAD_KMS)
    def test_create_rejects_a_negative_oversized_or_over_precise_value(
        self, bad: str
    ) -> None:
        with pytest.raises(ValidationError):
            PaymentCreateRequest.model_validate(_create_payload(convKms=bad))

    @pytest.mark.parametrize("bad", BAD_KMS)
    def test_update_rejects_a_negative_oversized_or_over_precise_value(
        self, bad: str
    ) -> None:
        with pytest.raises(ValidationError):
            PaymentUpdateRequest.model_validate({"convKms": bad})

    def test_conv_kms_is_optional(self) -> None:
        assert PaymentCreateRequest.model_validate(_create_payload()).conv_kms is None
        assert PaymentUpdateRequest.model_validate({}).model_fields_set == set()

    def test_fee_and_rate_are_never_accepted_from_the_client(self) -> None:
        created = PaymentCreateRequest.model_validate(
            _create_payload(feFee="999", feConvRate="999")
        )
        updated = PaymentUpdateRequest.model_validate(
            {"feFee": "999", "feConvRate": "999", "convKms": "1"}
        )

        assert "fe_fee" not in created.model_dump()
        assert "fe_conv_rate" not in created.model_dump()
        assert updated.model_dump(exclude_unset=True) == {"conv_kms": Decimal("1")}


class TestFeColumns:
    @pytest.mark.parametrize("attribute", FE_COLUMNS)
    def test_columns_are_nullable_numeric_10_2(self, attribute: str) -> None:
        from services.complaint.models.payment import Payment

        column = Payment.__table__.c[attribute]

        assert isinstance(column.type, Numeric)
        assert (column.type.precision, column.type.scale) == (10, 2)
        assert column.nullable is True

    @pytest.mark.asyncio
    async def test_inputs_round_trip_and_update_stores_conv_kms_only(
        self, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.models.payment import Payment
        from services.complaint.services.payment_service import PaymentService

        from .factories import create_client, create_executive

        client = await create_client(db_session, test_tenant.id, test_user.id)
        executive = await create_executive(db_session, test_tenant.id)
        payment = Payment(
            tenant_id=test_tenant.id,
            case_reference="CASE-FE",
            case_type="RETAIL",
            vehicle_type="TWO_WHEELER",
            client_id=client.id,
            vehicle_registration_number="KA01FE0001",
            executive_employee_id=executive.id,
            billing_status="COMPANY_BILLING",
            fe_fee=Decimal("300"),
            fe_conv_rate=Decimal("5"),
            created_by=test_user.id,
            updated_by=test_user.id,
        )
        db_session.add(payment)
        await db_session.commit()
        await db_session.refresh(payment)

        assert payment.fe_fee == Decimal("300.00")
        assert payment.fe_conv_rate == Decimal("5.00")
        assert payment.conv_kms is None

        updated = await PaymentService(db_session).update(
            payment,
            PaymentUpdateRequest.model_validate({"convKms": "20", "feFee": "999"}),
            test_user.id,
        )

        assert updated.conv_kms == Decimal("20.00")
        assert updated.fe_fee == Decimal("300.00")
        response = PaymentResponse.model_validate(updated).model_dump(by_alias=True)
        assert str(response["feConv"]) == "100.00"
        assert str(response["totalFeFees"]) == "400.00"


class TestFeFieldsThroughTheApi:
    @pytest.mark.asyncio
    async def test_update_and_list_return_the_derived_amounts(
        self, payments_client: Any, db_session: Any, test_tenant: Any, test_user: Any
    ) -> None:
        from services.complaint.models.payment import Payment

        from .factories import create_client, create_executive

        client = await create_client(db_session, test_tenant.id, test_user.id)
        executive = await create_executive(db_session, test_tenant.id)
        payment = Payment(
            tenant_id=test_tenant.id,
            case_reference="CASE-FE-API",
            case_type="RETAIL",
            vehicle_type="TWO_WHEELER",
            client_id=client.id,
            vehicle_registration_number="KA01FE0002",
            executive_employee_id=executive.id,
            billing_status="COMPANY_BILLING",
            fe_fee=Decimal("300"),
            fe_conv_rate=Decimal("5"),
            created_by=test_user.id,
            updated_by=test_user.id,
        )
        db_session.add(payment)
        await db_session.commit()

        # feFee in the body is not a client input and must be ignored.
        updated = await payments_client.put(
            f"/api/v1/complaints/payments/{payment.id}",
            json={"convKms": "20", "feFee": "999"},
        )

        assert updated.status_code == 200, updated.text
        expected = {
            "feFee": "300.00",
            "feConvRate": "5.00",
            "convKms": "20.00",
            "feConv": "100.00",
            "totalFeFees": "400.00",
        }
        assert {key: updated.json()["data"][key] for key in expected} == expected

        listed = await payments_client.get("/api/v1/complaints/payments")

        assert listed.status_code == 200, listed.text
        item = listed.json()["data"]["items"][0]
        assert {key: item[key] for key in expected} == expected
