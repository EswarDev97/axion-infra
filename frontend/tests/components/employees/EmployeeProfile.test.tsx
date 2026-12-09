/**
 * EmployeeProfile Component Unit Tests
 * A Field Executive's profile shows Rate per Case and Conv Rate in place of Salary.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmployeeProfile } from '@/components/employees/EmployeeProfile';
import { employeeService } from '@/services/hr';
import type { Employee } from '@/services/hr/types';

vi.mock('@/services/hr', () => ({
  employeeService: { getById: vi.fn() },
}));

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    tenantId: 't-1',
    employeeCode: 'EMP001',
    firstName: 'Jane',
    lastName: 'Doe',
    fullName: 'Jane Doe',
    email: 'jane@example.com',
    positionId: 'pos-office',
    positionTitle: 'Accounts Executive',
    dateOfJoining: '2026-01-01',
    status: 'ACTIVE',
    employmentType: 'FULL_TIME',
    salary: null,
    ratePerCase: null,
    convRate: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

async function renderProfile(employee: Employee) {
  vi.mocked(employeeService.getById).mockResolvedValue(employee);
  render(<EmployeeProfile employeeId={employee.id} />);
  await screen.findByText('Employee Code');
}

// Value shown next to a label in the profile grid, or null when there is no such row.
function rowValue(label: string): string | null {
  const term = screen.queryByText(label, { selector: 'dt' });
  return term ? (term.nextElementSibling?.textContent ?? null) : null;
}

describe('EmployeeProfile pay rows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Rate per Case and Conv Rate, and no Salary row, for a Field Executive', async () => {
    await renderProfile(
      makeEmployee({
        positionTitle: 'Field Executive',
        ratePerCase: '300.00',
        convRate: '5.5',
      })
    );

    expect(rowValue('Rate per Case')).toBe('300.00');
    expect(rowValue('Conv Rate')).toBe('5.50');
    expect(rowValue('Salary')).toBeNull();
  });

  it('shows Not set for a Field Executive whose rates are blank', async () => {
    await renderProfile(makeEmployee({ positionTitle: 'Field Executive' }));

    expect(rowValue('Rate per Case')).toBe('Not set');
    expect(rowValue('Conv Rate')).toBe('Not set');
  });

  it('shows a rate of 0 as 0.00, not as Not set', async () => {
    await renderProfile(
      makeEmployee({ positionTitle: 'Field Executive', ratePerCase: '0.00', convRate: '0.00' })
    );

    expect(rowValue('Rate per Case')).toBe('0.00');
    expect(rowValue('Conv Rate')).toBe('0.00');
  });

  it('shows Salary and no rate rows for any other position', async () => {
    await renderProfile(makeEmployee({ salary: 40000.5 }));

    expect(rowValue('Salary')).toBe('40,000.50');
    expect(rowValue('Rate per Case')).toBeNull();
    expect(rowValue('Conv Rate')).toBeNull();
  });

  it('shows Not set for a blank Salary on any other position', async () => {
    await renderProfile(makeEmployee());

    expect(rowValue('Salary')).toBe('Not set');
  });
});
