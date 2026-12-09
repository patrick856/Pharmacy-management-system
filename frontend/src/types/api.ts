export type UserRole = 'Admin' | 'Pharmacist';

export interface ApiResponse<T> {
  data: T;
  meta?: {
    page: number;
    pageSize: number;
    totalItems: number;
  };
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
  requestId: string;
}

export interface CurrentUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
}

export interface ProductSummary {
  id: string;
  productCode: string;
  barcode?: string | null;
  brandName: string;
  genericName?: string | null;
  strength?: string | null;
  dosageForm?: string | null;
  packSize?: string | null;
  unitOfMeasure: 'pack' | 'piece' | 'mL' | 'g';
  manufacturer?: string | null;
  category: 'medicine' | 'medical_supply' | 'personal_care';
  prescriptionClass: 'prescription_only' | 'OTC' | 'not_applicable';
  salePrice: string;
  currencyCode: 'EGP';
  isActive: boolean;
  saleableQuantity: string;
  availability: 'in_stock' | 'out_of_stock' | 'blocked_stock_only' | 'inactive';
  aliases: string[];
  searchMatchType?: 'exact' | 'prefix' | 'successor' | 'partial' | null;
}

export interface ProductSearchResponse {
  items: ProductSummary[];
  mode: string;
  avlComparisons?: number | null;
  avlPrefixChecks?: number | null;
  avlTreeHeight?: number | null;
  avlIndexedKeys?: number | null;
}

export interface Batch {
  id: string;
  productId: string;
  productName: string;
  unitOfMeasure: string;
  supplierId?: string | null;
  supplierName?: string | null;
  lotNumber: string;
  receivedDate: string;
  expiryDate?: string | null;
  quantityReceived: string;
  quantityAvailable: string;
  unitCost?: string | null;
  status: 'available' | 'quarantined' | 'recalled' | 'expired' | 'depleted';
  isSaleable: boolean;
  releaseRequested: boolean;
  releaseRequestReason?: string | null;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  batchId: string;
  actorName: string;
  movementType: string;
  quantityDelta: string;
  reason?: string | null;
  occurredAt: string;
  sourceType?: string | null;
  sourceId?: string | null;
}

export interface Supplier {
  id: string;
  supplierName: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  productId: string;
  productName: string;
  unitOfMeasure: string;
  quantityOrdered: string;
  quantityReceived: string;
  quantityRemaining: string;
  expectedUnitCost: string;
  lineStatus: string;
}

export interface PurchaseOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  orderStatus: 'draft' | 'submitted' | 'partially_received' | 'received' | 'cancelled';
  orderedAt: string;
  expectedDeliveryDate?: string | null;
  reference?: string | null;
  notes?: string | null;
  lines: PurchaseOrderLine[];
}

export interface BatchAllocationSummary {
  batchId: string;
  lotNumber: string;
  expiryDate?: string | null;
  quantityAllocated: string;
}

export interface SaleLine {
  id: string;
  productId: string;
  descriptionSnapshot: string;
  quantity: string;
  unitPriceSnapshot: string;
  lineTotal: string;
  allocations: BatchAllocationSummary[];
}

export interface Sale {
  id: string;
  processedByName: string;
  saleStatus: 'completed' | 'partially_refunded' | 'refunded' | 'voided';
  createdAt: string;
  subtotal: string;
  grandTotal: string;
  currencyCode: 'EGP';
  paymentMethod: 'cash' | 'card';
  paymentStatus: 'completed' | 'reversed';
  lines: SaleLine[];
  returns: Array<{
    id: string;
    reason: string;
    returnStatus: string;
    processedAt: string;
  }>;
}

export interface PrescriptionLine {
  id: string;
  productId?: string | null;
  prescribedItemText: string;
  directionsText: string;
  quantityPrescribed: string;
  quantityDispensed: string;
  quantityRemaining: string;
  lineStatus: string;
}

export interface PrescriptionDetail {
  id: string;
  patientName: string;
  patientDateOfBirth?: string | null;
  prescriberName?: string | null;
  issueDate?: string | null;
  source: 'paper' | 'manual_entry' | 'other';
  prescriptionStatus: string;
  createdAt: string;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  flags: string[];
  lines: PrescriptionLine[];
  dispenses: Array<{
    id: string;
    dispensedByName: string;
    dispenseStatus: string;
    dispensedAt: string;
    notes?: string | null;
  }>;
}

