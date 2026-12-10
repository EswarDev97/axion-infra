"""
Expense voucher number tests.

The per-tenant counter table backs running voucher numbers: EXP-00001,
EXP-00002, ... per tenant, issued inside the create transaction so a failed
create never burns a number.
"""

import asyncio
from datetime import date
from uuid import UUID, uuid4

import pytest
from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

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


async def _create_request(session: AsyncSession, tenant_id: UUID, user_id: UUID) -> str:
    from services.expense.services.expense_service import ExpenseService

    request = await ExpenseService(session).create_request(
        tenant_id=tenant_id,
        employee_id=uuid4(),
        title="Fuel",
        expense_date=date(2026, 12, 1),
        created_by=user_id,
    )
    return request.request_number


class TestRunningVoucherNumbers:
    async def test_numbers_run_consecutively_from_one(
        self, db_session: AsyncSession, test_tenant_id: UUID, test_user_id: UUID
    ):
        numbers = [
            await _create_request(db_session, test_tenant_id, test_user_id)
            for _ in range(3)
        ]

        assert numbers == ["EXP-00001", "EXP-00002", "EXP-00003"]

    async def test_each_tenant_has_its_own_sequence(
        self,
        db_session: AsyncSession,
        test_tenant_id: UUID,
        test_tenant_id_2: UUID,
        test_user_id: UUID,
    ):
        first = await _create_request(db_session, test_tenant_id, test_user_id)
        second = await _create_request(db_session, test_tenant_id, test_user_id)
        other = await _create_request(db_session, test_tenant_id_2, test_user_id)
        third = await _create_request(db_session, test_tenant_id, test_user_id)

        assert (first, second, third) == ("EXP-00001", "EXP-00002", "EXP-00003")
        assert other == "EXP-00001"

    async def test_numbers_grow_past_five_digits_without_truncating(
        self, db_session: AsyncSession, test_tenant_id: UUID, test_user_id: UUID
    ):
        from services.expense.models.expense_number_counter import ExpenseNumberCounter

        db_session.add(ExpenseNumberCounter(tenant_id=test_tenant_id, last_number=99999))
        await db_session.commit()

        assert (
            await _create_request(db_session, test_tenant_id, test_user_id)
            == "EXP-100000"
        )

    async def test_a_create_that_fails_after_numbering_leaves_no_gap(
        self,
        db_session: AsyncSession,
        test_tenant_id: UUID,
        test_user_id: UUID,
        monkeypatch: pytest.MonkeyPatch,
    ):
        first = await _create_request(db_session, test_tenant_id, test_user_id)

        async def failing_flush(*args: object, **kwargs: object) -> None:
            raise RuntimeError("insert failed")

        monkeypatch.setattr(db_session, "flush", failing_flush)
        with pytest.raises(RuntimeError, match="insert failed"):
            await _create_request(db_session, test_tenant_id, test_user_id)
        monkeypatch.undo()
        # What the request-scoped session does when the handler raises.
        await db_session.rollback()

        second = await _create_request(db_session, test_tenant_id, test_user_id)

        assert (first, second) == ("EXP-00001", "EXP-00002")

    async def test_parallel_creates_get_distinct_consecutive_numbers(
        self,
        async_engine: AsyncEngine,
        # Not used directly: it truncates every table once the test ends.
        db_session: AsyncSession,
        test_tenant_id: UUID,
        test_user_id: UUID,
    ):
        factory = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)

        async def create_on_its_own_session() -> str:
            async with factory() as session:
                return await _create_request(session, test_tenant_id, test_user_id)

        numbers = await asyncio.gather(*(create_on_its_own_session() for _ in range(10)))

        assert sorted(numbers) == [f"EXP-{n:05d}" for n in range(1, 11)]
