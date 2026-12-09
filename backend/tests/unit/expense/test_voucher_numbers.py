"""
Expense voucher number tests.

T10: the per-tenant counter table that backs running voucher numbers.
"""

import pytest
from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


class TestExpenseNumberCounterModel:
    """The counter is one row per tenant."""

    async def test_counter_row_can_be_saved_and_read(self, db_session, test_tenant):
        from services.expense.models.expense_number_counter import ExpenseNumberCounter

        db_session.add(ExpenseNumberCounter(tenant_id=test_tenant.id, last_number=1))
        await db_session.commit()

        row = (
            await db_session.execute(
                select(ExpenseNumberCounter).where(
                    ExpenseNumberCounter.tenant_id == test_tenant.id
                )
            )
        ).scalar_one()
        assert row.tenant_id == test_tenant.id
        assert row.last_number == 1

    async def test_second_counter_row_for_same_tenant_is_rejected(
        self, db_session, test_tenant
    ):
        from services.expense.models.expense_number_counter import ExpenseNumberCounter

        db_session.add(ExpenseNumberCounter(tenant_id=test_tenant.id, last_number=1))
        await db_session.commit()

        # Core insert so the database, not the ORM identity map, enforces the key.
        with pytest.raises(IntegrityError):
            await db_session.execute(
                insert(ExpenseNumberCounter).values(
                    tenant_id=test_tenant.id, last_number=2
                )
            )
        await db_session.rollback()

    async def test_counter_row_without_last_number_is_rejected(
        self, db_session, test_tenant
    ):
        from services.expense.models.expense_number_counter import ExpenseNumberCounter

        with pytest.raises(IntegrityError):
            await db_session.execute(
                insert(ExpenseNumberCounter).values(tenant_id=test_tenant.id)
            )
        await db_session.rollback()
