/**
 * EmployeeFilters Component Unit Tests
 * Role filter control: the list can be narrowed to one role.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRouter, useSearchParams } from 'next/navigation';
import { EmployeeFilters } from '@/components/employees/EmployeeFilters';
import { departmentService } from '@/services/hr';
import { roleService, type Role } from '@/services/roles';
import type { PaginatedResponse } from '@/services/api/types';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

vi.mock('@/services/hr', () => ({
  departmentService: { list: vi.fn() },
}));

vi.mock('@/services/roles', () => ({
  roleService: { list: vi.fn() },
}));

function page<T>(items: T[]): PaginatedResponse<T> {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: 100,
      totalItems: items.length,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    },
  };
}

function makeRole(code: string, name: string): Role {
  return {
    id: `role-${code}`,
    code,
    name,
    isSystemRole: true,
    permissions: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

const push = vi.fn();

function openWithUrl(query = '') {
  vi.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(query) as unknown as ReturnType<typeof useSearchParams>
  );
  return render(<EmployeeFilters />);
}

function roleSelect(): HTMLSelectElement {
  return screen.getByLabelText('Filter by role') as HTMLSelectElement;
}

describe('EmployeeFilters role filter', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
    vi.mocked(departmentService.list).mockResolvedValue(page([]));
    vi.mocked(roleService.list).mockResolvedValue(
      page([
        makeRole('SUPER_ADMIN', 'Super Admin'),
        makeRole('MANAGER', 'Manager'),
        makeRole('EMPLOYEE', 'Employee'),
      ])
    );
  });

  it('lists All Roles and every role, Super Admin included, with the display labels', async () => {
    openWithUrl();

    expect(await screen.findByRole('option', { name: 'Wings Manager' })).toBeInTheDocument();
    const labels = Array.from(roleSelect().options).map((option) => option.textContent);
    expect(labels).toEqual(['All Roles', 'SUPER ADMIN', 'Wings Manager', 'EMPLOYEE']);
  });

  it('puts the chosen role in the URL and goes back to page 1', async () => {
    openWithUrl('page=3');
    await screen.findByRole('option', { name: 'Wings Manager' });

    await user.selectOptions(roleSelect(), 'MANAGER');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    expect(push).toHaveBeenCalledTimes(1);
    const url = new URL(push.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toBe('/dashboard/employees');
    expect(url.searchParams.get('role')).toBe('MANAGER');
    expect(url.searchParams.get('page')).toBe('1');
  });

  it('keeps the role together with the other filters', async () => {
    openWithUrl('status=ACTIVE');
    await screen.findByRole('option', { name: 'Wings Manager' });

    await user.selectOptions(roleSelect(), 'EMPLOYEE');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    const url = new URL(push.mock.calls[0][0] as string, 'http://localhost');
    expect(url.searchParams.get('role')).toBe('EMPLOYEE');
    expect(url.searchParams.get('status')).toBe('ACTIVE');
  });

  it('starts on the role in the URL', async () => {
    openWithUrl('role=MANAGER');
    await screen.findByRole('option', { name: 'Wings Manager' });

    expect(roleSelect()).toHaveDisplayValue('Wings Manager');
  });

  it('removes the role from the URL when All Roles is chosen', async () => {
    openWithUrl('role=MANAGER');
    await screen.findByRole('option', { name: 'Wings Manager' });

    await user.selectOptions(roleSelect(), '');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));

    const url = new URL(push.mock.calls[0][0] as string, 'http://localhost');
    expect(url.searchParams.has('role')).toBe(false);
  });

  it('clears the role with the other filters', async () => {
    openWithUrl('role=MANAGER');
    await screen.findByRole('option', { name: 'Wings Manager' });

    await user.click(screen.getByRole('button', { name: /clear/i }));

    expect(push).toHaveBeenCalledWith('/dashboard/employees');
    expect(roleSelect()).toHaveDisplayValue('All Roles');
  });

  it('shows a message when the roles cannot be loaded, and keeps All Roles', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(roleService.list).mockRejectedValue(new Error('network down'));
    openWithUrl();

    expect(await screen.findByText('Could not load roles')).toBeInTheDocument();
    expect(Array.from(roleSelect().options).map((option) => option.textContent)).toEqual([
      'All Roles',
    ]);
    consoleError.mockRestore();
  });
});
