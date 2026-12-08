import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SalesPage } from '../pages/SalesPage';
import { pharmacyApi } from '../services/pharmacyApi';
import type { Sale } from '../types/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'Admin' } }),
}));

vi.mock('../services/pharmacyApi', () => ({
  pharmacyApi: { listSales: vi.fn() },
}));

it('offers admins the actions allowed by each sale status', async () => {
  const completedSale: Sale = {
    id: '101',
    processedByName: 'Demo Pharmacist',
    saleStatus: 'completed',
    createdAt: '2026-12-08T12:00:00Z',
    subtotal: '50.00',
    grandTotal: '50.00',
    currencyCode: 'EGP',
    paymentMethod: 'cash',
    paymentStatus: 'completed',
    lines: [],
    returns: [],
  };
  vi.mocked(pharmacyApi.listSales).mockResolvedValue({ data: [
    completedSale,
    { ...completedSale, id: '102', saleStatus: 'partially_refunded' },
    { ...completedSale, id: '103', saleStatus: 'refunded', lines: [{
      id: '1', productId: '8', descriptionSnapshot: 'Demo Medicine 500 mg', quantity: '2',
      unitPriceSnapshot: '25.00', lineTotal: '50.00', allocations: [],
    }] },
    { ...completedSale, id: '104', saleStatus: 'voided' },
  ] });

  render(<SalesPage />);

  const completed = within(await screen.findByRole('row', { name: /#101/ }));
  const partiallyRefunded = within(screen.getByRole('row', { name: /#102/ }));
  expect(partiallyRefunded.getByRole('button', { name: 'Return / Refund' })).toBeInTheDocument();
  expect(partiallyRefunded.queryByRole('button', { name: 'Void' })).toBeNull();
  const refunded = within(screen.getByRole('row', { name: /#103/ }));
  expect(refunded.queryByRole('button', { name: 'Return / Refund' })).toBeNull();
  expect(within(screen.getByRole('row', { name: /#104/ })).getByRole('button', { name: 'View Items' })).toBeInTheDocument();
  fireEvent.click(refunded.getByRole('button', { name: 'View Items' }));
  const items = within(screen.getByRole('dialog', { name: 'Items Sold for Sale #103' }));
  expect(items.getByRole('row', { name: /Demo Medicine 500 mg 2 25.00 EGP 50.00 EGP/ })).toBeInTheDocument();
  fireEvent.click(items.getByRole('button', { name: 'Close dialog' }));

  fireEvent.click(completed.getByRole('button', { name: 'Return / Refund' }));
  expect(screen.getByRole('dialog', { name: 'Return / Refund Sale #101' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(completed.getByRole('button', { name: 'Void' }));
  expect(screen.getByRole('dialog', { name: 'Void Sale #101' })).toBeInTheDocument();
});
