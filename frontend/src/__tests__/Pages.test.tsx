import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLogsPage } from '../pages/AuditLogsPage';
import { BatchesPage } from '../pages/BatchesPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PrescriptionsPage } from '../pages/PrescriptionsPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { PurchaseOrdersPage } from '../pages/PurchaseOrdersPage';
import { SalesPage } from '../pages/SalesPage';
import { SuppliersPage } from '../pages/SuppliersPage';
import { UsersPage } from '../pages/UsersPage';
import { pharmacyApi } from '../services/pharmacyApi';
import type { CurrentUser, ProductSummary } from '../types/api';

let mockUser: CurrentUser = {
  id: '1',
  username: 'admin',
  fullName: 'Dr. Admin',
  role: 'Admin',
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('../services/pharmacyApi', () => ({
  pharmacyApi: {
    getInventoryReport: vi.fn(),
    getSalesReport: vi.fn(),
    getPrescriptionWorkQueueReport: vi.fn(),
    listBatches: vi.fn(),
    approveRelease: vi.fn(),
    listSuppliers: vi.fn(),
    listProducts: vi.fn(),
    getProduct: vi.fn(),
    updateProduct: vi.fn(),
    listPurchaseOrders: vi.fn(),
    createPurchaseOrder: vi.fn(),
    updatePurchaseOrder: vi.fn(),
    listSales: vi.fn(),
    getPrescriptionQueue: vi.fn(),
    listUsers: vi.fn(),
    listAuditLogs: vi.fn(),
  },
}));

describe('Redesigned Pages Across Roles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: '1', username: 'admin', fullName: 'Dr. Admin', role: 'Admin' };

    vi.mocked(pharmacyApi.getInventoryReport).mockResolvedValue({
      data: {
        generatedAt: '2026-12-08T16:13:00Z',
        currencyCode: 'EGP',
        saleableValuation: '5000.00',
        lowStockCount: 1,
        nearExpiryCount: 1,
        blockedCount: 0,
        lowStock: [],
        nearExpiry: [],
        blocked: [],
      },
    });
    vi.mocked(pharmacyApi.getSalesReport).mockResolvedValue({
      data: {
        generatedAt: '2026-12-08T16:13:00Z',
        currencyCode: 'EGP',
        saleCount: 4,
        grossSales: '800.00',
        totalRefunds: '0.00',
        netSales: '800.00',
        totalsByPaymentMethod: { cash: '800.00' },
      },
    });
    vi.mocked(pharmacyApi.getPrescriptionWorkQueueReport).mockResolvedValue({
      data: { totalCount: 3, countsByStatus: { pending_review: 2, ready: 1 } },
    });
    vi.mocked(pharmacyApi.listBatches).mockResolvedValue({
      data: [
        {
          id: '10',
          productId: '2',
          productName: 'Panadol Extra',
          unitOfMeasure: 'pack',
          lotNumber: 'LOT-90',
          receivedDate: '2026-12-01',
          expiryDate: '2027-08-01',
          quantityReceived: '20.000',
          quantityAvailable: '15.000',
          status: 'available',
          isSaleable: true,
          releaseRequested: false,
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
    });
    vi.mocked(pharmacyApi.listSuppliers).mockResolvedValue({
      data: [
        {
          id: '3',
          supplierName: 'Cairo Med',
          contactName: 'Hana',
          phone: '0100000000',
          email: 'hana@cairomed.test',
          address: 'Cairo',
          isActive: true,
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
    });
    vi.mocked(pharmacyApi.listProducts).mockResolvedValue({ data: [] });
    vi.mocked(pharmacyApi.listSales).mockResolvedValue({
      data: [
        {
          id: '55',
          processedByName: 'Dr. Sara',
          saleStatus: 'completed',
          createdAt: '2026-12-08T10:00:00Z',
          subtotal: '120.00',
          grandTotal: '120.00',
          currencyCode: 'EGP',
          paymentMethod: 'cash',
          paymentStatus: 'completed',
          lines: [
            {
              id: '1',
              productId: '2',
              descriptionSnapshot: 'Panadol Extra',
              quantity: '2',
              unitPriceSnapshot: '60.00',
              lineTotal: '120.00',
              allocations: [{ batchId: '10', lotNumber: 'LOT-90', quantityAllocated: '2' }],
            },
          ],
          returns: [],
        },
      ],
    });
    vi.mocked(pharmacyApi.listUsers).mockResolvedValue({
      data: [
        {
          id: '2',
          username: 'sara',
          fullName: 'Dr. Sara',
          email: 'sara@pharmacy.test',
          role: 'Pharmacist',
          isActive: true,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
      ],
    });
    vi.mocked(pharmacyApi.listAuditLogs).mockResolvedValue({
      data: [
        {
          id: '99',
          actorUserId: '1',
          actorName: 'Dr. Admin',
          action: 'user.created',
          targetType: 'user_account',
          targetId: '2',
          reason: 'Onboarding',
          occurredAt: '2026-12-08T11:00:00Z',
        },
      ],
    });
  });

  it('renders role-specific Dashboard for Admin and Pharmacist', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Admin Dashboard')).toBeInTheDocument();
    expect(await screen.findByText('Saleable Valuation')).toBeInTheDocument();
    expect(screen.getByText('5000.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('Net Sales')).toBeInTheDocument();
    expect(screen.queryByText('Prescriptions in Queue')).not.toBeInTheDocument();
    expect(screen.queryByText('Prescription Queue Distribution')).not.toBeInTheDocument();
    expect(pharmacyApi.getPrescriptionWorkQueueReport).not.toHaveBeenCalled();
    expect(screen.getAllByRole('link', { name: 'Audit Log' }).length).toBeGreaterThan(0);

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Pharmacist Dashboard')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Checkout (POS)' })).toBeInTheDocument();
    expect(screen.getByText('Low Stock Items')).toBeInTheDocument();
    expect(screen.queryByText('Saleable Valuation')).not.toBeInTheDocument();
    expect(screen.queryByText('Net Sales')).not.toBeInTheDocument();
    expect(await screen.findByText('Prescriptions in Queue')).toBeInTheDocument();
    expect(pharmacyApi.getSalesReport).toHaveBeenCalledTimes(1);
  });

  it('lets Admin edit and save an existing product', async () => {
    const product: ProductSummary = {
      id: '2', productCode: 'MED-002', brandName: 'Demo Medicine', unitOfMeasure: 'pack',
      category: 'medicine', prescriptionClass: 'OTC', salePrice: '50.00', currencyCode: 'EGP',
      isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
    };
    vi.mocked(pharmacyApi.getProduct).mockResolvedValue({ data: product });
    vi.mocked(pharmacyApi.updateProduct).mockResolvedValue({ data: { ...product, brandName: 'Updated Medicine' } });

    render(
      <MemoryRouter initialEntries={['/products/2']}>
        <Routes>
          <Route path="/products/:id" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByDisplayValue('Demo Medicine');
    const brandName = screen.getByLabelText('Brand Name *');
    expect(brandName).toBeEnabled();
    fireEvent.change(brandName, { target: { value: 'Updated Medicine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Product' }));

    expect(await screen.findByRole('heading', { name: 'Product: Updated Medicine' })).toBeInTheDocument();
    expect(pharmacyApi.updateProduct).toHaveBeenCalledWith('2', expect.objectContaining({ brandName: 'Updated Medicine' }));
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
  });

  it('opens custom Quarantine modal on BatchesPage', async () => {
    render(
      <MemoryRouter>
        <BatchesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Panadol Extra')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quarantine' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Quarantine Batch' })).toBeInTheDocument();
  });

  it('opens unified Edit Supplier modal for Pharmacist on SuppliersPage', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    render(
      <MemoryRouter>
        <SuppliersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cairo Med')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByLabelText('Supplier name *')).toHaveValue('Cairo Med');
    expect(dialog.getByLabelText('Contact name')).toHaveValue('Hana');
  });

  it('lets admins release quarantine directly from Batches & Movements', async () => {
    const batch = {
      id: '10', productId: '2', productName: 'Panadol Extra', unitOfMeasure: 'pack' as const, lotNumber: 'LOT-90',
      receivedDate: '2026-12-01', expiryDate: '2099-01-01', quantityReceived: '20', quantityAvailable: '15',
      status: 'quarantined' as const, isSaleable: false, releaseRequested: false, createdAt: '2026-12-01T10:00:00Z',
    };
    const released = { ...batch, status: 'available' as const, isSaleable: true };
    vi.mocked(pharmacyApi.listBatches)
      .mockResolvedValueOnce({ data: [batch, { ...batch, id: '11', lotNumber: 'LOT-OLD', expiryDate: '2000-01-01' }] })
      .mockResolvedValueOnce({ data: [released] });
    vi.mocked(pharmacyApi.approveRelease).mockResolvedValue({ data: released });

    render(<BatchesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Release Batch' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Release Batch' }));
    fireEvent.change(dialog.getByRole('textbox', { name: 'Audit reason *' }), { target: { value: 'Batch verified' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Release Batch' }));

    expect(pharmacyApi.approveRelease).toHaveBeenCalledWith('10', 'Batch verified');
    expect(await screen.findByText('Batch status updated and audited.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request Release' })).not.toBeInTheDocument();
  });

  it('opens custom Return / Refund and Void modals for Pharmacist on SalesPage', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    render(
      <MemoryRouter>
        <SalesPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('#55')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Return / Refund' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Return / Refund Sale #55')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Void' }));
    expect(screen.getByText('Void Sale #55')).toBeInTheDocument();
  });

  it('shows prescription details to Admin and keeps workflow actions available to Pharmacist', async () => {
    vi.mocked(pharmacyApi.getPrescriptionQueue).mockResolvedValue({
      data: [
        {
          id: '7',
          patientName: 'Fictional Patient',
          prescriberName: 'Dr. Demo',
          issueDate: '2026-12-07',
          source: 'paper',
          prescriptionStatus: 'pending_review',
          createdAt: '2026-12-08T10:00:00Z',
          flags: [],
          lines: [
            {
              id: '71',
              productId: '2',
              prescribedItemText: 'Augmentin 1g',
              directionsText: '1 tab twice daily',
              quantityPrescribed: '1',
              quantityDispensed: '0',
              quantityRemaining: '1',
              lineStatus: 'pending',
            },
          ],
          dispenses: [],
        },
      ],
    });

    const { rerender } = render(
      <MemoryRouter>
        <PrescriptionsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Fictional Patient')).toBeInTheDocument();
    expect(screen.getByText('Prescriber: Dr. Demo')).toBeInTheDocument();
    expect(screen.getByText('Issued: 2026-12-07')).toBeInTheDocument();
    expect(screen.getByText('Directions: 1 tab twice daily')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to Review Queue' })).not.toBeInTheDocument();

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(
      <MemoryRouter>
        <PrescriptionsPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Correct details' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Correct Prescription #7')).toBeInTheDocument();
  });

  it('shows the purchase order ledger without management controls for Admin', async () => {
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({
      data: [{ id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft', orderedAt: '2026-12-08T10:00:00Z', lines: [] }],
    });
    const { rerender } = render(<PurchaseOrdersPage />);

    expect(await screen.findByText('Cairo Med')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Draft' })).not.toBeInTheDocument();

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(<PurchaseOrdersPage />);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Draft' })).toBeInTheDocument();
  });

  it('saves a new order with the selected product and blank notes', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({ data: [] });
    vi.mocked(pharmacyApi.listProducts).mockResolvedValue({ data: [{
      id: '2', productCode: 'MED-002', brandName: 'Demo Medicine', unitOfMeasure: 'pack',
      category: 'medicine', prescriptionClass: 'OTC', salePrice: '50.00', currencyCode: 'EGP',
      isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
    }] });
    vi.mocked(pharmacyApi.createPurchaseOrder).mockResolvedValue({
      data: { id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft', orderedAt: '2026-12-08T10:00:00Z', lines: [] },
    });

    render(<PurchaseOrdersPage />);
    await screen.findByRole('option', { name: 'Demo Medicine' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Supplier' }), { target: { value: '3' } });
    const save = screen.getByRole('button', { name: 'Save Draft Order' });
    fireEvent.click(save);
    expect(screen.getByRole('alert')).toHaveTextContent('Select at least one product');
    expect(pharmacyApi.createPurchaseOrder).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('combobox', { name: 'Product' }), { target: { value: '2' } });
    fireEvent.click(save);
    expect(await screen.findByText('Draft purchase order created.')).toBeInTheDocument();
    expect(pharmacyApi.createPurchaseOrder).toHaveBeenCalledWith({
      supplierId: '3', notes: null, lines: [{ productId: '2', quantityOrdered: '1', expectedUnitCost: '0.00' }],
    });
    expect(screen.queryByLabelText('Expected delivery')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Reference')).not.toBeInTheDocument();
  });

  it('saves draft edits while clearing optional notes and leaving legacy fields out of the request', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const order = {
      id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft' as const,
      orderedAt: '2026-12-08T10:00:00Z', expectedDeliveryDate: '2026-12-15', reference: 'OLD-12', notes: 'Old note',
      lines: [{ id: '1', productId: '2', productName: 'Demo Medicine', unitOfMeasure: 'pack',
        quantityOrdered: '2', quantityReceived: '0', quantityRemaining: '2', expectedUnitCost: '10.00', lineStatus: 'open' }],
    };
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({ data: [order] });
    vi.mocked(pharmacyApi.updatePurchaseOrder).mockResolvedValue({ data: order });

    render(<PurchaseOrdersPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Draft' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes (optional)' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Order Changes' }));

    await waitFor(() => expect(pharmacyApi.updatePurchaseOrder).toHaveBeenCalledWith('12', {
      notes: '', lines: [{ productId: '2', quantityOrdered: '2', expectedUnitCost: '10.00' }],
    }));
    expect(await screen.findByText('Draft purchase order #12 updated.')).toBeInTheDocument();
  });

  it('renders UsersPage and AuditLogsPage for Admin with custom modals', async () => {
    render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Dr. Sara')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Reset Password — sara')).toBeInTheDocument();

    render(
      <MemoryRouter>
        <AuditLogsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('user.created')).toBeInTheDocument();
  });
});
