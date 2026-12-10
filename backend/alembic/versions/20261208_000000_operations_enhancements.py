"""Operations enhancements - rates, Work FE fees and running expense voucher numbers

Revision ID: 20261208_000000
Revises: 20260519_000000, 20260825_000000
Create Date: 2026-12-08

Merges the two open heads and adds, all additive:
- clients: two_wheeler_rate, four_wheeler_rate, commercial_rate, conveyance_rate
- employees: rate_per_case, conveyance_rate (Field Executive pay)
- payments: fe_fee, fe_conv_rate, conv_kms (FE Conv and Total FE Fees are
  derived in the API, never stored)
- expense_number_counters: one row per tenant holding the last voucher number

Every new column is NUMERIC(10,2) NULL, so existing rows are untouched.
downgrade() drops exactly what upgrade() adds.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "20261208_000000"
down_revision = ("20260519_000000", "20260825_000000")
branch_labels = None
depends_on = None


# (table, column) pairs added by this revision, in creation order.
_RATE_COLUMNS = (
    ("clients", "two_wheeler_rate"),
    ("clients", "four_wheeler_rate"),
    ("clients", "commercial_rate"),
    ("clients", "conveyance_rate"),
    ("employees", "rate_per_case"),
    ("employees", "conveyance_rate"),
    ("payments", "fe_fee"),
    ("payments", "fe_conv_rate"),
    ("payments", "conv_kms"),
)


def upgrade() -> None:
    for table, column in _RATE_COLUMNS:
        op.add_column(table, sa.Column(column, sa.Numeric(10, 2), nullable=True))

    op.create_table(
        "expense_number_counters",
        sa.Column("tenant_id", UUID(as_uuid=True), nullable=False),
        sa.Column("last_number", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("tenant_id"),
    )


def downgrade() -> None:
    op.drop_table("expense_number_counters")

    for table, column in reversed(_RATE_COLUMNS):
        op.drop_column(table, column)
