/**
 * Expense Approvals Page Tests
 * Operations enhancements T30 — Voucher # column
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ExpenseApprovalsPage from '@/app/(app)/dashboard/expenses/approvals/page';
import { expenseRequestService } from '@/services/expense';
import type { ExpenseRequest } from '@/services/expense/types';

vi.mock('@/services/expense', async () => {
  const actual = await vi.importActual<typeof import('@/services/expense')>('@/services/expense');
  return {
    ...actual,
    expenseRequestService: {
      ...actual.expenseRequestService,
      getPendingManagerApprovals: vi.fn(),
      getPendingFinanceApprovals: vi.fn(),
    },
  };
});

const mockedManagerApprovals = expenseRequestService.getPendingManagerApprovals as unknown as ReturnType<
  typeof vi.fn
>;

const makeRequest = (overrides: Partial<ExpenseRequest> = {}): ExpenseRequest => ({
  id: 'exp-1',
  tenantId: 't-1',
  employeeId: 'emp-1',
  requestNumber: 'EXP-00007',
  title: 'Client visit travel',
  expenseDate: '2026-07-01',
  totalAmount: 1500,
  currency: 'INR',
  status: 'SUBMITTED',
  itemCount: 2,
  receiptCount: 0,
  items: [],
  receipts: [],
  submittedAt: '2026-07-02T00:00:00Z',
  createdAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-02T00:00:00Z',
  createdBy: 'user-1',
  ...overrides,
});

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ExpenseApprovalsPage />
    </QueryClientProvider>
  );
};

describe('ExpenseApprovalsPage table', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedManagerApprovals.mockResolvedValue({
      items: [makeRequest()],
      pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
  });

  it('names the number column Voucher #, not Request #', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(screen.getByRole('columnheader', { name: 'Voucher #' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Request #' })).not.toBeInTheDocument();
  });

  it("shows each request's voucher number under that column", async () => {
    renderPage();
    await screen.findByRole('table');

    const headers = screen.getAllByRole('columnheader');
    const voucherColumn = headers.findIndex((header) => header.textContent === 'Voucher #');
    const row = screen.getByText('Client visit travel').closest('tr');
    if (!row) throw new Error('No table row for the request');

    expect(within(row).getAllByRole('cell')[voucherColumn]).toHaveTextContent('EXP-00007');
  });
});
