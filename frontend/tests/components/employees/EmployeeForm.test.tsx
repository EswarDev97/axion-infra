/**
 * EmployeeForm Component Unit Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmployeeForm } from '@/components/employees/EmployeeForm';
import { departmentService, employeeService, positionService } from '@/services/hr';
import type { Employee, Position } from '@/services/hr/types';
import { roleService, type Role } from '@/services/roles';
import type { PaginatedResponse } from '@/services/api/types';

vi.mock('@/services/hr', () => ({
  employeeService: { list: vi.fn(), create: vi.fn(), update: vi.fn() },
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

function makePosition(id: string, title: string): Position {
  return {
    id,
    tenantId: 't-1',
    title,
    code: id.toUpperCase(),
    level: 1,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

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

const FIELD_EXECUTIVE = makePosition('pos-fe', 'Field Executive');
const OFFICE_POSITION = makePosition('pos-office', 'Accounts Executive');

// The form's labels are not bound to their inputs, so find a control through
// the label that sits in the same field wrapper.
function field(label: string): HTMLInputElement | HTMLSelectElement {
  const wrapper = screen.getByText(label, { selector: 'label' }).parentElement;
  const control = wrapper?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select');
  if (!control) throw new Error(`No control found for label "${label}"`);
  return control;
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

  describe('pay fields follow the position', () => {
    const user = userEvent.setup();

    beforeEach(() => {
      vi.mocked(positionService.list).mockResolvedValue(page([FIELD_EXECUTIVE, OFFICE_POSITION]));
      vi.mocked(employeeService.create).mockResolvedValue(makeEmployee());
      vi.mocked(employeeService.update).mockResolvedValue(makeEmployee());
    });

    const choosePosition = async (title: string, id: string) => {
      await screen.findByRole('option', { name: title });
      await user.selectOptions(field('Position'), id);
    };

    const fillRequiredForCreate = async () => {
      await user.type(screen.getByPlaceholderText('EMP001'), 'EMP100');
      await user.type(screen.getByPlaceholderText('John'), 'Asha');
      await user.type(screen.getByPlaceholderText('Doe'), 'Rao');
      await user.type(screen.getByPlaceholderText('john.doe@company.com'), 'asha@example.com');
      await user.type(screen.getByPlaceholderText('Enter password'), 'secret1');
      await user.type(screen.getByPlaceholderText('Confirm password'), 'secret1');
      await user.type(field('Hire Date'), '2026-01-01');
    };

    it('disables Salary and enables Rate per Case and Conv Rate for a Field Executive', async () => {
      render(<EmployeeForm />);
      await choosePosition('Field Executive', 'pos-fe');

      expect(field('Salary')).toBeDisabled();
      expect(field('Salary')).toHaveDisplayValue('');
      expect(field('Rate per Case')).toBeEnabled();
      expect(field('Conv Rate')).toBeEnabled();
    });

    it('enables Salary and disables both rates for any other position', async () => {
      render(<EmployeeForm />);
      await choosePosition('Accounts Executive', 'pos-office');

      expect(field('Salary')).toBeEnabled();
      expect(field('Rate per Case')).toBeDisabled();
      expect(field('Rate per Case')).toHaveDisplayValue('');
      expect(field('Conv Rate')).toBeDisabled();
      expect(field('Conv Rate')).toHaveDisplayValue('');
    });

    it('keeps the rates disabled until a position is chosen', async () => {
      render(<EmployeeForm />);
      await screen.findByRole('option', { name: 'Field Executive' });

      expect(field('Salary')).toBeEnabled();
      expect(field('Rate per Case')).toBeDisabled();
      expect(field('Conv Rate')).toBeDisabled();
    });

    it('shows a typed salary and typed rates again after switching position away and back', async () => {
      render(<EmployeeForm />);
      await choosePosition('Accounts Executive', 'pos-office');
      await user.type(field('Salary'), '40000');

      await user.selectOptions(field('Position'), 'pos-fe');
      expect(field('Salary')).toHaveDisplayValue('');
      await user.type(field('Rate per Case'), '300');
      await user.type(field('Conv Rate'), '5');

      await user.selectOptions(field('Position'), 'pos-office');
      expect(field('Salary')).toHaveDisplayValue('40000');
      expect(field('Rate per Case')).toHaveDisplayValue('');

      await user.selectOptions(field('Position'), 'pos-fe');
      expect(field('Rate per Case')).toHaveDisplayValue('300');
      expect(field('Conv Rate')).toHaveDisplayValue('5');
    });

    it('creates a Field Executive with the rates and a null salary', async () => {
      render(<EmployeeForm onSuccess={vi.fn()} />);
      await fillRequiredForCreate();
      await choosePosition('Field Executive', 'pos-fe');
      await user.type(field('Rate per Case'), '300');
      await user.type(field('Conv Rate'), '5.5');

      await user.click(screen.getByRole('button', { name: 'Create Employee' }));

      expect(employeeService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          positionId: 'pos-fe',
          salary: null,
          ratePerCase: '300',
          convRate: '5.5',
        })
      );
    });

    it('sends null for a rate left blank on a Field Executive', async () => {
      render(<EmployeeForm onSuccess={vi.fn()} />);
      await fillRequiredForCreate();
      await choosePosition('Field Executive', 'pos-fe');
      await user.type(field('Rate per Case'), '300');

      await user.click(screen.getByRole('button', { name: 'Create Employee' }));

      expect(employeeService.create).toHaveBeenCalledWith(
        expect.objectContaining({ ratePerCase: '300', convRate: null })
      );
    });

    it('creates any other position with the salary and null rates', async () => {
      render(<EmployeeForm onSuccess={vi.fn()} />);
      await fillRequiredForCreate();
      await choosePosition('Accounts Executive', 'pos-office');
      await user.type(field('Salary'), '40000');

      await user.click(screen.getByRole('button', { name: 'Create Employee' }));

      expect(employeeService.create).toHaveBeenCalledWith(
        expect.objectContaining({ salary: 40000, ratePerCase: null, convRate: null })
      );
    });

    describe('editing', () => {
      const fieldExecutive = makeEmployee({
        positionId: 'pos-fe',
        positionTitle: 'Field Executive',
        ratePerCase: '300.00',
        convRate: '5.00',
      });

      it('pre-fills the rates of a Field Executive and leaves Salary disabled and empty', () => {
        render(<EmployeeForm employee={fieldExecutive} onSuccess={vi.fn()} />);

        expect(field('Rate per Case')).toHaveDisplayValue('300.00');
        expect(field('Conv Rate')).toHaveDisplayValue('5.00');
        expect(field('Salary')).toBeDisabled();
        expect(field('Salary')).toHaveDisplayValue('');
      });

      it('saves a Field Executive with the rates and a null salary', async () => {
        render(<EmployeeForm employee={fieldExecutive} onSuccess={vi.fn()} />);
        await user.clear(field('Conv Rate'));
        await user.type(field('Conv Rate'), '6');

        await user.click(screen.getByRole('button', { name: 'Update Employee' }));

        expect(employeeService.update).toHaveBeenCalledWith(
          'emp-1',
          expect.objectContaining({ salary: null, ratePerCase: '300.00', convRate: '6' })
        );
      });

      it('saves any other position with null rates', async () => {
        const office = makeEmployee({ salary: 40000 });
        render(<EmployeeForm employee={office} onSuccess={vi.fn()} />);

        await user.click(screen.getByRole('button', { name: 'Update Employee' }));

        expect(employeeService.update).toHaveBeenCalledWith(
          'emp-1',
          expect.objectContaining({ salary: 40000, ratePerCase: null, convRate: null })
        );
      });

      it.each([
        ['a negative rate', '-5'],
        ['a rate over 99999999.99', '100000000'],
        ['a rate with 3 decimals', '1.234'],
      ])('shows a message and does not save %s', async (_name, typed) => {
        render(<EmployeeForm employee={fieldExecutive} onSuccess={vi.fn()} />);
        await user.clear(field('Rate per Case'));
        await user.type(field('Rate per Case'), typed);

        expect(
          await screen.findByText(/Rate per Case must be 0 to 99999999\.99 with at most 2 decimal places/)
        ).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Update Employee' }));

        expect(employeeService.update).not.toHaveBeenCalled();
      });

      it('does not validate the rates of an employee whose position does not use them', async () => {
        const office = makeEmployee({ salary: 40000, ratePerCase: '-5' });
        render(<EmployeeForm employee={office} onSuccess={vi.fn()} />);

        await user.click(screen.getByRole('button', { name: 'Update Employee' }));

        expect(employeeService.update).toHaveBeenCalledTimes(1);
      });
    });
  });
});
