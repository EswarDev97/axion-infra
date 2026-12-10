/**
 * EmployeeList Component Unit Tests
 * The role chosen in the filter bar narrows the list and survives paging.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation';
import { EmployeeList } from '@/components/employees/EmployeeList';
import { employeeService } from '@/services/hr';
import { useAuthStore } from '@/stores/authStore';
import type { Employee } from '@/services/hr/types';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
}));

vi.mock('@/services/hr', () => ({
  employeeService: { list: vi.fn(), updateStatus: vi.fn(), changePassword: vi.fn() },
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: vi.fn(),
}));

const push = vi.fn();

const manager: Employee = {
  id: 'emp-1',
  tenantId: 't-1',
  employeeCode: 'EMP001',
  firstName: 'Chitra',
  lastName: 'Rao',
  fullName: 'Chitra Rao',
  email: 'chitra@example.com',
  positionId: 'pos-1',
  positionTitle: 'Manager',
  dateOfJoining: '2026-01-01',
  status: 'ACTIVE',
  employmentType: 'FULL_TIME',
  role: 'MANAGER',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

type ListFilters = Record<string, unknown>;

function lastListCall(): ListFilters {
  const calls = vi.mocked(employeeService.list).mock.calls;
  return calls[calls.length - 1][0] as ListFilters;
}

async function renderList(searchParams: Parameters<typeof EmployeeList>[0]['searchParams']) {
  render(<EmployeeList searchParams={searchParams} />);
  await screen.findByText('Chitra Rao');
}

describe('EmployeeList role filter', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
    vi.mocked(useAuthStore).mockReturnValue({
      hasRole: () => false,
    } as unknown as ReturnType<typeof useAuthStore>);
    vi.mocked(employeeService.list).mockResolvedValue({
      items: [manager],
      pagination: {
        page: 1,
        pageSize: 20,
        totalItems: 40,
        totalPages: 2,
        hasNext: true,
        hasPrevious: false,
      },
    });
  });

  it('asks the service for the role in the URL', async () => {
    await renderList({ role: 'MANAGER' });

    expect(employeeService.list).toHaveBeenCalledWith(expect.objectContaining({ role: 'MANAGER' }));
  });

  it('sends no role when the URL has none', async () => {
    await renderList({});

    expect(lastListCall()).not.toHaveProperty('role');
  });

  it('sends the role together with the other filters', async () => {
    await renderList({ role: 'MANAGER', status: 'ACTIVE', search: 'chitra' });

    expect(lastListCall()).toEqual(
      expect.objectContaining({ role: 'MANAGER', status: 'ACTIVE', search: 'chitra' })
    );
  });

  it('keeps the role and the other filters in the URL when the page changes', async () => {
    await renderList({ role: 'MANAGER', status: 'ACTIVE' });

    await user.click(screen.getByRole('button', { name: 'Go to page 2' }));

    expect(push).toHaveBeenCalledTimes(1);
    const url = new URL(push.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toBe('/dashboard/employees');
    expect(url.searchParams.get('role')).toBe('MANAGER');
    expect(url.searchParams.get('status')).toBe('ACTIVE');
    expect(url.searchParams.get('page')).toBe('2');
  });
});
