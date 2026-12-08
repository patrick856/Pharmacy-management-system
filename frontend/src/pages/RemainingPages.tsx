import React, { useEffect, useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import type {
  AuditLogDto,
  Batch,
  PrescriptionAggregateQueue,
  PrescriptionDetail,
  PurchaseOrder,
  Sale,
  StockMovement,
  Supplier,
  UserAccountDto,
} from '../types/api';
import { createIdempotencyKey, formatCairoTime, formatEgp } from '../utils/formatters';

// UI-05: Batches & Movements + Quarantine/Release
export function BatchesPage() {
  const { user } = useAuth();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [movements, setMovements] = useState<StockMovement[] | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => pharmacyApi.listBatches().then((r) => setBatches(r.data));
  useEffect(() => { void load(); }, []);

  async function viewMovements(batchId: string) {
    setSelectedBatchId(batchId);
    const res = await pharmacyApi.getBatchMovements(batchId);
    setMovements(res.data);
  }

  async function handleAction(batchId: string, action: 'quarantine' | 'request' | 'approve' | 'reject') {
    const reason = window.prompt('Enter reason (required for audit history):');
    if (!reason) return;
    if (action === 'quarantine') await pharmacyApi.quarantineBatch(batchId, reason);
    if (action === 'request') await pharmacyApi.requestRelease(batchId, reason);
    if (action === 'approve') await pharmacyApi.approveRelease(batchId, reason);
    if (action === 'reject') await pharmacyApi.rejectRelease(batchId, reason);
    setMessage('Batch status updated and audited.');
    await load();
  }

  return (
    <div>
      <h1>Batches & Stock Movements</h1>
      {message && <div className="alert alert-success">{message}</div>}
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th><th>Lot</th><th>Expiry</th><th>Available / Received</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.productName}</strong></td>
                  <td><code>{b.lotNumber}</code></td>
                  <td>{b.expiryDate || 'N/A (non-medicine)'}</td>
                  <td>{b.quantityAvailable} / {b.quantityReceived} {b.unitOfMeasure}</td>
                  <td>
                    <StatusBadge status={b.status} />
                    {b.releaseRequested && <div><small>Release requested: {b.releaseRequestReason}</small></div>}
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn" onClick={() => void viewMovements(b.id)}>Movements</button>
                    {user?.role === 'Inventory' && b.status === 'available' && (
                      <button type="button" className="btn btn-danger" onClick={() => void handleAction(b.id, 'quarantine')}>Quarantine</button>
                    )}
                    {user?.role === 'Inventory' && b.status === 'quarantined' && !b.releaseRequested && (
                      <button type="button" className="btn" onClick={() => void handleAction(b.id, 'request')}>Request Release</button>
                    )}
                    {user?.role === 'Admin' && b.status === 'quarantined' && b.releaseRequested && (
                      <>
                        <button type="button" className="btn btn-primary" onClick={() => void handleAction(b.id, 'approve')}>Approve Release</button>
                        <button type="button" className="btn btn-danger" onClick={() => void handleAction(b.id, 'reject')}>Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {movements && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Movement Ledger — Batch #{selectedBatchId}</h3>
          <table>
            <thead>
              <tr><th>Time (Cairo)</th><th>Type</th><th>Delta</th><th>Actor</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td>{formatCairoTime(m.occurredAt)}</td>
                  <td><code>{m.movementType}</code></td>
                  <td>{m.quantityDelta}</td>
                  <td>{m.actorName}</td>
                  <td>{m.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// UI-09: Stock Count / Adjustment
export function StockAdjustmentPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState('');
  const [countedQuantity, setCountedQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { pharmacyApi.listBatches().then((r) => setBatches(r.data)); }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      const res = await pharmacyApi.recordAdjustment({ batchId, countedQuantity, reason });
      setStatusMsg(`Adjustment recorded (Movement #${res.data.id}, delta: ${res.data.quantityDelta}).`);
      setCountedQuantity('');
      setReason('');
      const refreshed = await pharmacyApi.listBatches();
      setBatches(refreshed.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Adjustment failed.');
    }
  }

  return (
    <div>
      <h1>Stock Count & Adjustment</h1>
      {error && <div className="alert alert-error">{error}</div>}
      {statusMsg && <div className="alert alert-success">{statusMsg}</div>}
      <form className="card" onSubmit={handleSubmit} style={{ maxWidth: 540 }}>
        <div className="field">
          <label htmlFor="adj-batch">Batch</label>
          <select id="adj-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} required>
            <option value="">Select batch...</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.productName} — Lot {b.lotNumber} (Current: {b.quantityAvailable} {b.unitOfMeasure}, {b.status})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="adj-counted">Physically Counted Quantity</label>
          <input id="adj-counted" type="number" step="0.001" min="0" value={countedQuantity} onChange={(e) => setCountedQuantity(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="adj-reason">Reason *</label>
          <textarea id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} required />
        </div>
        <button type="submit" className="btn btn-primary">Confirm Stock Adjustment</button>
      </form>
    </div>
  );
}

// UI-06: Suppliers
export function SuppliersPage() {
  const { user } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const load = () => pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data));
  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await pharmacyApi.createSupplier({ supplierName: name, phone });
    setName(''); setPhone('');
    await load();
  }

  return (
    <div>
      <h1>Suppliers</h1>
      {user?.role === 'Inventory' && (
        <form className="card" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
          <div className="row-actions">
            <input placeholder="Supplier name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button type="submit" className="btn btn-primary">Add Supplier</button>
          </div>
        </form>
      )}
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Status</th></tr></thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.supplierName}</strong></td>
                <td>{s.contactName || '—'}</td>
                <td>{s.phone || '—'}</td>
                <td><StatusBadge status={s.isActive ? 'available' : 'inactive'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// UI-07 & UI-08: Purchase Orders & Goods Receiving
export function PurchaseOrdersPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => pharmacyApi.listPurchaseOrders().then((r) => setOrders(r.data));
  useEffect(() => { void load(); }, []);

  async function receiveAll(po: PurchaseOrder) {
    const lot = window.prompt('Enter Lot Number for received goods:');
    if (!lot) return;
    const expiry = window.prompt('Enter Expiry Date (YYYY-MM-DD, leave blank for non-medicine):') || null;
    const draft = await pharmacyApi.createGoodsReceipt(po.id, `INV-${Date.now()}`);
    const today = new Date().toISOString().slice(0, 10);
    await pharmacyApi.confirmGoodsReceipt(
      draft.data.id,
      po.lines.filter((l) => Number(l.quantityRemaining) > 0).map((l) => ({
        purchaseOrderLineId: l.id,
        productId: l.productId,
        lotNumber: lot,
        receivedDate: today,
        expiryDate: expiry,
        quantityReceived: l.quantityRemaining,
        unitCost: l.expectedUnitCost,
      })),
      createIdempotencyKey()
    );
    setMsg(`Goods receipt confirmed for PO #${po.id}.`);
    await load();
  }

  return (
    <div>
      <h1>Purchase Orders & Goods Receiving</h1>
      {msg && <div className="alert alert-success">{msg}</div>}
      <div className="card">
        <table>
          <thead><tr><th>PO #</th><th>Supplier</th><th>Status</th><th>Lines</th><th>Actions</th></tr></thead>
          <tbody>
            {orders.map((po) => (
              <tr key={po.id}>
                <td>#{po.id} <br /><small>{po.reference || ''}</small></td>
                <td>{po.supplierName}</td>
                <td><StatusBadge status={po.orderStatus} /></td>
                <td>
                  {po.lines.map((l) => (
                    <div key={l.id}>{l.productName}: ordered {l.quantityOrdered}, received {l.quantityReceived}</div>
                  ))}
                </td>
                <td className="row-actions">
                  {user?.role === 'Inventory' && po.orderStatus === 'draft' && (
                    <button type="button" className="btn btn-primary" onClick={async () => { await pharmacyApi.submitPurchaseOrder(po.id); await load(); }}>
                      Submit
                    </button>
                  )}
                  {user?.role === 'Inventory' && (po.orderStatus === 'submitted' || po.orderStatus === 'partially_received') && (
                    <button type="button" className="btn btn-primary" onClick={() => void receiveAll(po)}>
                      Receive Delivery
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// UI-11: Sales & Returns
export function SalesPage() {
  const { user } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => pharmacyApi.listSales().then((r) => setSales(r.data));
  useEffect(() => { void load(); }, []);

  async function handleVoid(saleId: string) {
    const reason = window.prompt('Reason for voiding this sale:');
    if (!reason) return;
    await pharmacyApi.voidSale(saleId, reason);
    setMsg(`Sale #${saleId} voided and stock returned to quarantine.`);
    await load();
  }

  return (
    <div>
      <h1>Sales & Customer Returns</h1>
      {msg && <div className="alert alert-success">{msg}</div>}
      <div className="card">
        <table>
          <thead><tr><th>Sale #</th><th>Time (Cairo)</th><th>Processed By</th><th>Payment</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>#{s.id}</td>
                <td>{formatCairoTime(s.createdAt)}</td>
                <td>{s.processedByName}</td>
                <td>{s.paymentMethod}</td>
                <td>{formatEgp(s.grandTotal)}</td>
                <td><StatusBadge status={s.saleStatus} /></td>
                <td>
                  {user?.role === 'Pharmacist' && s.saleStatus === 'completed' && (
                    <button type="button" className="btn btn-danger" onClick={() => void handleVoid(s.id)}>Void</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// UI-12 & UI-13: Prescription Queue (Admin aggregate vs Pharmacist full detail)
export function PrescriptionsPage() {
  const { user } = useAuth();
  const [queue, setQueue] = useState<PrescriptionDetail[] | PrescriptionAggregateQueue | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => pharmacyApi.getPrescriptionQueue().then((r) => setQueue(r.data));
  useEffect(() => { void load(); }, []);

  if (user?.role === 'Admin' && queue && !Array.isArray(queue)) {
    return (
      <div>
        <h1>Prescription Work Queue (Aggregate Only)</h1>
        <div className="alert alert-info">
          Privacy policy: Admin accounts view non-identifying aggregate counts only. No patient-specific prescription details are exposed.
        </div>
        <div className="card">
          <p><strong>Total Prescriptions:</strong> {queue.totalCount}</p>
          <ul>
            {Object.entries(queue.countsByStatus).map(([status, count]) => (
              <li key={status}><StatusBadge status={status} /> — <strong>{count}</strong></li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const list = Array.isArray(queue) ? queue : [];

  async function review(rxId: string, outcome: string) {
    const note = window.prompt('Review note (optional):') ?? '';
    await pharmacyApi.reviewPrescription(rxId, outcome, note);
    setMsg(`Prescription #${rxId} marked ${outcome}.`);
    await load();
  }

  async function dispense(rx: PrescriptionDetail) {
    const line = rx.lines.find((l) => Number(l.quantityRemaining) > 0 && l.productId);
    if (!line || !line.productId) return;
    const qty = window.prompt(`Quantity to dispense (remaining ${line.quantityRemaining}):`, line.quantityRemaining);
    if (!qty) return;
    await pharmacyApi.dispensePrescription(
      rx.id,
      { notes: 'Dispensed via FEFO', lines: [{ prescriptionLineId: line.id, productId: line.productId, quantityDispensed: qty }] },
      createIdempotencyKey()
    );
    setMsg(`Dispense recorded for Prescription #${rx.id} using automatic FEFO allocation.`);
    await load();
  }

  return (
    <div>
      <h1>Prescription Queue & Dispensing</h1>
      {msg && <div className="alert alert-success">{msg}</div>}
      <div className="card">
        <table>
          <thead><tr><th>Rx #</th><th>Patient (Fictional)</th><th>Status</th><th>Lines & Directions</th><th>Actions</th></tr></thead>
          <tbody>
            {list.map((rx) => (
              <tr key={rx.id}>
                <td>#{rx.id}</td>
                <td><strong>{rx.patientName}</strong><br /><small>Source: {rx.source}</small></td>
                <td><StatusBadge status={rx.prescriptionStatus} /></td>
                <td>
                  {rx.lines.map((l) => (
                    <div key={l.id}>
                      <strong>{l.prescribedItemText}</strong> — Prescribed: {l.quantityPrescribed}, Dispensed: {l.quantityDispensed}, Remaining: {l.quantityRemaining}
                      <div><small>Directions: {l.directionsText}</small></div>
                    </div>
                  ))}
                </td>
                <td className="row-actions">
                  {rx.prescriptionStatus === 'pending_review' && (
                    <button type="button" className="btn btn-primary" onClick={() => void review(rx.id, 'ready')}>Approve Review</button>
                  )}
                  {(rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed') && (
                    <button type="button" className="btn btn-primary" onClick={() => void dispense(rx)}>Dispense (FEFO)</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// UI-14: Reports (No export in first release)
export function ReportsPage() {
  const { user } = useAuth();
  const [inv, setInv] = useState<Record<string, unknown> | null>(null);
  const [sales, setSales] = useState<Record<string, unknown> | null>(null);
  const [purchasing, setPurchasing] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    pharmacyApi.getInventoryReport().then((r) => setInv(r.data)).catch(() => {});
    if (user?.role === 'Admin' || user?.role === 'Pharmacist') {
      pharmacyApi.getSalesReport().then((r) => setSales(r.data)).catch(() => {});
    }
    if (user?.role === 'Admin' || user?.role === 'Inventory') {
      pharmacyApi.getPurchasingReport().then((r) => setPurchasing(r.data)).catch(() => {});
    }
  }, [user]);

  return (
    <div>
      <h1>Operational Reports</h1>
      <p style={{ color: 'var(--color-text-muted)' }}>On-screen role-filtered reports derived from persisted SQL Server records.</p>
      <div className="grid-cards">
        {inv && (
          <div className="card">
            <h3>Inventory Report</h3>
            <p>Saleable Valuation: <strong>{formatEgp(String(inv.saleableValuation ?? '0.00'))}</strong></p>
            <p>Low Stock: {String(inv.lowStockCount)} | Near Expiry: {String(inv.nearExpiryCount)} | Blocked: {String(inv.blockedCount)}</p>
          </div>
        )}
        {sales && (
          <div className="card">
            <h3>Sales Summary</h3>
            <p>Gross: {formatEgp(String(sales.grossSales ?? '0.00'))}</p>
            <p>Refunds: {formatEgp(String(sales.totalRefunds ?? '0.00'))}</p>
            <p>Net: <strong>{formatEgp(String(sales.netSales ?? '0.00'))}</strong></p>
          </div>
        )}
        {purchasing && (
          <div className="card">
            <h3>Purchasing Summary</h3>
            <p>Total Orders: <strong>{String(purchasing.totalOrders ?? 0)}</strong></p>
            <p>Estimated Value: {formatEgp(String(purchasing.estimatedOrderValue ?? '0.00'))}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// UI-15: User Management (Admin)
export function UsersPage() {
  const [users, setUsers] = useState<UserAccountDto[]>([]);
  const [form, setForm] = useState({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => pharmacyApi.listUsers().then((r) => setUsers(r.data));
  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await pharmacyApi.createUser(form);
    setForm({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
    setMsg('User account created.');
    await load();
  }

  return (
    <div>
      <h1>User & Role Management</h1>
      {msg && <div className="alert alert-success">{msg}</div>}
      <form className="card" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
        <div className="row-actions">
          <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
          <input placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option><option value="Inventory">Inventory</option>
          </select>
          <input type="password" placeholder="Initial password (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button type="submit" className="btn btn-primary">Create User</button>
        </div>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><code>{u.username}</code></td>
                <td>{u.fullName}</td>
                <td>{u.role}</td>
                <td><StatusBadge status={u.isActive ? 'available' : 'inactive'} /></td>
                <td>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => { await pharmacyApi.updateUser(u.id, { isActive: !u.isActive }); await load(); }}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// UI-16: Audit Log (Admin)
export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [actionFilter, setActionFilter] = useState('');

  const load = (filter = '') => pharmacyApi.listAuditLogs(filter).then((r) => setLogs(r.data));
  useEffect(() => { void load(); }, []);

  return (
    <div>
      <h1>Audit Log</h1>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row-actions">
          <input placeholder="Filter by action (e.g. stock.adjusted)" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
          <button type="button" className="btn btn-primary" onClick={() => void load(actionFilter)}>Apply Filter</button>
        </div>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Time (Cairo)</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{formatCairoTime(l.occurredAt)}</td>
                <td>{l.actorName}</td>
                <td><code>{l.action}</code></td>
                <td>{l.targetType} #{l.targetId}</td>
                <td>{l.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
