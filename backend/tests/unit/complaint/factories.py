"""
Complaint service test factories.

Rows that other services own (employees, positions) are built here straight
from their models, so every Work test shares one definition of a client and
of a Field Executive.
"""

from datetime import date
from decimal import Decimal
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

# The real auth models must load before the HR models, which would otherwise
# register stub "tenants"/"users" tables that clash with them (shared/models.py).
import services.auth.models  # noqa: F401
from services.complaint.models.client import Client
from services.hr.models import Employee, Position


async def create_client(db: AsyncSession, tenant_id: UUID, user_id: UUID) -> Client:
    client = Client(
        tenant_id=tenant_id,
        name="Acme Insurer",
        code=f"ACME-{uuid4().hex[:8]}",
        type="CLIENT",
        is_active=True,
        created_by=user_id,
        updated_by=user_id,
    )
    db.add(client)
    await db.commit()
    await db.refresh(client)
    return client


async def create_executive(
    db: AsyncSession,
    tenant_id: UUID,
    rate_per_case: Optional[Decimal] = None,
    conveyance_rate: Optional[Decimal] = None,
    user_id: Optional[UUID] = None,
) -> Employee:
    """An active employee whose position title is "Field Executive".

    rate_per_case / conveyance_rate are the Rate per Case and Conv Rate on
    the employee record; user_id links the login a Field Executive uses.
    """
    position = Position(
        tenant_id=tenant_id,
        title="Field Executive",
        code=f"FE-{uuid4().hex[:8]}",
    )
    db.add(position)
    await db.flush()

    employee = Employee(
        tenant_id=tenant_id,
        employee_code=f"E-{uuid4().hex[:8]}",
        first_name="Field",
        last_name="Executive",
        email=f"field.executive.{uuid4().hex[:8]}@example.com",
        position_id=position.id,
        date_of_joining=date.today(),
        rate_per_case=rate_per_case,
        conveyance_rate=conveyance_rate,
        user_id=user_id,
    )
    db.add(employee)
    await db.commit()
    await db.refresh(employee)
    return employee
