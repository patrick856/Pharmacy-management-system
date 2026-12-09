import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLogsPage } from '../pages/AuditLogsPage';
import { BatchesPage } from '../pages/BatchesPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PrescriptionsPage } from '../pages/PrescriptionsPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { ProductSearchPage } from '../pages/ProductSearchPage';
import { PurchaseOrdersPage } from '../pages/PurchaseOrdersPage';
import { SalesPage } from '../pages/SalesPage';
import { SuppliersPage } from '../pages/SuppliersPage';
import { UsersPage } from '../pages/UsersPage';
import { pharmacyApi } from '../services/pharmacyApi';
import type { CurrentUser, PrescriptionDetail, ProductSummary } from '../types/api';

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
    getAdminDashboard: vi.fn(),
    getPharmacistDashboard: vi.fn(),
    getSalesReport: vi.fn(),
    getPrescriptionWorkQueueReport: vi.fn(),
    listBatches: vi.fn(),
    getBatchMovements: vi.fn(),
    approveRelease: vi.fn(),
    listSuppliers: vi.fn(),
    createSupplier: vi.fn(),
    updateSupplier: vi.fn(),
    listProducts: vi.fn(),
    searchProducts: vi.fn(),
    getProduct: vi.fn(),
    updateProduct: vi.fn(),
    quarantineProductStock: vi.fn(),
    listPurchaseOrders: vi.fn(),
    createPurchaseOrder: vi.fn(),
    updatePurchaseOrder: vi.fn(),
    createGoodsReceipt: vi.fn(),
    confirmGoodsReceipt: vi.fn(),
    listSales: vi.fn(),
    getPrescriptionQueue: vi.fn(),
    createPrescription: vi.fn(),
    reviewPrescription: vi.fn(),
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
    vi.mocked(pharmacyApi.getAdminDashboard).mockResolvedValue({
      data: {
        saleCount: 4,
        grossSales: '800.00',
        totalRefunds: '25.00',
        netSales: '775.00',
        dailyNetSales: [{ date: '2026-12-07', netSales: '800.00' }, { date: '2026-12-08', netSales: '-25.00' }],
        ordersByStatus: { submitted: 1, partially_received: 2 },
        receivedValue: '250.00',
      },
    });
    vi.mocked(pharmacyApi.getPharmacistDashboard).mockResolvedValue({
      data: {
        inventory: { generatedAt: '2026-12-08T16:13:00Z', lowStockCount: 1, nearExpiryCount: 1, blockedCount: 0 },
        prescriptionsInQueue: { totalCount: 9, countsByStatus: { pending_review: 2, ready: 1, dispensed: 4, cancelled: 2 } },
      },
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
    expect(await screen.findByText('Net Sales')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Daily net sales' })).toBeInTheDocument();
    expect(screen.getByLabelText('8 Dec: -25.00 EGP')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Partially Received/ })).toHaveAttribute('href', '/purchase-orders?status=partially_received');
    expect(screen.queryByText('Report Deep Links')).not.toBeInTheDocument();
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
    const lowStockCard = await screen.findByRole('button', { name: /Low Stock Items/ });
    fireEvent.click(lowStockCard);
    const stockSummary = screen.getByRole('dialog', { name: 'Low Stock Items' });
    expect(within(stockSummary).getByRole('link', { name: 'Open Purchase Orders' })).toHaveAttribute('href', '/purchase-orders');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(lowStockCard).toHaveFocus();
    for (const label of ['Near-Expiry Batches', 'Blocked / Quarantined']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
      const summary = screen.getByRole('dialog', { name: label });
      expect(within(summary).getByRole('link', { name: 'Open Product Catalogue' })).toHaveAttribute('href', '/products/search');
      fireEvent.click(within(summary).getByRole('button', { name: 'Close' }));
    }
    expect(screen.queryByText('Saleable Valuation')).not.toBeInTheDocument();
    expect(screen.queryByText('Net Sales')).not.toBeInTheDocument();
    const queueCard = await screen.findByRole('link', { name: /Prescriptions in Queue/ });
    expect(queueCard).toHaveAttribute('href', '/prescriptions');
    expect(within(queueCard).getByText('3')).toBeInTheDocument();
    expect(screen.queryByText('dispensed', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText('cancelled', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /reports/i })).not.toBeInTheDocument();
    expect(pharmacyApi.getInventoryReport).toHaveBeenCalledTimes(1);
    expect(pharmacyApi.getAdminDashboard).toHaveBeenCalledTimes(1);
  });

  it('keeps the daily sales chart visible when the data fails to load and when every day has zero sales', async () => {
    vi.mocked(pharmacyApi.getAdminDashboard)
      .mockRejectedValueOnce(new Error('Dashboard API unavailable'))
      .mockResolvedValueOnce({
        data: {
          saleCount: 0, grossSales: '0.00', totalRefunds: '0.00', netSales: '0.00',
          dailyNetSales: Array.from({ length: 14 }, (_, index) => ({
            date: '2026-12-' + String(index + 1).padStart(2, '0'),
            netSales: '0.00',
          })),
          ordersByStatus: {},
          receivedValue: '0.00',
        },
      });
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'Net Sales per Day' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load daily net sales.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No sales or refunds recorded in the last 14 days.')).toBeInTheDocument();
    const chart = screen.getByRole('list', { name: 'Daily net sales' });
    expect(within(chart).getAllByRole('listitem')).toHaveLength(14);
    expect(within(chart).getByLabelText('14 Dec: 0.00 EGP')).toBeInTheDocument();
  });

  it('browses numbered catalogue pages and returns to page one when the category changes', async () => {
    vi.mocked(pharmacyApi.listProducts).mockImplementation(async (category = '', page = 1) => ({
      data: [{
        id: String(page), productCode: 'MED-' + page, brandName: 'Catalogue Product ' + page,
        category: 'medicine', unitOfMeasure: 'pack', prescriptionClass: 'OTC', salePrice: '50.00',
        currencyCode: 'EGP', isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
      }],
      meta: { page, pageSize: 50, totalItems: category ? 1 : 210 },
    }));
    render(<MemoryRouter><ProductSearchPage /></MemoryRouter>);

    expect(await screen.findByText('Catalogue Product 1')).toBeInTheDocument();
    const pagination = within(screen.getByRole('navigation', { name: 'Catalogue pagination' }));
    expect(pagination.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    fireEvent.click(pagination.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Catalogue Product 2')).toBeInTheDocument();
    fireEvent.click(pagination.getByRole('button', { name: 'Page 5' }));
    expect(await screen.findByText('Catalogue Product 5')).toBeInTheDocument();
    expect(pagination.getByRole('button', { name: 'Page 5' })).toHaveAttribute('aria-current', 'page');
    expect(pagination.getByRole('button', { name: 'Next page' })).toBeDisabled();
    fireEvent.click(pagination.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByText('Catalogue Product 4')).toBeInTheDocument();
    fireEvent.click(pagination.getByRole('button', { name: 'Page 1' }));
    expect(await screen.findByText('Catalogue Product 1')).toBeInTheDocument();
    fireEvent.click(pagination.getByRole('button', { name: 'Page 5' }));
    expect(await screen.findByText('Catalogue Product 5')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'medicine' } });
    expect(await screen.findByText('Catalogue Product 1')).toBeInTheDocument();
    expect(pharmacyApi.listProducts).toHaveBeenLastCalledWith('medicine', 1);
    expect(screen.queryByRole('navigation', { name: 'Catalogue pagination' })).not.toBeInTheDocument();
  });

  it('lets only Admin quarantine catalogue stock with a reason and updates availability', async () => {
    const admin = mockUser;
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const product: ProductSummary = {
      id: '2', productCode: 'MED-002', brandName: 'Demo Medicine', unitOfMeasure: 'pack',
      category: 'medicine', prescriptionClass: 'OTC', salePrice: '50.00', currencyCode: 'EGP',
      isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
    };
    vi.mocked(pharmacyApi.listProducts).mockResolvedValue({ data: [product] });
    vi.mocked(pharmacyApi.quarantineProductStock).mockResolvedValue({
      data: { ...product, saleableQuantity: '0', availability: 'blocked_stock_only' },
    });

    const { rerender } = render(<MemoryRouter><ProductSearchPage /></MemoryRouter>);
    await screen.findByText('Demo Medicine');
    expect(screen.queryByRole('button', { name: 'Quarantine Stock' })).not.toBeInTheDocument();
    mockUser = admin;
    rerender(<MemoryRouter><ProductSearchPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Quarantine Stock' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Quarantine Medicine Stock' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Quarantine Stock' }));
    expect(pharmacyApi.quarantineProductStock).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText('Quarantine reason'), { target: { value: 'Packaging damage' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Quarantine Stock' }));

    expect(await screen.findByText('Blocked stock only')).toBeInTheDocument();
    expect(screen.getByText('0 pack')).toBeInTheDocument();
    expect(pharmacyApi.quarantineProductStock).toHaveBeenCalledWith('2', 'Packaging damage');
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

  it('shows the selected batch movements inside a dismissible dialog', async () => {
    vi.mocked(pharmacyApi.getBatchMovements).mockResolvedValueOnce({
      data: [{
        id: '1', batchId: '10', actorName: 'Demo Admin', movementType: 'receipt',
        quantityDelta: '20', reason: 'Supplier delivery', occurredAt: '2026-12-01T10:00:00Z',
      }],
    });
    render(<BatchesPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Movements' }));
    const dialog = screen.getByRole('dialog', { name: 'Movement Ledger' });
    expect(dialog).toHaveAccessibleDescription('Panadol Extra (Lot LOT-90)');
    expect(await within(dialog).findByText('Supplier delivery')).toBeInTheDocument();
    expect(pharmacyApi.getBatchMovements).toHaveBeenCalledWith('10');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Supplier delivery')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Movements' })).toBeInTheDocument();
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

  it.each(['Admin', 'Pharmacist'] as const)('offers supplier actions to %s', async (role) => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role };
    const inactiveSupplier = { id: '3', supplierName: 'Cairo Med', contactName: 'Hana', isActive: false, createdAt: '2026-12-01T10:00:00Z' };
    vi.mocked(pharmacyApi.updateSupplier).mockResolvedValue({ data: inactiveSupplier });
    render(
      <MemoryRouter>
        <SuppliersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Cairo Med')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Supplier' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByLabelText('Supplier name *')).toHaveValue('Cairo Med');
    expect(dialog.getByLabelText('Contact name')).toHaveValue('Hana');
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    vi.mocked(pharmacyApi.listSuppliers).mockResolvedValueOnce({ data: [inactiveSupplier] });
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByRole('button', { name: 'Reactivate' })).toBeInTheDocument();
    expect(pharmacyApi.updateSupplier).toHaveBeenCalledWith('3', { isActive: false });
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
    expect(dialog.getByRole('textbox', { name: 'Audit reason (optional)' })).not.toBeRequired();
    fireEvent.click(dialog.getByRole('button', { name: 'Release Batch' }));

    expect(pharmacyApi.approveRelease).toHaveBeenCalledWith('10', undefined);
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
    expect(screen.getByText('Dr. Demo')).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-07/)).not.toBeInTheDocument();
    expect(screen.getByText('Notes: 1 tab twice daily')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to Review Queue' })).not.toBeInTheDocument();

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(
      <MemoryRouter>
        <PrescriptionsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Correct details' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Correct Prescription #7')).toBeInTheDocument();
  });

  it('lets a pharmacist mark a prescription awaiting stock ready to dispense', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const awaitingStock: PrescriptionDetail = {
      id: '7', patientName: 'Fictional Patient', source: 'paper', prescriptionStatus: 'awaiting_stock',
      createdAt: '2026-12-08T10:00:00Z', reviewNote: 'Waiting for delivery', flags: [], dispenses: [],
      lines: [{
        id: '71', productId: '2', prescribedItemText: 'Augmentin 1g', directionsText: '',
        quantityPrescribed: '1', quantityDispensed: '0', quantityRemaining: '1', lineStatus: 'awaiting_stock',
      }],
    };
    const ready = {
      ...awaitingStock, prescriptionStatus: 'ready',
      lines: awaitingStock.lines.map((line) => ({ ...line, lineStatus: 'ready' })),
    };
    vi.mocked(pharmacyApi.getPrescriptionQueue).mockResolvedValueOnce({ data: [awaitingStock] })
      .mockResolvedValue({ data: [ready] });
    vi.mocked(pharmacyApi.reviewPrescription).mockRejectedValueOnce(new Error('Review temporarily unavailable'))
      .mockResolvedValueOnce({ data: ready });

    render(<PrescriptionsPage />);

    const restockButton = await screen.findByRole('button', { name: /Stock is back/ });
    expect(screen.queryByRole('button', { name: /Dispense Augmentin/ })).not.toBeInTheDocument();
    fireEvent.click(restockButton);
    expect(await screen.findByRole('alert')).toHaveTextContent('Review temporarily unavailable');
    expect(restockButton).toBeEnabled();
    fireEvent.click(restockButton);
    expect(pharmacyApi.reviewPrescription).toHaveBeenLastCalledWith('7', 'ready', 'Waiting for delivery');
    expect(await screen.findByRole('button', { name: /Dispense Augmentin/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Stock is back/ })).not.toBeInTheDocument();
  });

  it('records prescriptions with just a product and separates completed records from the active queue', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const active: PrescriptionDetail = {
      id: '7', patientName: 'Active Patient', source: 'manual_entry', prescriptionStatus: 'ready',
      createdAt: '2026-12-08T10:00:00Z', flags: [], lines: [], dispenses: [],
    };
    const dispensed = { ...active, id: '8', patientName: 'Dispensed Patient', prescriptionStatus: 'dispensed' };
    const cancelled = { ...active, id: '9', patientName: 'Cancelled Patient', prescriptionStatus: 'cancelled' };
    vi.mocked(pharmacyApi.getPrescriptionQueue).mockImplementation(async (status) => ({
      data: status === 'dispensed' ? [dispensed] : status === 'cancelled' ? [cancelled] : [active],
    }));
    vi.mocked(pharmacyApi.searchProducts).mockResolvedValue({ data: { mode: 'partial', items: [{
      id: '2', productCode: 'MED-002', brandName: 'Panadol Extra', unitOfMeasure: 'pack',
      category: 'medicine', prescriptionClass: 'OTC', salePrice: '50.00', currencyCode: 'EGP',
      isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
    }] } });
    vi.mocked(pharmacyApi.createPrescription).mockResolvedValue({ data: active });

    render(<PrescriptionsPage />);
    expect(await screen.findByText('Active Patient')).toBeInTheDocument();
    expect(screen.queryByText('Dispensed Patient')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancelled Patient')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Patient name/), { target: { value: 'New Patient' } });
    expect(screen.queryByLabelText('Catalogue product')).not.toBeInTheDocument();
    const productSearch = screen.getByRole('searchbox', { name: 'Find a product' });
    fireEvent.change(productSearch, { target: { value: 'pana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to Review Queue' }));
    expect(pharmacyApi.createPrescription).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Panadol Extra' }));
    expect(productSearch).toHaveValue('Panadol Extra');
    expect(screen.getByLabelText('Notes (optional)')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Add to Review Queue' }));
    expect(await screen.findByText('Prescription added to the review queue.')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Find a product' })).toHaveValue('');
    expect(pharmacyApi.createPrescription).toHaveBeenCalledWith({
      patient: { displayName: 'New Patient', dateOfBirth: null },
      lines: [{ productId: '2', prescribedItemText: undefined, directionsText: null, quantityPrescribed: '1' }],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dispensed' }));
    expect(await screen.findByText('Dispensed Patient')).toBeInTheDocument();
    expect(screen.queryByText('Active Patient')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelled' }));
    expect(await screen.findByText('Cancelled Patient')).toBeInTheDocument();
    expect(screen.queryByText('Dispensed Patient')).not.toBeInTheDocument();
  });

  it('shows the purchase order ledger without management controls for Admin', async () => {
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({
      data: [{ id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft', orderedAt: '2026-12-08T10:00:00Z', lines: [] }],
    });
    const { rerender } = render(<MemoryRouter><PurchaseOrdersPage /></MemoryRouter>);

    expect(await screen.findByText('Cairo Med')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Draft' })).not.toBeInTheDocument();

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(<MemoryRouter><PurchaseOrdersPage /></MemoryRouter>);
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Draft' })).toBeInTheDocument();
  });

  it('orders from a supplier newly added to the supplier directory', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const newSupplier = { id: '3', supplierName: 'Cairo Med', isActive: true, createdAt: '2026-12-08T10:00:00Z' };
    const suppliers = [{ ...newSupplier, id: '4', supplierName: 'Inactive Vendor', isActive: false }];
    vi.mocked(pharmacyApi.listSuppliers).mockImplementation(async (options) => ({
      data: options?.activeOnly ? suppliers.filter((supplier) => supplier.isActive) : [...suppliers],
    }));
    vi.mocked(pharmacyApi.createSupplier).mockImplementation(async () => {
      suppliers.push(newSupplier);
      return { data: newSupplier };
    });
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({ data: [] });
    vi.mocked(pharmacyApi.searchProducts).mockResolvedValue({ data: { mode: 'partial', items: [{
      id: '2', productCode: 'MED-002', brandName: 'Panadol Extra', unitOfMeasure: 'pack',
      category: 'medicine', prescriptionClass: 'OTC', salePrice: '50.00', currencyCode: 'EGP',
      isActive: true, saleableQuantity: '20', availability: 'in_stock', aliases: [],
    }] } });
    vi.mocked(pharmacyApi.createPurchaseOrder).mockResolvedValue({
      data: { id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft', orderedAt: '2026-12-08T10:00:00Z', lines: [] },
    });

    render(
      <MemoryRouter initialEntries={['/purchase-orders']}>
        <Link to="/purchase-orders">Purchase Orders</Link>
        <Routes>
          <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('option', { name: 'No active suppliers' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Manage Suppliers' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Supplier name *' }), { target: { value: 'Cairo Med' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Supplier' }));
    expect(await screen.findByText('Supplier added.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Purchase Orders' }));
    await screen.findByRole('option', { name: 'Cairo Med' });
    expect(pharmacyApi.listSuppliers).toHaveBeenLastCalledWith({ activeOnly: true });
    expect(screen.queryByRole('option', { name: 'Inactive Vendor' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Supplier' }), { target: { value: '3' } });
    const save = screen.getByRole('button', { name: 'Save Draft Order' });
    fireEvent.click(save);
    expect(screen.getByRole('alert')).toHaveTextContent('Select at least one product');
    expect(pharmacyApi.createPurchaseOrder).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: 'pana' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Panadol Extra' }));
    expect(screen.getByRole('searchbox', { name: 'Search products' })).toHaveValue('Panadol Extra');
    expect(screen.queryByRole('list', { name: 'Matching products' })).not.toBeInTheDocument();
    expect(pharmacyApi.searchProducts).toHaveBeenCalledWith('pana', 'partial', '', true, 10);
    fireEvent.click(save);
    expect(await screen.findByText('Draft purchase order created.')).toBeInTheDocument();
    expect(pharmacyApi.createPurchaseOrder).toHaveBeenCalledWith({
      supplierId: '3', notes: null, lines: [{ productId: '2', quantityOrdered: '1' }],
    });
    expect(screen.queryByLabelText('Expected delivery')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Reference')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Expected unit cost')).not.toBeInTheDocument();
  });

  it('saves draft edits while clearing optional notes and leaving legacy fields out of the request', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    const order = {
      id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'draft' as const,
      orderedAt: '2026-12-08T10:00:00Z', expectedDeliveryDate: '2026-12-15', reference: 'OLD-12', notes: 'Old note',
      lines: [{ id: '1', productId: '2', productName: 'Demo Medicine', unitOfMeasure: 'pack',
        quantityOrdered: '2', quantityReceived: '0', quantityRemaining: '2', expectedUnitCost: '10.00', lineStatus: 'open' }],
    };
    vi.mocked(pharmacyApi.listSuppliers).mockResolvedValue({ data: [] });
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({ data: [order] });
    vi.mocked(pharmacyApi.updatePurchaseOrder).mockResolvedValue({ data: order });

    render(<MemoryRouter><PurchaseOrdersPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Draft' }));
    expect(screen.getByRole('textbox', { name: 'Supplier' })).toHaveValue('Cairo Med');
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes (optional)' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Order Changes' }));

    await waitFor(() => expect(pharmacyApi.updatePurchaseOrder).toHaveBeenCalledWith('12', {
      notes: '', lines: [{ productId: '2', quantityOrdered: '2', expectedUnitCost: '10.00' }],
    }));
    expect(await screen.findByText('Draft purchase order #12 updated.')).toBeInTheDocument();
  });

  it('records the actual cost and shows the generated lot when receiving a purchase order', async () => {
    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    vi.mocked(pharmacyApi.listPurchaseOrders).mockResolvedValue({ data: [{
      id: '12', supplierId: '3', supplierName: 'Cairo Med', orderStatus: 'submitted', orderedAt: '2026-12-08T10:00:00Z',
      lines: [{ id: '1', productId: '2', productName: 'Demo Medicine', unitOfMeasure: 'pack',
        quantityOrdered: '2', quantityReceived: '0', quantityRemaining: '2', expectedUnitCost: '10.00', lineStatus: 'open' }],
    }] });
    vi.mocked(pharmacyApi.createGoodsReceipt).mockResolvedValue({ data: { id: '5' } });
    vi.mocked(pharmacyApi.confirmGoodsReceipt).mockResolvedValue({ data: { lines: [{ lotNumber: 'GR-5-1' }] } });

    render(<MemoryRouter><PurchaseOrdersPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Receive Delivery' }));
    const actualCost = screen.getByLabelText('Actual unit cost');
    expect(actualCost).toHaveValue(null);
    fireEvent.change(screen.getByLabelText('Received qty'), { target: { value: '2' } });
    expect(screen.getByLabelText('Supplier lot number (optional)')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '2099-01-01' } });
    const confirm = screen.getByRole('button', { name: 'Confirm Receipt' });
    fireEvent.click(confirm);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the actual unit cost');
    expect(pharmacyApi.createGoodsReceipt).not.toHaveBeenCalled();

    fireEvent.change(actualCost, { target: { value: '11.50' } });
    fireEvent.click(confirm);
    expect(await screen.findByText('Receipt confirmed for PO #12. Stock updated. Lot: GR-5-1.')).toBeInTheDocument();
    expect(pharmacyApi.confirmGoodsReceipt).toHaveBeenCalledWith('5', [
      expect.objectContaining({ unitCost: '11.50', lotNumber: undefined }),
    ], expect.any(String));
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
