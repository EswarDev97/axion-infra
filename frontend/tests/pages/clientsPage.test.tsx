/**
 * Clients Page Tests
 * Commercials block: 2 Wh / 4 Wh / Comm / Conv rates saved on a client or financer.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClientsPageClient } from '@/app/(app)/dashboard/clients/ClientsPageClient';
import { clientService, type Client } from '@/services/complaint/clientService';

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

const makeClient = (overrides: Partial<Client> = {}): Client => ({
  id: 'client-1',
  name: 'Acme Insurance',
  code: 'ACME',
  type: 'CLIENT',
  isActive: true,
  defaultTaxType: 'NONE',
  defaultTaxRate: 0,
  twoWheelerRate: null,
  fourWheelerRate: null,
  commercialRate: null,
  convRate: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const RATE_LABELS = ['2 Wh Rate', '4 Wh Rate', 'Comm Rate', 'Conv Rate'] as const;

describe('ClientsPageClient Commercials', () => {
  const user = userEvent.setup();

  const listWith = (clients: Client[]) =>
    vi.mocked(clientService.list).mockResolvedValue({
      items: clients,
      total: clients.length,
      page: 1,
      limit: 200,
      pages: 1,
    });

  const openAddForm = async () => {
    render(<ClientsPageClient />);
    await screen.findByText(/no clients found/i);
    await user.click(screen.getByRole('button', { name: /add client/i }));
    return screen.getByRole('dialog');
  };

  const fillNameAndCode = async (dialog: HTMLElement) => {
    await user.type(within(dialog).getByPlaceholderText('e.g. United India Insurance'), 'Beta Finance');
    await user.type(within(dialog).getByPlaceholderText('e.g. UII'), 'beta');
  };

  const openEditForm = async (client: Client) => {
    listWith([client]);
    render(<ClientsPageClient />);
    await user.click(await screen.findByTitle('Edit'));
    return screen.getByRole('dialog');
  };

  beforeEach(() => {
    vi.clearAllMocks();
    listWith([]);
    vi.mocked(clientService.create).mockResolvedValue(makeClient());
    vi.mocked(clientService.update).mockResolvedValue(makeClient());
  });

  it('shows a Commercials block with the four rates for a Client', async () => {
    const dialog = await openAddForm();

    expect(within(dialog).getByText('Commercials')).toBeInTheDocument();
    for (const label of RATE_LABELS) {
      expect(within(dialog).getByLabelText(label)).toBeEnabled();
    }
  });

  it('shows the same block for a Financer', async () => {
    const dialog = await openAddForm();

    await user.selectOptions(within(dialog).getByDisplayValue('Client'), 'FINANCER');

    expect(within(dialog).getByText('Commercials')).toBeInTheDocument();
    for (const label of RATE_LABELS) {
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('creates with the typed rates and null for the blanks', async () => {
    const dialog = await openAddForm();
    await fillNameAndCode(dialog);
    await user.type(within(dialog).getByLabelText('2 Wh Rate'), '150');
    await user.type(within(dialog).getByLabelText('4 Wh Rate'), '250.5');

    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(clientService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'BETA',
        twoWheelerRate: '150',
        fourWheelerRate: '250.5',
        commercialRate: null,
        convRate: null,
      })
    );
  });

  it('creates a Financer with its rates', async () => {
    const dialog = await openAddForm();
    await fillNameAndCode(dialog);
    await user.selectOptions(within(dialog).getByDisplayValue('Client'), 'FINANCER');
    await user.type(within(dialog).getByLabelText('Comm Rate'), '400');

    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(clientService.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'FINANCER', commercialRate: '400', convRate: null })
    );
  });

  it('pre-fills the saved rates when editing', async () => {
    const dialog = await openEditForm(
      makeClient({
        twoWheelerRate: '150.00',
        fourWheelerRate: '250.50',
        commercialRate: '400.00',
        convRate: '5.00',
      })
    );

    expect(within(dialog).getByLabelText('2 Wh Rate')).toHaveDisplayValue('150.00');
    expect(within(dialog).getByLabelText('4 Wh Rate')).toHaveDisplayValue('250.50');
    expect(within(dialog).getByLabelText('Comm Rate')).toHaveDisplayValue('400.00');
    expect(within(dialog).getByLabelText('Conv Rate')).toHaveDisplayValue('5.00');
  });

  it('shows empty inputs for a client with no rates', async () => {
    const dialog = await openEditForm(makeClient());

    for (const label of RATE_LABELS) {
      expect(within(dialog).getByLabelText(label)).toHaveDisplayValue('');
    }
  });

  it('sends null for a rate that was cleared and keeps the others', async () => {
    const dialog = await openEditForm(
      makeClient({ twoWheelerRate: '150.00', commercialRate: '400.00' })
    );

    await user.clear(within(dialog).getByLabelText('Comm Rate'));
    await user.click(within(dialog).getByRole('button', { name: 'Update' }));

    expect(clientService.update).toHaveBeenCalledWith(
      'client-1',
      expect.objectContaining({
        twoWheelerRate: '150.00',
        fourWheelerRate: null,
        commercialRate: null,
        convRate: null,
      })
    );
  });

  it.each([
    ['a negative rate', '-5'],
    ['a rate over 99999999.99', '100000000'],
    ['a rate with 3 decimals', '1.234'],
  ])('shows a message and does not save %s', async (_name, typed) => {
    const dialog = await openAddForm();
    await fillNameAndCode(dialog);
    await user.type(within(dialog).getByLabelText('4 Wh Rate'), typed);

    expect(
      await within(dialog).findByText(/4 Wh Rate must be 0 to 99999999\.99 with at most 2 decimal places/)
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(clientService.create).not.toHaveBeenCalled();
  });
});
