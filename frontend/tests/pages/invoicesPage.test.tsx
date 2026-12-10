/**
 * Invoices Page Tests
 * Operations enhancements T5 — list columns
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import InvoicesPage from '@/app/(app)/dashboard/invoices/page';
import { invoiceService } from '@/services/billing';
import { formatCurrency, type Invoice } from '@/services/billing/types';

vi.mock('@/services/billing', async () => {
  const actual = await vi.importActual<typeof import('@/services/billing')>('@/services/billing');
  return {
    ...actual,
    invoiceService: {
      ...actual.invoiceService,
      list: vi.fn(),
    },
  };
});

const mockedList = invoiceService.list as unknown as ReturnType<typeof vi.fn>;

const EXPECTED_HEADERS = [
  'Invoice #',
  'Created',
  'Client Name',
  'Title',
  'Currency',
  'Invoice Amount',
  'GST Amount',
  'Total Invoice Amount',
  'Status',
];

const makeInvoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: 'inv-1',
  tenantId: 't-1',
  clientId: 'client-1',
  invoiceNumber: 'INV-1',
  title: 'Case settlement',
  currency: 'INR',
  currencySymbol: '₹',
  subtotal: 10000,
  taxPercentage: 18,
  taxAmount: 1800,
  totalAmount: 11800,
  status: 'SENT',
  dueDate: '2026-09-30',
  itemCount: 1,
  items: [],
  createdAt: '2026-07-01T00:00:00Z',
  updatedAt: '2026-07-01T00:00:00Z',
  createdBy: 'user-1',
  ...overrides,
});

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <InvoicesPage />
    </QueryClientProvider>
  );
};

const headerNames = (): string[] =>
  screen.getAllByRole('columnheader').map((header) => header.textContent ?? '');

/** The cells of one invoice's row, keyed by the column header above them. */
const rowFor = (invoiceNumber: string): Record<string, string> => {
  const row = screen.getByRole('link', { name: invoiceNumber }).closest('tr');
  if (!row) throw new Error(`No table row for ${invoiceNumber}`);
  const cells = within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');
  return Object.fromEntries(headerNames().map((header, index) => [header, cells[index]]));
};

describe('InvoicesPage list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedList.mockResolvedValue({
      items: [
        makeInvoice({ clientName: 'Acme Insurer' }),
        makeInvoice({
          id: 'inv-2',
          invoiceNumber: 'INV-2',
          title: 'Fleet survey',
          clientName: null,
          subtotal: 2500,
          taxAmount: 450,
          totalAmount: 2950,
          dueDate: null,
          createdAt: '2026-07-05T00:00:00Z',
        }),
      ],
      pagination: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1, hasNext: false, hasPrev: false },
    });
  });

  it('shows the columns in order: Invoice #, Created, Client Name, Title, Currency, the three amounts, Status', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(headerNames()).toEqual(EXPECTED_HEADERS);
  });

  it('has no Due Date column and shows no due dates', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(screen.queryByRole('columnheader', { name: 'Due Date' })).not.toBeInTheDocument();
    expect(screen.queryByText('2026-09-30')).not.toBeInTheDocument();
  });

  it('shows the invoice amount, GST amount and total from subtotal, taxAmount and totalAmount', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(rowFor('INV-1')).toMatchObject({
      'Invoice Amount': formatCurrency(10000, 'INR'),
      'GST Amount': formatCurrency(1800, 'INR'),
      'Total Invoice Amount': formatCurrency(11800, 'INR'),
    });
    expect(rowFor('INV-2')).toMatchObject({
      'Invoice Amount': formatCurrency(2500, 'INR'),
      'GST Amount': formatCurrency(450, 'INR'),
      'Total Invoice Amount': formatCurrency(2950, 'INR'),
    });
  });

  it('shows the client name, and a dash when the invoice has none', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(rowFor('INV-1')['Client Name']).toBe('Acme Insurer');
    expect(rowFor('INV-2')['Client Name']).toBe('—');
  });

  it("shows each invoice's created date", async () => {
    renderPage();
    await screen.findByRole('table');

    expect(rowFor('INV-1').Created).toBe(new Date('2026-07-01T00:00:00Z').toLocaleDateString());
    expect(rowFor('INV-2').Created).toBe(new Date('2026-07-05T00:00:00Z').toLocaleDateString());
  });

  it('keeps title, currency and status in their cells', async () => {
    renderPage();
    await screen.findByRole('table');

    expect(rowFor('INV-1')).toMatchObject({
      Title: 'Case settlement',
      Currency: '₹ INR',
      Status: 'Sent',
    });
  });
});
