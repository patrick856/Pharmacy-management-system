import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from '../pages/DashboardPage';
import { ReportDetailPage } from '../pages/ReportDetailPage';
import { ReportsPage } from '../pages/ReportsPage';
import { pharmacyApi } from '../services/pharmacyApi';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: '1', username: 'admin', fullName: 'Dr. Admin', role: 'Admin' },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('../services/pharmacyApi', () => ({
  pharmacyApi: {
    getInventoryReport: vi.fn(),
    getAdminDashboard: vi.fn(),
    approveRelease: vi.fn(),
    getSalesReport: vi.fn(),
    getPurchasingReport: vi.fn(),
    getPrescriptionWorkQueueReport: vi.fn(),
  },
}));

const mockInventory = {
  generatedAt: '2026-12-08T16:13:00Z',
  currencyCode: 'EGP',
  saleableValuation: '10508.00',
  lowStockCount: 3,
  nearExpiryCount: 2,
  blockedCount: 1,
  lowStock: [
    { productId: '5', brandName: 'Brufen', unitOfMeasure: 'pack', saleableQuantity: '2.000' },
    { productId: '6', brandName: 'Sterile Gauze Pads', unitOfMeasure: 'pack', saleableQuantity: '0.000' },
    { productId: '7', brandName: 'Gentle Hydrating Cleanser', unitOfMeasure: 'piece', saleableQuantity: '4.000' },
  ],
  nearExpiry: [
    { batchId: '10', productName: 'Panadol Extra', lotNumber: 'LOT-PE1', expiryDate: '2027-01-10', quantityAvailable: '8.000' },
    { batchId: '11', productName: 'Controloc', lotNumber: 'LOT-CT2', expiryDate: '2027-01-20', quantityAvailable: '5.000' },
  ],
  blocked: [
    { batchId: '12', productName: 'Panadol Advance', lotNumber: 'LOT-PA9', status: 'quarantined', expiryDate: '2027-06-01', quantityAvailable: '12.000', releaseRequested: false },
  ],
};

const mockSales = {
  generatedAt: '2026-12-08T16:13:00Z',
  currencyCode: 'EGP',
  saleCount: 2,
  grossSales: '450.00',
  totalRefunds: '50.00',
  netSales: '400.00',
  totalsByPaymentMethod: { cash: '300.00', card: '150.00' },
  sales: [
    {
      saleId: 101,
      createdAt: '2026-12-08T12:00:00Z',
      saleStatus: 'partially_refunded',
      processedBy: 'Dr. Sara',
      paymentMethod: 'cash',
      paymentStatus: 'completed',
      subtotal: 300,
      grandTotal: 300,
      lines: [
        { saleLineId: 1, product: 'Panadol Extra', quantity: 3, unitPrice: 100, lineTotal: 300 },
      ],
      returns: [
        {
          customerReturnId: 9,
          processedAt: '2026-12-08T13:00:00Z',
          reason: 'Damaged pack',
          returnStatus: 'completed',
          lines: [
            { saleLineId: 1, quantityReturned: 1, refundAmount: 50, stockDisposition: 'quarantine' },
          ],
        },
      ],
    },
  ],
};

const mockPurchasing = {
  generatedAt: '2026-12-08T16:13:00Z',
  currencyCode: 'EGP',
  totalOrders: 1,
  countsByStatus: { partially_received: 1 },
  estimatedOrderValue: '1200.00',
  orders: [
    {
      purchaseOrderId: 44,
      supplierName: 'Cairo Pharma Dist',
      orderStatus: 'partially_received',
      orderedAt: '2026-12-05T09:00:00Z',
      orderedBy: 'Dr. Admin',
      expectedDeliveryDate: '2026-12-10',
      reference: 'REF-44',
      notes: 'Urgent restock',
      lines: [
        { brandName: 'Brufen', quantityOrdered: 20, expectedUnitCost: 60, lineStatus: 'partially_received' },
      ],
      receipts: [
        {
          goodsReceiptId: 7,
          receivedAt: '2026-12-06T11:00:00Z',
          receivedBy: 'Dr. Admin',
          supplierDocumentReference: 'INV-77',
          status: 'confirmed',
          lines: [
            { brandName: 'Brufen', lotNumber: 'LOT-BR1', expiryDate: '2028-04-01', unitCost: 60, quantityReceived: 10, discrepancyReason: 'Short shipped' },
          ],
        },
      ],
    },
  ],
};

const mockRxQueue = {
  totalCount: 5,
  countsByStatus: { pending_review: 3, ready: 2 },
};

