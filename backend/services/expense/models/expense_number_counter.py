"""
MindFlow Expense Service - Expense Number Counter Model

One row per tenant holding the last voucher number issued. Running voucher
numbers are issued by an upsert on this row, so the number and the expense
insert commit or roll back together and never leave a gap.

CREATE TABLE expense_number_counters (
    tenant_id UUID PRIMARY KEY,
    last_number INTEGER NOT NULL
);
"""

from uuid import UUID

from sqlalchemy import Integer
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from shared.database import Base


class ExpenseNumberCounter(Base):
    """Last expense voucher number issued for a tenant."""

    __tablename__ = "expense_number_counters"

    # Note: No ForeignKey as tenants table is in a different service
    tenant_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True),
        primary_key=True,
    )
    last_number: Mapped[int] = mapped_column(Integer, nullable=False)

    def __repr__(self) -> str:
        return f"<ExpenseNumberCounter(tenant_id={self.tenant_id}, last_number={self.last_number})>"
