"""
MindFlow Complaint Service - Field Executive fee amounts

FE Conv = FE Conv Rate x Conv KMs and Total FE Fees = FE Fees + FE Conv, both
rounded half up to 2 decimals. These are derived on read, never stored, so
they cannot drift from the three stored inputs.

This module sits beside `services/` rather than inside it because the
`services` package imports other services, which would create an import
cycle with the response schema that also needs this calculation.
"""

from decimal import ROUND_HALF_UP, Decimal
from typing import NamedTuple, Optional

_CENT = Decimal("0.01")


class FeAmounts(NamedTuple):
    fe_conv: Optional[Decimal]
    total_fe_fees: Optional[Decimal]


def compute_fe_amounts(
    fe_fee: Optional[Decimal],
    fe_conv_rate: Optional[Decimal],
    conv_kms: Optional[Decimal],
) -> FeAmounts:
    """A blank rate gives no conveyance and no total; a blank fee gives no
    total; blank KMs count as 0. A rate or fee of 0 is a value, not blank."""
    if fe_conv_rate is None:
        return FeAmounts(None, None)

    kms = Decimal(0) if conv_kms is None else conv_kms
    fe_conv = (fe_conv_rate * kms).quantize(_CENT, rounding=ROUND_HALF_UP)
    if fe_fee is None:
        return FeAmounts(fe_conv, None)

    return FeAmounts(fe_conv, (fe_fee + fe_conv).quantize(_CENT, rounding=ROUND_HALF_UP))