export interface PrescriptionAggregateQueue {
  totalCount: number;
  countsByStatus: Record<string, number>;
}

export interface UserAccountDto {
  id: string;
  username: string;
  fullName: string;
  email?: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDto {
  id: string;
  actorUserId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  occurredAt: string;
  details?: string | null;
}

export interface InventoryLowStockItem {
  productId: string;
  brandName: string;
  unitOfMeasure: string;
  saleableQuantity: string;
}

export interface InventoryNearExpiryItem {
  batchId: string;
  productName: string;
  lotNumber: string;
  expiryDate: string;
  quantityAvailable: string;
}

export interface InventoryBlockedItem {
  batchId: string;
  productName: string;
  lotNumber: string;
  status: string;
  expiryDate?: string | null;
  quantityAvailable: string;
  releaseRequested: boolean;
}

export interface AdminDashboard {
  saleCount: number;
  grossSales: string;
  totalRefunds: string;
  netSales: string;
  dailyNetSales: { date: string; netSales: string }[];
  ordersByStatus: Record<string, number>;
  receivedValue: string;
}

export interface PharmacistDashboard {
  inventory: Pick<InventoryReport, 'generatedAt' | 'lowStockCount' | 'nearExpiryCount' | 'blockedCount'>;
  prescriptionsInQueue: PrescriptionAggregateQueue;
}

export interface InventoryReport {
  generatedAt: string;
  currencyCode: string;
  saleableValuation: string;
  lowStockCount: number;
  nearExpiryCount: number;
  blockedCount: number;
  lowStock: InventoryLowStockItem[];
  nearExpiry: InventoryNearExpiryItem[];
  blocked: InventoryBlockedItem[];
}

export interface PurchasingOrderLineReport {
  brandName: string;
  quantityOrdered: number | string;
  expectedUnitCost: number | string;
  lineStatus: string;
}

export interface PurchasingReceiptLineReport {
  brandName: string;
  lotNumber: string;
  expiryDate?: string | null;
  unitCost: number | string;
  quantityReceived: number | string;
  discrepancyReason?: string | null;
}

export interface PurchasingReceiptReport {
  goodsReceiptId: number | string;
  receivedAt: string;
  receivedBy: string;
  supplierDocumentReference?: string | null;
  status: string;
  lines: PurchasingReceiptLineReport[];
}

export interface PurchasingOrderReport {
  purchaseOrderId: number | string;
  supplierName: string;
  orderStatus: string;
  orderedAt: string;
  orderedBy: string;
  expectedDeliveryDate?: string | null;
  reference?: string | null;
  notes?: string | null;
  lines: PurchasingOrderLineReport[];
  receipts: PurchasingReceiptReport[];
}

export interface PurchasingReport {
  generatedAt: string;
  currencyCode: string;
  orders?: PurchasingOrderReport[] | null;
  totalOrders: number;
  countsByStatus: Record<string, number>;
  estimatedOrderValue: string;
}

export interface SalesLineReport {
  saleLineId: number | string;
  product: string;
  quantity: number | string;
  unitPrice: number | string;
  lineTotal: number | string;
}

export interface SalesReturnLineReport {
  saleLineId: number | string;
  quantityReturned: number | string;
  refundAmount: number | string;
  stockDisposition: string;
}

export interface SalesReturnReport {
  customerReturnId: number | string;
  processedAt: string;
  reason: string;
  returnStatus: string;
  lines: SalesReturnLineReport[];
}

export interface SalesItemReport {
  saleId: number | string;
  createdAt: string;
  saleStatus: string;
  processedBy: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number | string;
  grandTotal: number | string;
  lines: SalesLineReport[];
  returns: SalesReturnReport[];
}

export interface SalesReport {
  generatedAt: string;
  currencyCode: string;
  sales?: SalesItemReport[] | null;
  saleCount: number;
  grossSales: string;
  totalRefunds: string;
  netSales: string;
  totalsByPaymentMethod: Record<string, string>;
}
