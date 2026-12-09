/**
 * EmployeeForm Component Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmployeeForm } from '@/components/employees/EmployeeForm';
import { departmentService, employeeService, positionService } from '@/services/hr';
import { roleService, type Role } from '@/services/roles';
import type { PaginatedResponse } from '@/services/api/types';

vi.mock('@/services/hr', () => ({
  employeeService: { list: vi.fn() },
  departmentService: { list: vi.fn() },
  positionService: { list: vi.fn() },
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

describe('EmployeeForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(departmentService.list).mockResolvedValue(page([]));
    vi.mocked(positionService.list).mockResolvedValue(page([]));
    vi.mocked(employeeService.list).mockResolvedValue(page([]));
    vi.mocked(roleService.list).mockResolvedValue(
      page([makeRole('SUPER_ADMIN', 'Super Admin'), makeRole('EMPLOYEE', 'Employee')])
    );
  });

  it('does not offer Super Admin in the Role dropdown', async () => {
    render(<EmployeeForm />);

    expect(await screen.findByRole('option', { name: 'Employee' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Super Admin' })).not.toBeInTheDocument();
  });
});
