import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLogsPage } from '../pages/AuditLogsPage';
import { BatchesPage } from '../pages/BatchesPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PrescriptionsPage } from '../pages/PrescriptionsPage';
import { SalesPage } from '../pages/SalesPage';
import { SuppliersPage } from '../pages/SuppliersPage';
import { UsersPage } from '../pages/UsersPage';
import { pharmacyApi } from '../services/pharmacyApi';
import type { CurrentUser } from '../types/api';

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
    listSuppliers: vi.fn(),
    listProducts: vi.fn(),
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
    expect(screen.getByText('5000.00 EGP')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Audit Log' }).length).toBeGreaterThan(0);

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Pharmacist Dashboard')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Checkout (POS)' })).toBeInTheDocument();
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

  it('enforces Admin aggregate view vs Pharmacist full queue on PrescriptionsPage', async () => {
    vi.mocked(pharmacyApi.getPrescriptionQueue).mockResolvedValue({
      data: { totalCount: 4, countsByStatus: { pending_review: 3, ready: 1 } },
    });

    const { rerender } = render(
      <MemoryRouter>
        <PrescriptionsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Prescription Work Queue (Aggregate Only)')).toBeInTheDocument();

    mockUser = { id: '2', username: 'sara', fullName: 'Dr. Sara', role: 'Pharmacist' };
    vi.mocked(pharmacyApi.getPrescriptionQueue).mockResolvedValue({
      data: [
        {
          id: '7',
          patientName: 'Fictional Patient',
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

    rerender(
      <MemoryRouter>
        <PrescriptionsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Fictional Patient')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Correct details' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Correct Prescription #7')).toBeInTheDocument();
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
