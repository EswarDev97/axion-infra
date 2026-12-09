"""
Complaint Service FE amount calculation unit tests.

Pure functions, no DB access. FE Conv = FE Conv Rate x Conv KMs and
Total FE Fees = FE Fees + FE Conv, both rounded half up to 2 decimals.
The same rows are checked on the frontend (tests/utils/feFees.test.ts).
"""

from decimal import Decimal
from typing import Optional

import pytest

from services.complaint.fe_fees import FeAmounts, compute_fe_amounts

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
