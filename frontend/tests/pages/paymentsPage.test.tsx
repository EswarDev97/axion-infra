/**
 * Payments Page Tests
 * Task T12 — list, search, pagination
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaymentsPageClient } from '@/app/(app)/dashboard/payments/PaymentsPageClient';
import { paymentService, type Payment } from '@/services/complaint/paymentService';
import { clientService } from '@/services/complaint/clientService';
import { employeeService } from '@/services/hr/hrService';
import type { Employee } from '@/services/hr/types';
import { useAuthStore } from '@/stores/authStore';

// Default: full payments:create + hr:read:all access, no EMPLOYEE role
// (matches HR_ADMIN/MANAGER, the roles these pre-existing tests assume).
// Tests specific to the EMPLOYEE experience override this per-test.
vi.mock('@/stores/authStore', () => ({
  useAuthStore: vi.fn(
    (
      selector: (state: {
        hasPermission: (p: string) => boolean;
        hasAnyPermission: (p: string[]) => boolean;
        hasAnyRole: (r: string[]) => boolean;
      }) => unknown
    ) =>
      selector({
        hasPermission: () => true,
        hasAnyPermission: () => true,
        hasAnyRole: () => false,
      })
  ),
}));

vi.mock('@/services/complaint/paymentService', async () => {
  const actual = await vi.importActual<typeof import('@/services/complaint/paymentService')>(
    '@/services/complaint/paymentService'
  );
  return {
    ...actual,
    paymentService: {
      list: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('@/services/complaint/clientService', async () => {
  const actual = await vi.importActual<typeof import('@/services/complaint/clientService')>(
    '@/services/complaint/clientService'
  );
  return {
    ...actual,
    clientService: {
      list: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('@/services/hr/hrService', async () => {
  const actual = await vi.importActual<typeof import('@/services/hr/hrService')>(
    '@/services/hr/hrService'
  );
  return {
    ...actual,
    employeeService: {
      ...actual.employeeService,
      list: vi.fn(),
      getMe: vi.fn(),
      fieldExecutives: vi.fn(),
    },
  };
});

type WorkSheet = Record<string, unknown>;
type WorkBook = { SheetNames: string[]; Sheets: Record<string, WorkSheet> };

const mockedJsonToSheet = vi.fn((_rows: Record<string, unknown>[]): WorkSheet => ({}));
const mockedBookNew = vi.fn((): WorkBook => ({ SheetNames: [], Sheets: {} }));
const mockedBookAppendSheet = vi.fn((_wb: WorkBook, _ws: WorkSheet, _name?: string) => undefined);
const mockedWriteFile = vi.fn((_wb: WorkBook, _filename: string) => undefined);

vi.mock('xlsx', () => ({
  utils: {
    json_to_sheet: (rows: Record<string, unknown>[]) => mockedJsonToSheet(rows),
    book_new: () => mockedBookNew(),
    book_append_sheet: (wb: WorkBook, ws: WorkSheet, name?: string) =>
      mockedBookAppendSheet(wb, ws, name),
  },
  writeFile: (wb: WorkBook, filename: string) => mockedWriteFile(wb, filename),
}));

const mockedList = paymentService.list as unknown as ReturnType<typeof vi.fn>;
const mockedClientList = clientService.list as unknown as ReturnType<typeof vi.fn>;
const mockedEmployeeList = employeeService.list as unknown as ReturnType<typeof vi.fn>;
const mockedGetMe = employeeService.getMe as unknown as ReturnType<typeof vi.fn>;
const mockedFieldExecutives = employeeService.fieldExecutives as unknown as ReturnType<typeof vi.fn>;

const makePayment = (overrides: Partial<Payment> = {}): Payment => ({
  id: 'pay-1',
  caseReference: 'CASE-1001',
  caseType: 'RETAIL',
  vehicleType: 'FOUR_WHEELER',
  clientId: 'client-abc-123',
  financeId: null,
  vehicleRegistrationNumber: 'KA01AB1234',
  executiveEmployeeId: 'emp-xyz-789',
  caseStatus: 'ASSIGNED',
  billingStatus: 'COMPANY_BILLING',
  paymentMode: null,
  utrNumber: null,
  transactionDatetime: null,
  amount: 5000,
  createdAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
  ...overrides,
});

describe('PaymentsPageClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // vi.clearAllMocks() clears call history but not a custom
    // mockImplementation set by an individual test — restore the default
    // full-access behavior here so later tests aren't affected by an
    // earlier test's override (see 'read-only access' describe block).
    (useAuthStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (
        selector: (state: {
          hasPermission: (p: string) => boolean;
          hasAnyPermission: (p: string[]) => boolean;
          hasAnyRole: (r: string[]) => boolean;
        }) => unknown
      ) =>
        selector({
          hasPermission: () => true,
          hasAnyPermission: () => true,
          hasAnyRole: () => false,
        })
    );
    mockedList.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 200,
      pages: 0,
    });
    mockedClientList.mockImplementation((params?: { type?: string }) => {
      if (params?.type === 'FINANCER') {
        return Promise.resolve({
          items: [
            { id: 'financer-1', name: 'Acme Finance Co', code: 'FIN', type: 'FINANCER', isActive: true, createdAt: '', updatedAt: '' },
          ],
          total: 1,
          page: 1,
          limit: 200,
          pages: 1,
        });
      }
      return Promise.resolve({
        items: [
          { id: 'client-1', name: 'Acme Insurance', code: 'ACME', type: 'CLIENT', isActive: true, createdAt: '', updatedAt: '' },
        ],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });
    });
    const janeDoe = {
      id: 'emp-1',
      tenantId: 't-1',
      employeeCode: 'E001',
      firstName: 'Jane',
      lastName: 'Doe',
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      positionId: 'pos-1',
      positionTitle: 'Field Executive',
      dateOfJoining: '2026-01-01',
      status: 'ACTIVE',
      employmentType: 'FULL_TIME',
      createdAt: '',
      updatedAt: '',
    };
    mockedEmployeeList.mockResolvedValue({
      items: [janeDoe],
      pagination: { page: 1, pageSize: 200, totalItems: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
    mockedGetMe.mockResolvedValue(janeDoe);
    mockedFieldExecutives.mockResolvedValue([janeDoe]);
  });

  describe('list rendering', () => {
    it('renders table rows for returned payments, resolving client/executive ids to names', async () => {
      const payment = makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      const row = screen.getByText('CASE-1001').closest('tr') as HTMLElement;
      expect(within(row).getByText('1')).toBeInTheDocument();
      expect(within(row).getByText('RETAIL')).toBeInTheDocument();
      expect(within(row).getByText('Acme Insurance')).toBeInTheDocument();
      expect(within(row).getByText('KA01AB1234')).toBeInTheDocument();
      expect(within(row).getByText('Jane Doe')).toBeInTheDocument();
      expect(within(row).getByText('ASSIGNED')).toBeInTheDocument();
      expect(within(row).getByText('COMPANY_BILLING')).toBeInTheDocument();
      expect(within(row).getByText('5000')).toBeInTheDocument();
    });

    it('falls back to the raw id when a client/executive lookup is unavailable', async () => {
      const payment = makePayment({ clientId: 'client-abc-123', executiveEmployeeId: 'emp-xyz-789' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      expect(screen.getByText('client-abc-123')).toBeInTheDocument();
      expect(screen.getByText('emp-xyz-789')).toBeInTheDocument();
    });

    it('re-calls paymentService.list with the search term on Enter', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const searchInput = screen.getByPlaceholderText(/search payments/i);
      await user.type(searchInput, 'CASE-1001{Enter}');

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'CASE-1001' })
        );
      });
    });

    it('tells the user in the search box that the UTR number can be searched', async () => {
      render(<PaymentsPageClient />);
      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      expect(screen.getByPlaceholderText(/search payments/i)).toHaveAttribute(
        'placeholder',
        expect.stringMatching(/UTR/)
      );
    });
  });

  describe('sorting', () => {
    it('clicking a column header sorts ascending, and clicking it again flips to descending', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const amountHeader = screen.getByRole('button', { name: /amount/i });
      await user.click(amountHeader);

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'amount', sortOrder: 'asc' })
        );
      });

      await user.click(amountHeader);

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'amount', sortOrder: 'desc' })
        );
      });
    });

    it('clicking a different column header resets to ascending order', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      await user.click(screen.getByRole('button', { name: /amount/i }));
      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'amount', sortOrder: 'asc' })
        );
      });
      await user.click(screen.getByRole('button', { name: /amount/i }));
      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'amount', sortOrder: 'desc' })
        );
      });

      await user.click(screen.getByRole('button', { name: /case reference/i }));
      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'caseReference', sortOrder: 'asc' })
        );
      });
    });

    it('renders sortable headers for Client, Finance, and Executive (name-joined columns)', async () => {
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const table = screen.getByRole('table');
      expect(within(table).getByRole('button', { name: /^client$/i })).toBeInTheDocument();
      expect(within(table).getByRole('button', { name: /finance/i })).toBeInTheDocument();
      expect(within(table).getByRole('button', { name: /executive/i })).toBeInTheDocument();
    });

    it('sorts by the Case Type column', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      await user.click(screen.getByRole('button', { name: /case type/i }));

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'caseType', sortOrder: 'asc' })
        );
      });
    });
  });

  describe('pagination', () => {
    it('renders page-number buttons and clicking one fetches that page', async () => {
      const user = userEvent.setup();
      mockedList.mockResolvedValue({
        items: [],
        total: 100,
        page: 1,
        limit: 20,
        pages: 5,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      expect(screen.getByText(/showing 1-20 of 100 results/i)).toBeInTheDocument();
      expect(screen.getByText(/page 1 of 5/i)).toBeInTheDocument();
      const page3Button = screen.getByRole('button', { name: '3' });
      await user.click(page3Button);

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ page: 3 })
        );
      });
    });

    it('shows the result count summary but no page-number/Previous/Next controls when there is only one page', async () => {
      mockedList.mockResolvedValue({
        items: [],
        total: 3,
        page: 1,
        limit: 20,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      expect(screen.getByText(/showing 1-3 of 3 results/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
    });

    it('hides the pagination summary entirely when there are zero results', async () => {
      mockedList.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        pages: 0,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      expect(screen.queryByText(/showing/i)).not.toBeInTheDocument();
    });

    it('marks the current page button with aria-current', async () => {
      mockedList.mockResolvedValue({
        items: [],
        total: 100,
        page: 1,
        limit: 20,
        pages: 5,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const page1Button = screen.getByRole('button', { name: '1' });
      expect(page1Button).toHaveAttribute('aria-current', 'page');
    });
  });

  describe('filter bar (Client / Finance / Field Executive / date range)', () => {
    // The From Date/To Date inputs were replaced by a single "Lead Created
    // Date" range picker (one trigger button that opens a calendar) — open
    // it, click a day within the current month for the start, then a later
    // day for the end. Days 5/20 are always in-month regardless of today's
    // date, so the grid's leading/trailing days from adjacent months (which
    // share the same visible day-of-month numbers) are never a collision.
    const selectDateRange = async (
      user: ReturnType<typeof userEvent.setup>,
      startDay: string,
      endDay: string
    ) => {
      const trigger = screen.getByLabelText(/lead created date/i);
      await user.click(trigger);
      const popover = await screen.findByRole('button', { name: /previous month/i });
      const dialogRoot = popover.closest('div')!.parentElement!;
      const exact = (day: string) => new RegExp(`^${day}$`);
      // Adjacent months' leading/trailing days share the same visible
      // day-of-month numbers but are disabled (invisible) — exclude them so
      // the query resolves to the single in-month button.
      const getEnabledDay = (day: string) =>
        within(dialogRoot)
          .getAllByRole('button', { name: exact(day) })
          .find((btn) => !btn.hasAttribute('disabled'))!;
      await user.click(getEnabledDay(startDay));
      await user.click(getEnabledDay(endDay));
    };

    it('renders Client, Finance Company, Field Executive, and a Lead Created Date range control for all roles', async () => {
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalled();
      });

      expect(screen.getByLabelText(/^client$/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/finance company/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/field executive/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/lead created date/i)).toBeInTheDocument();
    });

    it('re-fetches with clientId when the Client filter changes', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const clientFilter = screen.getByLabelText(/^client$/i);
      await user.selectOptions(clientFilter, 'client-1');

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ clientId: 'client-1' })
        );
      });
    });

    it('re-fetches with financeId when the Finance Company filter changes', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const financeFilter = screen.getByLabelText(/finance company/i);
      await user.selectOptions(financeFilter, 'financer-1');

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ financeId: 'financer-1' })
        );
      });
    });

    it('re-fetches with executiveEmployeeId when the Field Executive filter changes', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      const executiveFilter = screen.getByLabelText(/field executive/i);
      await user.selectOptions(executiveFilter, 'emp-1');

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ executiveEmployeeId: 'emp-1' })
        );
      });
    });

    it('re-fetches with dateFrom/dateTo when the date range changes', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      await selectDateRange(user, '5', '20');

      await waitFor(() => {
        const lastCall = mockedList.mock.calls[mockedList.mock.calls.length - 1][0];
        expect(lastCall.dateFrom).toMatch(/^\d{4}-\d{2}-05$/);
        expect(lastCall.dateTo).toMatch(/^\d{4}-\d{2}-20$/);
      });
    });

    it('combines all filters (client + finance + executive + date range) into a single request', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      await user.selectOptions(screen.getByLabelText(/^client$/i), 'client-1');
      await user.selectOptions(screen.getByLabelText(/finance company/i), 'financer-1');
      await user.selectOptions(screen.getByLabelText(/field executive/i), 'emp-1');
      await selectDateRange(user, '5', '20');

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({
            clientId: 'client-1',
            financeId: 'financer-1',
            executiveEmployeeId: 'emp-1',
            dateFrom: expect.stringMatching(/^\d{4}-\d{2}-05$/),
            dateTo: expect.stringMatching(/^\d{4}-\d{2}-20$/),
          })
        );
      });
    });

    it('shows a Clear Filters button once a filter is active, and clears all filters on click', async () => {
      const user = userEvent.setup();
      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(1);
      });

      expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();

      await user.selectOptions(screen.getByLabelText(/^client$/i), 'client-1');

      const clearButton = await screen.findByRole('button', { name: /clear filters/i });
      await user.click(clearButton);

      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({
            clientId: undefined,
            financeId: undefined,
            executiveEmployeeId: undefined,
            dateFrom: undefined,
            dateTo: undefined,
          })
        );
      });
      expect(screen.queryByRole('button', { name: /clear filters/i })).not.toBeInTheDocument();
    });
  });

  describe('permission-gated UI (write access, export, name resolution)', () => {
    it('hides Add Work and the Actions column when the user lacks payments:create', async () => {
      (useAuthStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
        (
          selector: (state: {
            hasPermission: (p: string) => boolean;
            hasAnyPermission: (p: string[]) => boolean;
            hasAnyRole: (r: string[]) => boolean;
          }) => unknown
        ) =>
          selector({
            hasPermission: (p: string) => p !== 'payments:create',
            hasAnyPermission: () => true,
            hasAnyRole: () => false,
          })
      );

      const payment = makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      expect(screen.queryByRole('button', { name: /add work/i })).not.toBeInTheDocument();
      expect(screen.queryByTitle('Edit')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Delete')).not.toBeInTheDocument();
      expect(screen.queryByText('Actions')).not.toBeInTheDocument();
    });

    it('hides Export to Excel specifically for the EMPLOYEE role, even though EMPLOYEE has full payments:create/read/update/delete', async () => {
      (useAuthStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
        (
          selector: (state: {
            hasPermission: (p: string) => boolean;
            hasAnyPermission: (p: string[]) => boolean;
            hasAnyRole: (r: string[]) => boolean;
          }) => unknown
        ) =>
          selector({
            hasPermission: () => true,
            hasAnyPermission: () => true,
            hasAnyRole: (roles: string[]) => roles.includes('EMPLOYEE'),
          })
      );

      const payment = makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      expect(screen.queryByRole('button', { name: /export to excel/i })).not.toBeInTheDocument();
      // Full write access is unaffected by the export restriction.
      expect(screen.getByRole('button', { name: /add work/i })).toBeInTheDocument();
    });

    it('shows Export to Excel for non-EMPLOYEE roles (SUPER_ADMIN/HR_ADMIN/MANAGER)', async () => {
      const payment = makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      expect(screen.getByRole('button', { name: /export to excel/i })).toBeInTheDocument();
    });

    it('resolves the Executive name via employeeService.fieldExecutives() (not .list()) when the user lacks hr:read:all/hr:read:subordinates', async () => {
      (useAuthStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
        (
          selector: (state: {
            hasPermission: (p: string) => boolean;
            hasAnyPermission: (p: string[]) => boolean;
            hasAnyRole: (r: string[]) => boolean;
          }) => unknown
        ) =>
          selector({
            hasPermission: () => true,
            hasAnyPermission: () => false,
            hasAnyRole: () => false,
          })
      );

      const payment = makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' });
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(mockedFieldExecutives).toHaveBeenCalledTimes(1);
      });
      expect(mockedEmployeeList).not.toHaveBeenCalled();

      await waitFor(() => {
        const row = screen.getByText('CASE-1001').closest('tr') as HTMLElement;
        expect(within(row).getByText('Jane Doe')).toBeInTheDocument();
      });
    });
  });

  describe('delete', () => {
    it('deletes a payment after confirming, then refreshes the list', async () => {
      const user = userEvent.setup();
      const payment = makePayment();
      mockedList.mockResolvedValue({
        items: [payment],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });
      const mockedDelete = paymentService.delete as unknown as ReturnType<typeof vi.fn>;
      mockedDelete.mockResolvedValue(undefined);

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      const deleteButton = screen.getByTitle('Delete');
      await user.click(deleteButton);

      // Confirm dialog renders a "Delete Payment" heading and a "Delete"
      // confirm button. The row's icon-only delete button also exposes an
      // accessible name of "Delete" via its `title` attribute, so scope the
      // query to buttons inside the dialog (identified via the Cancel button,
      // which is unambiguous) rather than matching by name alone.
      await screen.findByText('Delete Payment');
      const cancelButton = screen.getByRole('button', { name: 'Cancel' });
      const dialogButtons = within(cancelButton.parentElement as HTMLElement).getAllByRole('button');
      const confirmButton = dialogButtons.find((btn) => btn.textContent === 'Delete');
      expect(confirmButton).toBeDefined();
      await user.click(confirmButton as HTMLElement);

      await waitFor(() => {
        expect(mockedDelete).toHaveBeenCalledWith('pay-1');
      });
      await waitFor(() => {
        expect(mockedList).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('conditional form fields', () => {
    const openAddModal = async (user: ReturnType<typeof userEvent.setup>) => {
      render(<PaymentsPageClient />);
      await waitFor(() => {
        expect(mockedList).toHaveBeenCalled();
      });
      const addButton = screen.getByRole('button', { name: /add work/i });
      await user.click(addButton);
      await waitFor(() => {
        expect(mockedClientList).toHaveBeenCalled();
        expect(mockedEmployeeList).toHaveBeenCalled();
      });
      // Wait for the dropdown options to actually be populated in the DOM
      // before proceeding, so subsequent state updates don't leak past act().
      // Scoped to the modal dialog since the page's filter bar also renders
      // Client/Field Executive dropdowns with the same option text.
      const dialog = screen.getByRole('dialog');
      await waitFor(() => {
        expect(within(dialog).getAllByRole('option', { name: 'Acme Insurance' }).length).toBeGreaterThan(0);
        expect(within(dialog).getByRole('option', { name: 'Jane Doe' })).toBeInTheDocument();
      });
    };

    const setBillingStatus = async (
      user: ReturnType<typeof userEvent.setup>,
      value: 'COMPANY_BILLING' | 'CUSTOMER_BILLING'
    ) => {
      const billingStatusSelect = screen.getByLabelText(/billing status/i);
      await user.selectOptions(billingStatusSelect, value);
    };

    it('renders a required Case Type dropdown with full-name options directly under Case Reference', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      const dialog = screen.getByRole('dialog');
      const caseTypeField = within(dialog).getByLabelText(/case type/i);
      expect(caseTypeField).toBeInTheDocument();

      const optionLabels = within(caseTypeField).getAllByRole('option').map((o) => o.textContent);
      expect(optionLabels).toEqual(
        expect.arrayContaining([
          'Valuation - Retail',
          'Valuation - Yard',
          'Preinspection',
          'Claim Inspection',
          'Document Collection',
        ])
      );

      // Case Type sits directly after Case Reference in the DOM order,
      // followed by Vehicle Type alongside it.
      const caseReferenceField = within(dialog).getByLabelText(/case reference/i);
      const allLabels = within(dialog)
        .getAllByText(/^(Case (Reference|Type)|Vehicle Type)\*?$/)
        .map((el) => el.textContent);
      expect(allLabels).toEqual(['Case Reference*', 'Case Type*', 'Vehicle Type*']);
      expect(caseReferenceField).toBeInTheDocument();
    });

    it('renders a required Vehicle Type dropdown with 2 Wheeler/4 Wheeler/Commercial options', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      const dialog = screen.getByRole('dialog');
      const vehicleTypeField = within(dialog).getByLabelText(/vehicle type/i);
      expect(vehicleTypeField).toBeInTheDocument();

      const optionLabels = within(vehicleTypeField).getAllByRole('option').map((o) => o.textContent);
      expect(optionLabels).toEqual(
        expect.arrayContaining(['2 Wheeler', '4 Wheeler', 'Commercial'])
      );
    });

    it('keeps Create disabled until a Case Type and Vehicle Type are selected', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      const dialog = screen.getByRole('dialog');
      await user.type(within(dialog).getByLabelText(/case reference/i), 'CASE-3001');
      await user.selectOptions(within(dialog).getByLabelText(/^client/i), 'client-1');
      await user.type(within(dialog).getByLabelText(/vehicle registration number/i), 'KA01AB3001');
      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-1');
      await user.selectOptions(within(dialog).getByLabelText(/billing status/i), 'COMPANY_BILLING');

      expect(within(dialog).getByRole('button', { name: 'Create' })).toBeDisabled();

      await user.selectOptions(within(dialog).getByLabelText(/case type/i), 'YARD');

      expect(within(dialog).getByRole('button', { name: 'Create' })).toBeDisabled();

      await user.selectOptions(within(dialog).getByLabelText(/vehicle type/i), 'FOUR_WHEELER');

      expect(within(dialog).getByRole('button', { name: 'Create' })).not.toBeDisabled();
    });

    it('hides Payment Mode/UTR/Transaction Date but shows an optional Amount field when Billing Status = Company Billing', async () => {
      const user = userEvent.setup();
      await openAddModal(user);
      const dialog = screen.getByRole('dialog');

      await setBillingStatus(user, 'COMPANY_BILLING');

      // Scoped to the dialog — the page's filter bar and table also render
      // "Payment Mode" text (a filter label and a column header).
      expect(within(dialog).queryByText(/payment mode/i)).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText(/utr number/i)).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText(/transaction date/i)).not.toBeInTheDocument();

      const amountField = within(dialog).getByLabelText(/^amount/i);
      expect(amountField).toBeInTheDocument();
      expect(amountField).not.toBeRequired();
    });

    it('reveals the Payment Mode radio when Billing Status = Customer Billing', async () => {
      const user = userEvent.setup();
      await openAddModal(user);
      const dialog = screen.getByRole('dialog');

      await setBillingStatus(user, 'CUSTOMER_BILLING');

      expect(within(dialog).getByText(/payment mode/i)).toBeInTheDocument();
      expect(within(dialog).getByRole('radio', { name: /cash/i })).toBeInTheDocument();
      expect(within(dialog).getByRole('radio', { name: /transfer/i })).toBeInTheDocument();
      // Neither mode selected yet -> no amount/UTR/date fields shown
      expect(within(dialog).queryByLabelText(/utr number/i)).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText(/transaction date/i)).not.toBeInTheDocument();
    });

    it('reveals only Amount (not UTR/Transaction Date) when Payment Mode = Cash', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      await setBillingStatus(user, 'CUSTOMER_BILLING');
      await user.click(screen.getByRole('radio', { name: /cash/i }));

      expect(screen.getByLabelText(/^amount/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/utr number/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/transaction date/i)).not.toBeInTheDocument();
    });

    it('reveals UTR Number, Transaction Date&Time, AND Amount when Payment Mode = Transfer', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      await setBillingStatus(user, 'CUSTOMER_BILLING');
      await user.click(screen.getByRole('radio', { name: /transfer/i }));

      expect(screen.getByLabelText(/utr number/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/transaction date/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^amount/i)).toBeInTheDocument();
    });

    it('calls clientService.list only with type=CLIENT for the Client dropdown and type=FINANCER for the Finance dropdown', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      await waitFor(() => {
        expect(mockedClientList).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'CLIENT' })
        );
        expect(mockedClientList).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'FINANCER' })
        );
      });

      const calledWithClient = mockedClientList.mock.calls.some(
        (call: unknown[]) => (call[0] as { type?: string })?.type === 'CLIENT'
      );
      const calledWithFinancer = mockedClientList.mock.calls.some(
        (call: unknown[]) => (call[0] as { type?: string })?.type === 'FINANCER'
      );
      expect(calledWithClient).toBe(true);
      expect(calledWithFinancer).toBe(true);

      // No call should be made without a type filter (e.g. fetching all clients unfiltered)
      const calledWithoutType = mockedClientList.mock.calls.some(
        (call: unknown[]) => !(call[0] as { type?: string })?.type
      );
      expect(calledWithoutType).toBe(false);
    });

    it('only lists Field Executive employees in the Executive dropdown, excluding other positions', async () => {
      mockedEmployeeList.mockResolvedValue({
        items: [
          {
            id: 'emp-1',
            tenantId: 't-1',
            employeeCode: 'E001',
            firstName: 'Jane',
            lastName: 'Doe',
            fullName: 'Jane Doe',
            email: 'jane@example.com',
            positionId: 'pos-1',
            positionTitle: 'Field Executive',
            dateOfJoining: '2026-01-01',
            status: 'ACTIVE',
            employmentType: 'FULL_TIME',
            createdAt: '',
            updatedAt: '',
          },
          {
            id: 'emp-2',
            tenantId: 't-1',
            employeeCode: 'E002',
            firstName: 'Sam',
            lastName: 'Smith',
            fullName: 'Sam Smith',
            email: 'sam@example.com',
            positionId: 'pos-2',
            positionTitle: 'HR Executive',
            dateOfJoining: '2026-01-01',
            status: 'ACTIVE',
            employmentType: 'FULL_TIME',
            createdAt: '',
            updatedAt: '',
          },
        ],
        pagination: { page: 1, pageSize: 200, totalItems: 2, totalPages: 1, hasNext: false, hasPrev: false },
      });

      const user = userEvent.setup();
      await openAddModal(user);

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('option', { name: 'Jane Doe' })).toBeInTheDocument();
      expect(within(dialog).queryByRole('option', { name: 'Sam Smith' })).not.toBeInTheDocument();
    });

    it('uppercases the UTR Number as the user types it, matching Vehicle Registration Number', async () => {
      const user = userEvent.setup();
      await openAddModal(user);

      await setBillingStatus(user, 'CUSTOMER_BILLING');
      await user.click(screen.getByRole('radio', { name: /transfer/i }));

      const utrField = screen.getByLabelText(/utr number/i);
      await user.type(utrField, 'utr123abc');

      expect(utrField).toHaveValue('UTR123ABC');
    });
  });

  describe('duplicate validation (Vehicle Registration Number / UTR Number)', () => {
    const mockedCreate = paymentService.create as unknown as ReturnType<typeof vi.fn>;

    const openAddModal = async (user: ReturnType<typeof userEvent.setup>) => {
      render(<PaymentsPageClient />);
      await waitFor(() => {
        expect(mockedList).toHaveBeenCalled();
      });
      const addButton = screen.getByRole('button', { name: /add work/i });
      await user.click(addButton);
      const dialog = screen.getByRole('dialog');
      await waitFor(() => {
        expect(within(dialog).getByRole('option', { name: 'Acme Insurance' })).toBeInTheDocument();
        expect(within(dialog).getByRole('option', { name: 'Jane Doe' })).toBeInTheDocument();
      });
      return dialog;
    };

    const fillMinimalRequiredFields = async (
      user: ReturnType<typeof userEvent.setup>,
      dialog: HTMLElement
    ) => {
      await user.type(within(dialog).getByLabelText(/case reference/i), 'CASE-2001');
      await user.selectOptions(within(dialog).getByLabelText(/case type/i), 'RETAIL');
      await user.selectOptions(within(dialog).getByLabelText(/vehicle type/i), 'FOUR_WHEELER');
      await user.selectOptions(within(dialog).getByLabelText(/^client/i), 'client-1');
      await user.type(within(dialog).getByLabelText(/vehicle registration number/i), 'KA01AB9999');
      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-1');
      await user.selectOptions(within(dialog).getByLabelText(/billing status/i), 'COMPANY_BILLING');
    };

    it('shows a non-blocking warning (not an error) when the Vehicle Registration Number matches an existing payment, and still allows Create', async () => {
      // Vehicle Registration Number is no longer unique server-side —
      // duplicates only ever surface as an advisory warning next to the
      // field, driven by paymentService.list(), never as a save-blocking
      // RESOURCE_ALREADY_EXISTS error.
      mockedList.mockImplementation((params?: { search?: string }) => {
        if (params?.search === 'KA01AB9999') {
          return Promise.resolve({
            items: [
              makePayment({ id: 'existing-pay', vehicleRegistrationNumber: 'KA01AB9999' }),
            ],
            total: 1,
            page: 1,
            limit: 5,
            pages: 1,
          });
        }
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 200, pages: 0 });
      });
      mockedCreate.mockResolvedValue(makePayment({ vehicleRegistrationNumber: 'KA01AB9999' }));

      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await fillMinimalRequiredFields(user, dialog);

      await screen.findByText(/already has an existing work record/i, {}, { timeout: 2000 });

      const createButton = within(dialog).getByRole('button', { name: 'Create' });
      expect(createButton).not.toBeDisabled();
      await user.click(createButton);

      await waitFor(() => {
        expect(mockedCreate).toHaveBeenCalledWith(
          expect.objectContaining({ vehicleRegistrationNumber: 'KA01AB9999' })
        );
      });
    });

    it('shows a clear message when the UTR Number is already used by another payment', async () => {
      mockedCreate.mockRejectedValue({
        code: 'RESOURCE_ALREADY_EXISTS',
        message: "Payment with identifier 'utrNumber=UTR000111' already exists",
        status: 409,
      });

      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await fillMinimalRequiredFields(user, dialog);
      await user.selectOptions(within(dialog).getByLabelText(/billing status/i), 'CUSTOMER_BILLING');
      await user.click(within(dialog).getByRole('radio', { name: /transfer/i }));
      await user.type(within(dialog).getByLabelText(/utr number/i), 'UTR000111');
      await user.type(within(dialog).getByLabelText(/transaction date/i), '2026-07-01T10:00');
      await user.type(within(dialog).getByLabelText(/^amount/i), '500');

      await user.click(within(dialog).getByRole('button', { name: 'Create' }));

      await screen.findByText(/utr number is already used by another payment/i);
    });
  });

  describe('export', () => {
    it('exports the currently-loaded payments to an Excel workbook with expected columns', async () => {
      const user = userEvent.setup();
      const payments = [
        makePayment({
          id: 'pay-1',
          caseReference: 'CASE-1001',
          clientId: 'client-1',
          financeId: 'client-1',
          vehicleRegistrationNumber: 'KA01AB1234',
          executiveEmployeeId: 'emp-1',
          caseStatus: 'ASSIGNED',
          billingStatus: 'COMPANY_BILLING',
          amount: 5000,
          createdAt: '2026-07-01T00:00:00Z',
        }),
        makePayment({
          id: 'pay-2',
          caseReference: 'CASE-1002',
          clientId: 'client-def-456',
          vehicleRegistrationNumber: 'KA02CD5678',
          executiveEmployeeId: 'emp-uvw-321',
          caseStatus: 'PAYMENT_RECEIVED',
          billingStatus: 'CUSTOMER_BILLING',
          paymentMode: 'TRANSFER',
          utrNumber: 'UTR123456',
          transactionDatetime: '2026-07-10T10:00:00Z',
          amount: 12000,
          createdAt: '2026-07-05T00:00:00Z',
        }),
      ];
      mockedList.mockResolvedValue({
        items: payments,
        total: 2,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      const exportButton = screen.getByRole('button', { name: /export to excel/i });
      await user.click(exportButton);

      await waitFor(() => {
        expect(mockedJsonToSheet).toHaveBeenCalledTimes(1);
      });

      const rows = mockedJsonToSheet.mock.calls[0][0] as Record<string, unknown>[];
      expect(rows).toHaveLength(2);

      const expectedHeaders = [
        'S.No',
        'Case Reference',
        'Case Type',
        'Vehicle Type',
        'Client',
        'Finance',
        'Vehicle Reg No',
        'Executive',
        'Case Status',
        'Billing Status',
        'Payment Mode',
        'UTR Number',
        'Transaction Date',
        'Amount',
        'Lead Created Date',
        'FE Fees',
        'FE Conv Rate',
        'Conv KMs',
        'FE Conv',
        'Total FE Fees',
      ];
      expect(Object.keys(rows[0])).toEqual(expectedHeaders);

      expect(rows[0]).toMatchObject({
        'S.No': 1,
        'Case Reference': 'CASE-1001',
        'Case Type': 'RETAIL',
        Client: 'Acme Insurance',
        Finance: 'Acme Insurance',
        'Vehicle Reg No': 'KA01AB1234',
        Executive: 'Jane Doe',
        'Case Status': 'ASSIGNED',
        'Billing Status': 'COMPANY_BILLING',
        Amount: 5000,
        'Lead Created Date': '2026-07-01T00:00:00Z',
      });
      expect(rows[1]).toMatchObject({
        'S.No': 2,
        'Case Reference': 'CASE-1002',
        Finance: '',
        'Billing Status': 'CUSTOMER_BILLING',
        'Payment Mode': 'TRANSFER',
        'UTR Number': 'UTR123456',
        Amount: 12000,
        'Lead Created Date': '2026-07-05T00:00:00Z',
      });

      expect(mockedBookNew).toHaveBeenCalledTimes(1);
      expect(mockedBookAppendSheet).toHaveBeenCalledTimes(1);
      expect(mockedWriteFile).toHaveBeenCalledTimes(1);
      // Filename includes a date/time stamp, e.g. payments_2026-07-25_1430.xlsx
      expect(mockedWriteFile).toHaveBeenCalledWith(
        mockedBookNew.mock.results[0]?.value,
        expect.stringMatching(/^payments_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx$/)
      );
    });

    it('fetches ALL filtered/sorted results for export, not just the current page', async () => {
      const user = userEvent.setup();
      mockedList.mockResolvedValue({
        items: [makePayment({ clientId: 'client-1', executiveEmployeeId: 'emp-1' })],
        total: 1,
        page: 1,
        limit: 200,
        pages: 1,
      });

      render(<PaymentsPageClient />);

      await waitFor(() => {
        expect(screen.getByText('CASE-1001')).toBeInTheDocument();
      });

      // Apply a filter and a sort before exporting, so the export call can
      // be asserted to carry the same active filters/sort as the table.
      await user.selectOptions(screen.getByLabelText(/^client$/i), 'client-1');
      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ clientId: 'client-1' })
        );
      });
      await user.click(screen.getByRole('button', { name: /amount/i }));
      await waitFor(() => {
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ sortBy: 'amount', sortOrder: 'asc' })
        );
      });

      const callCountBeforeExport = mockedList.mock.calls.length;

      const exportButton = screen.getByRole('button', { name: /export to excel/i });
      await user.click(exportButton);

      await waitFor(() => {
        expect(mockedList.mock.calls.length).toBeGreaterThan(callCountBeforeExport);
      });

      // The export-triggered call requests a large page size (covering
      // every matching row, not the ~20-row table page) with the same
      // filters/sort the table is currently showing.
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          limit: expect.any(Number),
          clientId: 'client-1',
          sortBy: 'amount',
          sortOrder: 'asc',
        })
      );
      const exportCallArgs = mockedList.mock.calls[mockedList.mock.calls.length - 1][0] as {
        limit: number;
      };
      // The page's own list fetch uses a small page size (20); export
      // must request substantially more to cover all matching rows.
      expect(exportCallArgs.limit).toBeGreaterThan(100);
    });

    const exportPayments = async (payments: Payment[]) => {
      const user = userEvent.setup();
      mockedList.mockResolvedValue({
        items: payments,
        total: payments.length,
        page: 1,
        limit: 200,
        pages: 1,
      });
      render(<PaymentsPageClient />);
      await waitFor(() => {
        expect(screen.getByText(payments[0].caseReference)).toBeInTheDocument();
      });
      await user.click(screen.getByRole('button', { name: /export to excel/i }));
    };

    it('exports the FE values as numbers, with zero kept and a missing value left blank', async () => {
      await exportPayments([
        makePayment({
          id: 'pay-1',
          caseReference: 'CASE-1001',
          feFee: '300.00',
          feConvRate: '5.00',
          convKms: '20.00',
          feConv: '100.00',
          totalFeFees: '400.00',
        }),
        makePayment({
          id: 'pay-2',
          caseReference: 'CASE-1002',
          feFee: '0.00',
          feConvRate: '0.00',
          convKms: null,
          feConv: null,
          totalFeFees: '0.00',
        }),
        // A record saved before the FE columns existed has no FE values at all.
        makePayment({ id: 'pay-3', caseReference: 'CASE-1003' }),
      ]);

      await waitFor(() => expect(mockedJsonToSheet).toHaveBeenCalledTimes(1));
      const rows = mockedJsonToSheet.mock.calls[0][0] as Record<string, unknown>[];
      expect(rows[0]).toMatchObject({
        'FE Fees': 300,
        'FE Conv Rate': 5,
        'Conv KMs': 20,
        'FE Conv': 100,
        'Total FE Fees': 400,
      });
      expect(rows[1]).toMatchObject({
        'FE Fees': 0,
        'FE Conv Rate': 0,
        'Conv KMs': '',
        'FE Conv': '',
        'Total FE Fees': 0,
      });
      expect(rows[2]).toMatchObject({
        'FE Fees': '',
        'FE Conv Rate': '',
        'Conv KMs': '',
        'FE Conv': '',
        'Total FE Fees': '',
      });
    });

    it('stops the export and says which value is wrong when an FE value is not a number', async () => {
      await exportPayments([makePayment({ caseReference: 'CASE-1001', feFee: 'abc' })]);

      expect(await screen.findByText(/cannot export fe fees/i)).toBeInTheDocument();
      expect(mockedWriteFile).not.toHaveBeenCalled();
    });
  });

  describe('Field Executive fees', () => {
    const mockedCreate = paymentService.create as unknown as ReturnType<typeof vi.fn>;
    const mockedUpdate = paymentService.update as unknown as ReturnType<typeof vi.fn>;

    const makeExecutive = (
      id: string,
      fullName: string,
      ratePerCase: string | null,
      convRate: string | null
    ): Employee => ({
      id,
      tenantId: 't-1',
      employeeCode: id.toUpperCase(),
      firstName: fullName.split(' ')[0],
      lastName: fullName.split(' ')[1],
      fullName,
      email: `${id}@example.com`,
      positionId: 'pos-1',
      positionTitle: 'Field Executive',
      dateOfJoining: '2026-01-01',
      status: 'ACTIVE',
      employmentType: 'FULL_TIME',
      ratePerCase,
      convRate,
      createdAt: '',
      updatedAt: '',
    });

    // The employee record getMe() returns for the person using the page.
    const loggedInAs = (positionTitle: string): Employee => ({
      ...makeExecutive('me-1', 'Mia Manager', null, null),
      positionTitle,
    });

    beforeEach(() => {
      // Back-office by default: Conv KMs is editable unless a test says otherwise.
      mockedGetMe.mockResolvedValue(loggedInAs('Operations Manager'));
      const executives = [
        makeExecutive('emp-1', 'Jane Doe', '300.00', '5.00'),
        makeExecutive('emp-2', 'Sam Fee', '400.00', '8.00'),
        makeExecutive('emp-3', 'Ravi Norates', null, null),
        makeExecutive('emp-4', 'Zed Zero', '0.00', '0.00'),
      ];
      mockedEmployeeList.mockResolvedValue({
        items: executives,
        pagination: { page: 1, pageSize: 200, totalItems: 4, totalPages: 1, hasNext: false, hasPrev: false },
      });
      mockedCreate.mockResolvedValue(makePayment());
      mockedUpdate.mockResolvedValue(makePayment());
    });

    // Conv KMs is read-only until the page has checked who is logged in, so by
    // default these helpers wait for it to become editable; pass 'any' for a
    // test where it stays read-only.
    type ConvKmsWait = 'editable' | 'any';

    const waitForDropdowns = async (dialog: HTMLElement, convKms: ConvKmsWait = 'editable') => {
      await waitFor(() => {
        expect(within(dialog).getByRole('option', { name: 'Acme Insurance' })).toBeInTheDocument();
        expect(within(dialog).getByRole('option', { name: 'Ravi Norates' })).toBeInTheDocument();
        if (convKms === 'editable') {
          expect(within(dialog).getByLabelText('Conv KMs')).toBeEnabled();
        }
      });
    };

    const openAddModal = async (
      user: ReturnType<typeof userEvent.setup>,
      convKms: ConvKmsWait = 'editable'
    ) => {
      render(<PaymentsPageClient />);
      await waitFor(() => {
        expect(mockedList).toHaveBeenCalled();
      });
      await user.click(screen.getByRole('button', { name: /add work/i }));
      const dialog = screen.getByRole('dialog');
      await waitForDropdowns(dialog, convKms);
      return dialog;
    };

    const openEditModal = async (
      user: ReturnType<typeof userEvent.setup>,
      payment: Payment,
      convKms: ConvKmsWait = 'editable'
    ) => {
      mockedList.mockResolvedValue({ items: [payment], total: 1, page: 1, limit: 20, pages: 1 });
      render(<PaymentsPageClient />);
      await user.click(await screen.findByTitle('Edit'));
      const dialog = screen.getByRole('dialog');
      await waitForDropdowns(dialog, convKms);
      return dialog;
    };

    const fillRequiredFields = async (
      user: ReturnType<typeof userEvent.setup>,
      dialog: HTMLElement,
      executiveId: string
    ) => {
      await user.type(within(dialog).getByLabelText(/case reference/i), 'CASE-2001');
      await user.selectOptions(within(dialog).getByLabelText(/case type/i), 'RETAIL');
      await user.selectOptions(within(dialog).getByLabelText(/vehicle type/i), 'FOUR_WHEELER');
      await user.selectOptions(within(dialog).getByLabelText(/^client/i), 'client-1');
      await user.type(within(dialog).getByLabelText(/vehicle registration number/i), 'KA01AB9999');
      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), executiveId);
      await user.selectOptions(within(dialog).getByLabelText(/billing status/i), 'COMPANY_BILLING');
    };

    const shown = (dialog: HTMLElement, label: string) =>
      within(dialog).getByLabelText(label) as HTMLInputElement;

    const storedPayment = (overrides: Partial<Payment> = {}) =>
      makePayment({
        id: 'pay-1',
        executiveEmployeeId: 'emp-1',
        clientId: 'client-1',
        feFee: '250.00',
        feConvRate: '4.00',
        convKms: '20.00',
        feConv: '80.00',
        totalFeFees: '330.00',
        ...overrides,
      });

    it('fills FE Fees and FE Conv Rate from the chosen executive and keeps them disabled', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);

      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-1');

      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('300.00');
      expect(shown(dialog, 'FE Fees')).toBeDisabled();
      expect(shown(dialog, 'FE Conv Rate')).toHaveDisplayValue('5.00');
      expect(shown(dialog, 'FE Conv Rate')).toBeDisabled();
      expect(shown(dialog, 'FE Conv')).toBeDisabled();
      expect(shown(dialog, 'Total FE Fees')).toBeDisabled();
      expect(shown(dialog, 'Conv KMs')).toBeEnabled();
    });

    it('calculates FE Conv and Total FE Fees from the Conv KMs', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-1');

      await user.type(shown(dialog, 'Conv KMs'), '20');

      expect(shown(dialog, 'FE Conv')).toHaveDisplayValue('100.00');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('400.00');
    });

    it('shows the fee alone as the total while Conv KMs is blank', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);

      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-1');

      expect(shown(dialog, 'FE Conv')).toHaveDisplayValue('0.00');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('300.00');
    });

    it('says rates are not set for an executive without them, and still allows Create', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await fillRequiredFields(user, dialog, 'emp-3');

      expect(within(dialog).getByText('Rates not set for this executive')).toBeInTheDocument();
      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('');
      expect(within(dialog).getByRole('button', { name: 'Create' })).toBeEnabled();
    });

    it('treats a rate of 0 as a value, not as missing', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);

      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-4');

      expect(within(dialog).queryByText('Rates not set for this executive')).not.toBeInTheDocument();
      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('0.00');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('0.00');
    });

    it('shows the stored fees when editing with the same executive, not the current employee rates', async () => {
      const user = userEvent.setup();
      const dialog = await openEditModal(user, storedPayment());

      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('250.00');
      expect(shown(dialog, 'FE Conv Rate')).toHaveDisplayValue('4.00');
      expect(shown(dialog, 'Conv KMs')).toHaveDisplayValue('20.00');
      expect(shown(dialog, 'FE Conv')).toHaveDisplayValue('80.00');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('330.00');
    });

    it("loads the new executive's rates and recalculates when the executive is changed", async () => {
      const user = userEvent.setup();
      const dialog = await openEditModal(user, storedPayment());

      await user.selectOptions(within(dialog).getByLabelText(/^executive/i), 'emp-2');

      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('400.00');
      expect(shown(dialog, 'FE Conv Rate')).toHaveDisplayValue('8.00');
      expect(shown(dialog, 'FE Conv')).toHaveDisplayValue('160.00');
      expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('560.00');
    });

    it("shows the employee's current rate where the stored value is blank", async () => {
      const user = userEvent.setup();
      const dialog = await openEditModal(
        user,
        storedPayment({ feFee: null, feConvRate: null, convKms: null, feConv: null, totalFeFees: null })
      );

      expect(shown(dialog, 'FE Fees')).toHaveDisplayValue('300.00');
      expect(shown(dialog, 'FE Conv Rate')).toHaveDisplayValue('5.00');
      expect(shown(dialog, 'Conv KMs')).toHaveDisplayValue('');
    });

    it('ignores letters and a third decimal in Conv KMs', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);

      await user.type(shown(dialog, 'Conv KMs'), 'ab1c2.345x6');

      expect(shown(dialog, 'Conv KMs')).toHaveDisplayValue('12.34');
    });

    it('creates with convKms null when blank, and never sends feFee or feConvRate', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await fillRequiredFields(user, dialog, 'emp-1');

      await user.click(within(dialog).getByRole('button', { name: 'Create' }));

      await waitFor(() => expect(mockedCreate).toHaveBeenCalledTimes(1));
      const body = mockedCreate.mock.calls[0][0] as Record<string, unknown>;
      expect(body.convKms).toBeNull();
      expect(body).not.toHaveProperty('feFee');
      expect(body).not.toHaveProperty('feConvRate');
    });

    it('creates with the typed Conv KMs', async () => {
      const user = userEvent.setup();
      const dialog = await openAddModal(user);
      await fillRequiredFields(user, dialog, 'emp-1');
      await user.type(shown(dialog, 'Conv KMs'), '20');

      await user.click(within(dialog).getByRole('button', { name: 'Create' }));

      await waitFor(() => {
        expect(mockedCreate).toHaveBeenCalledWith(expect.objectContaining({ convKms: '20' }));
      });
    });

    it('updates with the Conv KMs and never sends feFee or feConvRate', async () => {
      const user = userEvent.setup();
      const dialog = await openEditModal(user, storedPayment());
      await user.clear(shown(dialog, 'Conv KMs'));
      await user.type(shown(dialog, 'Conv KMs'), '30');

      await user.click(within(dialog).getByRole('button', { name: 'Update' }));

      await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(1));
      const [id, body] = mockedUpdate.mock.calls[0] as [string, Record<string, unknown>];
      expect(id).toBe('pay-1');
      expect(body.convKms).toBe('30');
      expect(body).not.toHaveProperty('feFee');
      expect(body).not.toHaveProperty('feConvRate');
    });

    describe('Conv KMs for a Field Executive login', () => {
      const readOnlyHint = /only back-office users can change conv kms/i;

      it('shows Conv KMs read-only to a Field Executive', async () => {
        mockedGetMe.mockResolvedValue(loggedInAs('Field Executive'));
        const user = userEvent.setup();
        const dialog = await openAddModal(user, 'any');

        expect(await within(dialog).findByText(readOnlyHint)).toBeInTheDocument();
        expect(shown(dialog, 'Conv KMs')).toBeDisabled();
      });

      it('still shows the stored Conv KMs and amounts to a Field Executive', async () => {
        mockedGetMe.mockResolvedValue(loggedInAs('Field Executive'));
        const user = userEvent.setup();
        const dialog = await openEditModal(user, storedPayment(), 'any');

        expect(await within(dialog).findByText(readOnlyHint)).toBeInTheDocument();
        expect(shown(dialog, 'Conv KMs')).toHaveDisplayValue('20.00');
        expect(shown(dialog, 'FE Conv')).toHaveDisplayValue('80.00');
        expect(shown(dialog, 'Total FE Fees')).toHaveDisplayValue('330.00');
      });

      it('keeps Conv KMs read-only until the check has finished', async () => {
        mockedGetMe.mockReturnValue(new Promise(() => undefined));
        const user = userEvent.setup();
        const dialog = await openAddModal(user, 'any');

        expect(shown(dialog, 'Conv KMs')).toBeDisabled();
        expect(within(dialog).queryByText(readOnlyHint)).not.toBeInTheDocument();
      });

      it('leaves Conv KMs editable for a user whose position is not Field Executive', async () => {
        const user = userEvent.setup();
        const dialog = await openAddModal(user);

        expect(shown(dialog, 'Conv KMs')).toBeEnabled();
        expect(within(dialog).queryByText(readOnlyHint)).not.toBeInTheDocument();
      });

      it.each([404, 403])(
        'leaves Conv KMs editable when the lookup is refused with status %i',
        async (status) => {
          mockedGetMe.mockRejectedValue({ status, code: 'REFUSED', message: 'Refused' });
          const user = userEvent.setup();
          const dialog = await openAddModal(user);

          expect(shown(dialog, 'Conv KMs')).toBeEnabled();
          expect(within(dialog).queryByText(/could not check/i)).not.toBeInTheDocument();
        }
      );

      it('keeps Conv KMs read-only and shows the error when the lookup fails for another reason', async () => {
        mockedGetMe.mockRejectedValue({ status: 500, code: 'INTERNAL', message: 'Employee service is down' });
        const user = userEvent.setup();
        const dialog = await openAddModal(user, 'any');

        expect(
          await within(dialog).findByText(/could not check.*employee service is down/i)
        ).toBeInTheDocument();
        expect(shown(dialog, 'Conv KMs')).toBeDisabled();
      });

      it('gives a Super Admin an editable Conv KMs without looking anyone up', async () => {
        (useAuthStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
          (
            selector: (state: {
              hasPermission: (p: string) => boolean;
              hasAnyPermission: (p: string[]) => boolean;
              hasAnyRole: (r: string[]) => boolean;
            }) => unknown
          ) =>
            selector({
              hasPermission: () => true,
              hasAnyPermission: () => true,
              hasAnyRole: (roles) => roles.includes('SUPER_ADMIN'),
            })
        );
        // Even a Super Admin who also has a Field Executive record is not restricted.
        mockedGetMe.mockResolvedValue(loggedInAs('Field Executive'));
        const user = userEvent.setup();
        const dialog = await openAddModal(user);

        expect(shown(dialog, 'Conv KMs')).toBeEnabled();
        expect(mockedGetMe).not.toHaveBeenCalled();
      });

      it('does not send convKms when a Field Executive creates a record', async () => {
        mockedGetMe.mockResolvedValue(loggedInAs('Field Executive'));
        const user = userEvent.setup();
        const dialog = await openAddModal(user, 'any');
        await within(dialog).findByText(readOnlyHint);
        await fillRequiredFields(user, dialog, 'emp-1');

        await user.click(within(dialog).getByRole('button', { name: 'Create' }));

        await waitFor(() => expect(mockedCreate).toHaveBeenCalledTimes(1));
        const body = mockedCreate.mock.calls[0][0] as Record<string, unknown>;
        expect(body).not.toHaveProperty('convKms');
        expect(body.executiveEmployeeId).toBe('emp-1');
      });

      it('does not send convKms when a Field Executive updates a record', async () => {
        mockedGetMe.mockResolvedValue(loggedInAs('Field Executive'));
        const user = userEvent.setup();
        const dialog = await openEditModal(user, storedPayment(), 'any');
        await within(dialog).findByText(readOnlyHint);

        await user.click(within(dialog).getByRole('button', { name: 'Update' }));

        await waitFor(() => expect(mockedUpdate).toHaveBeenCalledTimes(1));
        const [, body] = mockedUpdate.mock.calls[0] as [string, Record<string, unknown>];
        expect(body).not.toHaveProperty('convKms');
        expect(body.executiveEmployeeId).toBe('emp-1');
      });
    });
  });
});