describe('Reports UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(pharmacyApi.getInventoryReport).mockResolvedValue({ data: mockInventory });
    vi.mocked(pharmacyApi.getAdminDashboard).mockResolvedValue({
      data: { ...mockSales, dailyNetSales: [], ordersByStatus: {}, receivedValue: '0.00' },
    });
    vi.mocked(pharmacyApi.getSalesReport).mockResolvedValue({ data: mockSales });
    vi.mocked(pharmacyApi.getPurchasingReport).mockResolvedValue({ data: mockPurchasing });
    vi.mocked(pharmacyApi.getPrescriptionWorkQueueReport).mockResolvedValue({ data: mockRxQueue });
  });

  it('renders the ReportsPage hub cards with formatted KPIs', async () => {
    render(
      <MemoryRouter initialEntries={['/reports']}>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Operational Reports')).toBeInTheDocument();
    expect(await screen.findByText('10508.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('400.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('1200.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View full report' })).toHaveLength(4);
  });

  it('renders Inventory Report tables, status badges, and filters', async () => {
    render(
      <MemoryRouter initialEntries={['/reports/inventory']}>
        <Routes>
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('10508.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('Sterile Gauze Pads')).toBeInTheDocument();
    expect(screen.getByText('Panadol Extra')).toBeInTheDocument();
    expect(screen.getByText('Panadol Advance')).toBeInTheDocument();
    expect(screen.getByText('Quarantined (blocked)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter inventory report'), {
      target: { value: 'Controloc' },
    });
    expect(screen.getByText('Controloc')).toBeInTheDocument();
    expect(screen.queryByText('Sterile Gauze Pads')).not.toBeInTheDocument();
  });

  it('opens the matching inventory tab from a dashboard card', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const blocked = await screen.findByRole('link', { name: /Blocked \/ Quarantined/ });
    expect(screen.getByRole('link', { name: /Low Stock Items/ })).toHaveAttribute('href', '/reports/inventory?section=low-stock');
    expect(screen.getByRole('link', { name: /Near-Expiry Batches/ })).toHaveAttribute('href', '/reports/inventory?section=near-expiry');
    expect(screen.getByRole('link', { name: /Saleable Valuation/ })).toHaveAttribute('href', '/reports/inventory#saleable-valuation');
    expect(screen.getByRole('link', { name: /Net Sales/ })).toHaveAttribute('href', '/reports/sales#net-sales');
    fireEvent.click(blocked);

    expect(await screen.findByRole('tab', { name: /^Blocked/, selected: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Blocked & Expired Lots' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Low Stock Products' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /^Low Stock/ }));
    expect(screen.getByRole('tab', { name: /^Low Stock/, selected: true })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Low Stock Products' })).toBeInTheDocument();
  });

  it('renders Sales Report with expandable line items and returns', async () => {
    render(
      <MemoryRouter initialEntries={['/reports/sales']}>
        <Routes>
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('400.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('#101')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    await waitFor(() => {
      expect(screen.getByText('Panadol Extra')).toBeInTheDocument();
      expect(screen.getByText(/Damaged pack/)).toBeInTheDocument();
    });
  });

  it('lets admins approve existing requests and release eligible batches in Inventory Report', async () => {
    const direct = { ...mockInventory.blocked[0], expiryDate: '2099-01-01' };
    const requested = { ...direct, batchId: '13', lotNumber: 'LOT-REQUESTED', releaseRequested: true };
    const expired = { ...requested, batchId: '14', lotNumber: 'LOT-EXPIRED', expiryDate: '2000-01-01' };
    const report = { ...mockInventory, blockedCount: 3, blocked: [direct, requested, expired] };
    vi.mocked(pharmacyApi.getInventoryReport)
      .mockResolvedValueOnce({ data: report })
      .mockResolvedValueOnce({ data: { ...report, blockedCount: 2, blocked: [direct, expired] } });
    vi.mocked(pharmacyApi.approveRelease).mockResolvedValue({
      data: { id: '13', productId: '6', productName: requested.productName, lotNumber: requested.lotNumber,
        unitOfMeasure: 'pack', receivedDate: '2026-12-01', quantityReceived: '12', quantityAvailable: '12',
        status: 'available', isSaleable: true, releaseRequested: false, createdAt: '2026-12-01T10:00:00Z' },
    });

    render(
      <MemoryRouter initialEntries={['/reports/inventory']}>
        <Routes>
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Release Batch' })).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /LOT-EXPIRED/ })).queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve Release' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Approve Batch Release' }));
    expect(dialog.getByRole('textbox', { name: 'Audit reason (optional)' })).not.toBeRequired();
    fireEvent.click(dialog.getByRole('button', { name: 'Approve Release' }));

    expect(pharmacyApi.approveRelease).toHaveBeenCalledWith('13', undefined);
    await waitFor(() => expect(screen.queryByText('LOT-REQUESTED')).not.toBeInTheDocument());
  });

  it('renders Purchasing Report for a supplier with expandable PO lines and receipts', async () => {
    render(
      <MemoryRouter initialEntries={['/reports/purchasing?supplierId=12']}>
        <Routes>
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Purchase log for supplier #12')).toBeInTheDocument();
    expect(screen.getByText('Cairo Pharma Dist')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    await waitFor(() => {
      expect(screen.getByText('Urgent restock')).toBeInTheDocument();
      expect(screen.getByText('LOT-BR1')).toBeInTheDocument();
      expect(screen.getByText(/Short shipped/)).toBeInTheDocument();
    });
  });

  it('renders Prescription Work Queue Report with aggregate privacy banner and counts', async () => {
    render(
      <MemoryRouter initialEntries={['/reports/prescription-work-queue']}>
        <Routes>
          <Route path="/reports/:kind" element={<ReportDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/aggregate prescription workflow counts only/i)).toBeInTheDocument();
    expect(screen.getByText('Pending review')).toBeInTheDocument();
    expect(screen.getByText('60.0%')).toBeInTheDocument();
  });
});
