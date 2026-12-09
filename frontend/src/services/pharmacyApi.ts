import { apiFetch } from './apiClient';
import type {
  AdminDashboard,
  AuditLogDto,
  Batch,
  CurrentUser,
  InventoryReport,
  PharmacistDashboard,
  PrescriptionAggregateQueue,
  PrescriptionDetail,
  ProductSearchResponse,
  ProductSummary,
  PurchaseOrder,
  PurchasingReport,
  Sale,
  SalesReport,
  StockMovement,
  Supplier,
  UserAccountDto,
} from '../types/api';

export const pharmacyApi = {
  // Auth
  login: (username: string, password: string) =>
    apiFetch<{ user: CurrentUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => apiFetch<void>('/auth/logout', { method: 'POST' }),
  me: () => apiFetch<CurrentUser>('/auth/me'),

  // Products & Search
  searchProducts: (q: string, mode: 'exact' | 'barcode' | 'partial', category = '', activeOnly = true, pageSize?: number) => {
    const params = new URLSearchParams({ q, mode, activeOnly: String(activeOnly) });
    if (category) params.set('category', category);
    if (pageSize !== undefined) params.set('pageSize', String(pageSize));
    return apiFetch<ProductSearchResponse>(`/products/search?${params.toString()}`);
  },
  listProducts: (category = '', page = 1, pageSize = 50) => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), activeOnly: 'true' });
    if (category) params.set('category', category);
    return apiFetch<ProductSummary[]>(`/products?${params.toString()}`);
  },
  getProduct: (id: string) => apiFetch<ProductSummary>(`/products/${id}`),
  createProduct: (payload: Record<string, unknown>) =>
    apiFetch<ProductSummary>('/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (id: string, payload: Record<string, unknown>) =>
    apiFetch<ProductSummary>(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deactivateProduct: (id: string) =>
    apiFetch<ProductSummary>(`/products/${id}/deactivate`, { method: 'POST' }),
  quarantineProductStock: (id: string, reason: string) =>
    apiFetch<ProductSummary>(`/products/${id}/quarantine-stock`, { method: 'POST', body: JSON.stringify({ reason }) }),
  avlDemo: (datasetSize = 1000) =>
    apiFetch<{
      liveIndex: { keyCount: number; treeHeight: number; isBalanced: boolean };
      benchmarkRuns: Array<{
        inputOrder: string;
        datasetSize: number;
        treeHeight: number;
        isBalanced: boolean;
        averageComparisons: number;
        maxComparisons: number;
      }>;
    }>(`/products/avl-demo?datasetSize=${datasetSize}`),

  // Batches & Stock
  listBatches: (status = '', lot = '') => {
    const params = new URLSearchParams({ pageSize: '100' });
    if (status) params.set('status', status);
    if (lot) params.set('lot', lot);
    return apiFetch<Batch[]>(`/batches?${params.toString()}`);
  },
  getBatchMovements: (batchId: string) => apiFetch<StockMovement[]>(`/batches/${batchId}/movements`),
  recordAdjustment: (payload: Record<string, unknown>) =>
    apiFetch<StockMovement>('/stock-adjustments', { method: 'POST', body: JSON.stringify(payload) }),
  quarantineBatch: (batchId: string, reason: string) =>
    apiFetch<Batch>(`/batches/${batchId}/quarantine`, { method: 'POST', body: JSON.stringify({ reason }) }),
  approveRelease: (batchId: string, reason?: string) =>
    apiFetch<Batch>(`/batches/${batchId}/approve-release`, { method: 'POST', body: JSON.stringify({ reason }) }),
  rejectRelease: (batchId: string, reason: string) =>
    apiFetch<Batch>(`/batches/${batchId}/reject-release`, { method: 'POST', body: JSON.stringify({ reason }) }),
  createSupplierReturn: (payload: Record<string, unknown>) =>
    apiFetch<unknown>('/supplier-returns', { method: 'POST', body: JSON.stringify(payload) }),

  // Suppliers & Purchasing
  listSuppliers: ({ activeOnly = false } = {}) =>
    apiFetch<Supplier[]>(activeOnly ? '/suppliers?activeOnly=true' : '/suppliers', { cache: 'no-store' }),
  createSupplier: (payload: Record<string, unknown>) =>
    apiFetch<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  updateSupplier: (id: string, payload: Record<string, unknown>) =>
    apiFetch<Supplier>(`/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  listPurchaseOrders: (status = '', supplierId = '', page = 1) => {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.set('status', status);
    if (supplierId) params.set('supplierId', supplierId);
    return apiFetch<PurchaseOrder[]>(`/purchase-orders?${params.toString()}`);
  },
  getPurchaseOrder: (id: string) => apiFetch<PurchaseOrder>(`/purchase-orders/${id}`),
  createPurchaseOrder: (payload: Record<string, unknown>) =>
    apiFetch<PurchaseOrder>('/purchase-orders', { method: 'POST', body: JSON.stringify(payload) }),
  updatePurchaseOrder: (id: string, payload: Record<string, unknown>) =>
    apiFetch<PurchaseOrder>(`/purchase-orders/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  submitPurchaseOrder: (id: string) =>
    apiFetch<PurchaseOrder>(`/purchase-orders/${id}/submit`, { method: 'POST' }),
  cancelPurchaseOrder: (id: string, reason: string) =>
    apiFetch<PurchaseOrder>(`/purchase-orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  createGoodsReceipt: (orderId: string, supplierDocumentReference: string) =>
    apiFetch<{ id: string }>(`/purchase-orders/${orderId}/receipts`, {
      method: 'POST',
      body: JSON.stringify({ supplierDocumentReference }),
    }),
  confirmGoodsReceipt: (receiptId: string, lines: unknown[], idempotencyKey: string) =>
    apiFetch<{ lines: { lotNumber: string }[] }>(`/goods-receipts/${receiptId}/confirm`, {
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify({ lines }),
    }),

  // Sales & Returns
  checkout: (payload: { customerId: null; lines: Array<{ productId: string; quantity: string }>; paymentMethod: 'cash' | 'card' }, idempotencyKey: string) =>
    apiFetch<Sale>('/sales/checkout', {
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify(payload),
    }),
  listSales: () => apiFetch<Sale[]>('/sales'),
  getSale: (id: string) => apiFetch<Sale>(`/sales/${id}`),
  createCustomerReturn: (saleId: string, payload: Record<string, unknown>) =>
    apiFetch<unknown>(`/sales/${saleId}/returns`, { method: 'POST', body: JSON.stringify(payload) }),
  voidSale: (saleId: string, reason: string) =>
    apiFetch<Sale>(`/sales/${saleId}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),

  // Prescriptions
  getPrescriptionQueue: (status: string, page: number, search: string) => {
    const params = new URLSearchParams({ status, page: String(page) });
    if (search.trim()) params.set('q', search.trim());
    return apiFetch<PrescriptionDetail[]>(`/prescriptions/queue?${params.toString()}`);
  },
  createPrescription: (payload: Record<string, unknown>) =>
    apiFetch<PrescriptionDetail>('/prescriptions', { method: 'POST', body: JSON.stringify(payload) }),
  updatePrescription: (id: string, payload: Record<string, unknown>) =>
    apiFetch<PrescriptionDetail>(`/prescriptions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  getPrescription: (id: string) => apiFetch<PrescriptionDetail>(`/prescriptions/${id}`),
  reviewPrescription: (id: string, outcome: string, note: string) =>
    apiFetch<PrescriptionDetail>(`/prescriptions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ outcome, note }),
    }),
  dispensePrescription: (id: string, payload: Record<string, unknown>, idempotencyKey: string) =>
    apiFetch<PrescriptionDetail>(`/prescriptions/${id}/dispenses`, {
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify(payload),
    }),
  cancelPrescription: (id: string, reason: string) =>
    apiFetch<PrescriptionDetail>(`/prescriptions/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  // Reports & Admin
  getAdminDashboard: () => apiFetch<AdminDashboard>('/dashboard/admin'),
  getPharmacistDashboard: () => apiFetch<PharmacistDashboard>('/dashboard/pharmacist'),
  getInventoryReport: () => apiFetch<InventoryReport>('/reports/inventory'),
  getPurchasingReport: (from = '', to = '', options: { details?: boolean; supplierId?: string } = {}) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (options.details) params.set('details', 'true');
    if (options.supplierId) params.set('supplierId', options.supplierId);
    const query = params.toString();
    return apiFetch<PurchasingReport>(`/reports/purchasing${query ? `?${query}` : ''}`);
  },
  getSalesReport: (from = '', to = '', options: { details?: boolean } = {}) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (options.details) params.set('details', 'true');
    const query = params.toString();
    return apiFetch<SalesReport>(`/reports/sales${query ? `?${query}` : ''}`);
  },
  getPrescriptionWorkQueueReport: () => apiFetch<PrescriptionAggregateQueue>('/reports/prescription-work-queue'),
  listUsers: () => apiFetch<UserAccountDto[]>('/users'),
  createUser: (payload: Record<string, unknown>) =>
    apiFetch<UserAccountDto>('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: Record<string, unknown>) =>
    apiFetch<UserAccountDto>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  resetUserPassword: (id: string, newPassword: string) =>
    apiFetch<void>(`/users/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ newPassword }) }),
  listAuditLogs: (filters: { action?: string; targetType?: string; actorUserId?: string; from?: string; to?: string } = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    const query = params.toString();
    return apiFetch<AuditLogDto[]>(`/audit-logs${query ? `?${query}` : ''}`);
  },
};
