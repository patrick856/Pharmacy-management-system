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
  ProductSummary,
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
  const [error, setError] = useState<string | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [returnSupplierId, setReturnSupplierId] = useState('');
  const [returnBatchId, setReturnBatchId] = useState('');
  const [returnQuantity, setReturnQuantity] = useState('1');
  const [returnReason, setReturnReason] = useState('');

  const load = () => pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data));
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (user?.role === 'Inventory') pharmacyApi.listBatches().then((r) => setBatches(r.data)).catch((e) => setError(e.message)); }, [user]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await pharmacyApi.createSupplier({ supplierName: name, phone });
      setName(''); setPhone(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create supplier.'); }
  }

  async function handleSupplierReturn(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      await pharmacyApi.createSupplierReturn({ supplierId: returnSupplierId, reason: returnReason, lines: [{ batchId: returnBatchId, quantityReturned: returnQuantity }] });
      setReturnReason(''); setReturnQuantity('1'); setError(null); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Supplier return failed.'); }
  }

  return (
    <div>
      <h1>Suppliers</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {user?.role === 'Inventory' && (
        <form className="card" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
          <div className="row-actions">
            <input placeholder="Supplier name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button type="submit" className="btn btn-primary">Add Supplier</button>
          </div>
        </form>
      )}
      {user?.role === 'Inventory' && <form className="card" onSubmit={handleSupplierReturn} style={{ marginBottom: 16 }}>
        <h2>Record Supplier Return</h2>
        <div className="row-actions">
          <label>Supplier <select value={returnSupplierId} onChange={(e) => setReturnSupplierId(e.target.value)} required><option value="">Select supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplierName}</option>)}</select></label>
          <label>Batch <select value={returnBatchId} onChange={(e) => setReturnBatchId(e.target.value)} required><option value="">Select batch</option>{batches.filter((b) => !returnSupplierId || b.supplierId === returnSupplierId).map((b) => <option key={b.id} value={b.id}>{b.productName}, lot {b.lotNumber}, available {b.quantityAvailable}</option>)}</select></label>
          <label>Quantity <input type="number" min="0.001" step="0.001" value={returnQuantity} onChange={(e) => setReturnQuantity(e.target.value)} required /></label>
          <label>Reason <input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} required /></label>
          <button type="submit" className="btn btn-primary">Record Return</button>
        </div>
      </form>}
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.supplierName}</strong></td>
                <td>{s.contactName || '—'}</td>
                <td>{s.phone || '—'}</td>
                <td><StatusBadge status={s.isActive ? 'available' : 'inactive'} /></td>
                <td>{user?.role === 'Inventory' && <div className="row-actions">
                  <button type="button" className="btn" onClick={async () => {
                    const supplierName = window.prompt('Supplier name:', s.supplierName); if (supplierName === null) return;
                    const contactName = window.prompt('Contact name:', s.contactName ?? ''); if (contactName === null) return;
                    const phoneValue = window.prompt('Phone:', s.phone ?? ''); if (phoneValue === null) return;
                    const email = window.prompt('Email:', s.email ?? ''); if (email === null) return;
                    const address = window.prompt('Address:', s.address ?? ''); if (address === null) return;
                    try { await pharmacyApi.updateSupplier(s.id, { supplierName, contactName, phone: phoneValue, email, address }); await load(); }
                    catch (e) { setError(e instanceof Error ? e.message : 'Could not update supplier.'); }
                  }}>Edit</button>
                  <button type="button" className="btn" onClick={async () => {
                    try { await pharmacyApi.updateSupplier(s.id, { isActive: !s.isActive }); await load(); }
                    catch (e) { setError(e instanceof Error ? e.message : 'Could not update supplier.'); }
                  }}>{s.isActive ? 'Deactivate' : 'Reactivate'}</button>
                </div>}</td>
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
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('0.00');
  const [draftLines, setDraftLines] = useState<Array<{ productId: string; quantityOrdered: string; expectedUnitCost: string }>>([]);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null);
  const [receiveFields, setReceiveFields] = useState<Record<string, { quantity: string; lotNumber: string; expiryDate: string; unitCost: string; discrepancyReason: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => pharmacyApi.listPurchaseOrders().then((r) => setOrders(r.data));
  useEffect(() => {
    void load();
    pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data.filter((s) => s.isActive))).catch((e) => setError(e.message));
    pharmacyApi.listProducts().then((r) => setProducts(r.data.filter((p) => p.isActive))).catch((e) => setError(e.message));
  }, []);

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (editingOrderId) {
        await pharmacyApi.updatePurchaseOrder(editingOrderId, { expectedDeliveryDate, reference: orderReference, notes: orderNotes, lines: draftLines });
        setMsg(`Draft purchase order #${editingOrderId} updated.`);
      } else {
        await pharmacyApi.createPurchaseOrder({ supplierId, expectedDeliveryDate: expectedDeliveryDate || null, reference: orderReference || null, notes: orderNotes || null, lines: draftLines });
        setMsg('Draft purchase order created.');
      }
      setDraftLines([]); setEditingOrderId(null); setExpectedDeliveryDate(''); setOrderReference(''); setOrderNotes('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create purchase order.'); }
  }

  function addOrderLine() {
    if (!productId || Number(quantity) <= 0 || Number(unitCost) < 0) return;
    setDraftLines((lines) => [...lines, { productId, quantityOrdered: quantity, expectedUnitCost: unitCost }]);
    setProductId(''); setQuantity('1'); setUnitCost('0.00');
  }

  async function receive(po: PurchaseOrder) {
    setError(null);
    try {
      const lines = po.lines.flatMap((line) => {
        const f = receiveFields[line.id];
        if (!f || Number(f.quantity) <= 0) return [];
        return [{
          purchaseOrderLineId: line.id,
          productId: line.productId,
          lotNumber: f.lotNumber,
          receivedDate: new Date().toISOString().slice(0, 10),
          expiryDate: f.expiryDate || null,
          quantityReceived: f.quantity,
          unitCost: f.unitCost || line.expectedUnitCost,
          discrepancyReason: f.discrepancyReason || null,
        }];
      });
      if (!lines.length) throw new Error('Enter a received quantity for at least one line.');
      const draft = await pharmacyApi.createGoodsReceipt(po.id, `PO-${po.id}-${Date.now()}`);
      await pharmacyApi.confirmGoodsReceipt(draft.data.id, lines, createIdempotencyKey());
      setMsg(`Receipt confirmed for PO #${po.id}.`);
      setReceivingOrder(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Receipt failed.'); }
  }

  return (
    <div>
      <h1>Purchase Orders & Goods Receiving</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}
      {user?.role === 'Inventory' && (
        <form className="card" onSubmit={createOrder} style={{ marginBottom: 16 }}>
          <h2>Create Draft Purchase Order</h2>
          <div className="row-actions">
            <label>Supplier <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required disabled={Boolean(editingOrderId)}>
              <option value="">Select supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplierName}</option>)}
            </select></label>
            <label>Product <select value={productId} onChange={(e) => {
              setProductId(e.target.value);
              const p = products.find((x) => x.id === e.target.value); if (p) setUnitCost('0.00');
            }}>
              <option value="">Select product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.brandName} {p.strength}</option>)}
            </select></label>
            <label>Quantity <input aria-label="Order quantity" type="number" min="0.001" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
            <label>Expected unit cost <input aria-label="Expected unit cost" type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} /></label>
            <button type="button" className="btn" onClick={addOrderLine}>Add line</button>
          </div>
          <div className="row-actions" style={{ marginTop: 10 }}>
            <label>Expected delivery <input type="date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} /></label>
            <label>Reference <input value={orderReference} onChange={(e) => setOrderReference(e.target.value)} /></label>
            <label>Notes <input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} /></label>
          </div>
          {draftLines.map((line, i) => <p key={`${line.productId}-${i}`}>{products.find((p) => p.id === line.productId)?.brandName} — {line.quantityOrdered} at EGP {line.expectedUnitCost}</p>)}
          {draftLines.length > 0 && <button type="button" className="btn" onClick={() => setDraftLines((old) => old.slice(0, -1))}>Remove last line</button>}
          <button type="submit" className="btn btn-primary" disabled={!supplierId || !draftLines.length}>{editingOrderId ? 'Save Order Changes' : 'Save Draft Order'}</button>
          {editingOrderId && <button type="button" className="btn" onClick={() => { setEditingOrderId(null); setDraftLines([]); }}>Stop Editing</button>}
        </form>
      )}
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
                    <>
                      <button type="button" className="btn" onClick={() => {
                        setEditingOrderId(po.id); setSupplierId(po.supplierId); setExpectedDeliveryDate(po.expectedDeliveryDate ?? '');
                        setOrderReference(po.reference ?? ''); setOrderNotes(po.notes ?? '');
                        setDraftLines(po.lines.map((l) => ({ productId: l.productId, quantityOrdered: l.quantityOrdered, expectedUnitCost: l.expectedUnitCost })));
                      }}>Edit Draft</button>
                      <button type="button" className="btn btn-danger" onClick={async () => {
                        const reason = window.prompt('Reason for cancelling this purchase order:'); if (!reason) return;
                        try { await pharmacyApi.cancelPurchaseOrder(po.id, reason); await load(); }
                        catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.'); }
                      }}>Cancel Order</button>
                      <button type="button" className="btn btn-primary" onClick={async () => { try { await pharmacyApi.submitPurchaseOrder(po.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Submit failed.'); } }}>
                        Submit
                      </button>
                    </>
                  )}
                  {user?.role === 'Inventory' && (po.orderStatus === 'submitted' || po.orderStatus === 'partially_received') && (
                    <button type="button" className="btn btn-primary" onClick={() => {
                      setReceivingOrder(po);
                      setReceiveFields(Object.fromEntries(po.lines.map((l) => [l.id, { quantity: '', lotNumber: '', expiryDate: '', unitCost: l.expectedUnitCost, discrepancyReason: '' }])));
                    }}>
                      Receive Delivery
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {receivingOrder && (
        <form className="card" onSubmit={(e) => { e.preventDefault(); void receive(receivingOrder); }} style={{ marginTop: 16 }}>
          <h2>Receive PO #{receivingOrder.id}</h2>
          <p>Enter only the quantities received in this delivery. Use a discrepancy reason when delivered quantity differs from the order.</p>
          {receivingOrder.lines.filter((l) => Number(l.quantityRemaining) > 0).map((line) => {
            const f = receiveFields[line.id];
            return <div className="card" key={line.id}>
              <strong>{line.productName}</strong> (remaining {line.quantityRemaining} {line.unitOfMeasure})
              <div className="row-actions">
                <label>Received qty <input type="number" min="0" max={line.quantityRemaining} step="0.001" value={f?.quantity ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], quantity: e.target.value } }))} /></label>
                <label>Lot number <input value={f?.lotNumber ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], lotNumber: e.target.value } }))} /></label>
                <label>Expiry date <input type="date" value={f?.expiryDate ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], expiryDate: e.target.value } }))} /></label>
                <label>Unit cost <input type="number" min="0" step="0.01" value={f?.unitCost ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], unitCost: e.target.value } }))} /></label>
                <label>Discrepancy reason <input value={f?.discrepancyReason ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], discrepancyReason: e.target.value } }))} /></label>
              </div>
            </div>;
          })}
          <button className="btn btn-primary" type="submit">Confirm Receipt</button>
          <button className="btn" type="button" onClick={() => setReceivingOrder(null)}>Cancel</button>
        </form>
      )}
    </div>
  );
}

// UI-11: Sales & Returns
export function SalesPage() {
  const { user } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnLineId, setReturnLineId] = useState('');
  const [returnQuantity, setReturnQuantity] = useState('1');
  const [refundAmount, setRefundAmount] = useState('0.00');
  const [returnBatchId, setReturnBatchId] = useState('');
  const [stockDisposition, setStockDisposition] = useState('quarantine');
  const [returnReason, setReturnReason] = useState('');

  const load = () => pharmacyApi.listSales().then((r) => setSales(r.data));
  useEffect(() => { void load(); }, []);

  async function handleVoid(saleId: string) {
    const reason = window.prompt('Reason for voiding this sale:');
    if (!reason) return;
    setError(null);
    try {
      await pharmacyApi.voidSale(saleId, reason);
      setMsg(`Sale #${saleId} voided and stock returned to quarantine.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Void failed.'); }
  }

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnSale || !returnLineId) return;
    setError(null);
    try {
      await pharmacyApi.createCustomerReturn(returnSale.id, {
        reason: returnReason,
        lines: [{ saleLineId: returnLineId, quantityReturned: returnQuantity, refundAmount, stockDisposition, batchId: returnBatchId || null }],
      });
      setMsg(`Return recorded for sale #${returnSale.id}.`);
      setReturnSale(null); setReturnReason(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Return failed.'); }
  }

  return (
    <div>
      <h1>Sales & Customer Returns</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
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
                  {user?.role === 'Pharmacist' && (s.saleStatus === 'completed' || s.saleStatus === 'partially_refunded') && (
                    <div className="row-actions">
                      <button type="button" className="btn" onClick={() => { setReturnSale(s); setReturnLineId(s.lines[0]?.id ?? ''); setReturnBatchId(s.lines[0]?.allocations[0]?.batchId ?? ''); setRefundAmount(s.lines[0]?.unitPriceSnapshot ?? '0.00'); }}>Return / Refund</button>
                      <button type="button" className="btn btn-danger" onClick={() => void handleVoid(s.id)}>Void</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {returnSale && (
        <form className="card" onSubmit={submitReturn} style={{ marginTop: 16, maxWidth: 760 }}>
          <h2>Return / Refund Sale #{returnSale.id}</h2>
          <div className="field"><label htmlFor="return-line">Sale line</label>
            <select id="return-line" value={returnLineId} onChange={(e) => {
              const line = returnSale.lines.find((x) => x.id === e.target.value);
              setReturnLineId(e.target.value); setReturnBatchId(line?.allocations[0]?.batchId ?? ''); setRefundAmount(line?.unitPriceSnapshot ?? '0.00');
            }}>{returnSale.lines.map((l) => <option key={l.id} value={l.id}>{l.descriptionSnapshot} — sold {l.quantity}</option>)}</select>
          </div>
          <div className="field"><label htmlFor="return-qty">Quantity returned</label><input id="return-qty" type="number" min="0.001" step="0.001" value={returnQuantity} onChange={(e) => setReturnQuantity(e.target.value)} required /></div>
          <div className="field"><label htmlFor="return-refund">Refund amount (EGP)</label><input id="return-refund" type="number" min="0" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required /></div>
          <div className="field"><label htmlFor="return-disposition">Returned stock disposition</label><select id="return-disposition" value={stockDisposition} onChange={(e) => setStockDisposition(e.target.value)}>
            <option value="quarantine">Quarantine</option><option value="restock_eligible">Return to saleable stock</option><option value="wastage">Wastage</option><option value="no_stock_return">No stock returned</option>
          </select></div>
          {stockDisposition !== 'no_stock_return' && <div className="field"><label htmlFor="return-batch">Original sale batch</label><select id="return-batch" value={returnBatchId} onChange={(e) => setReturnBatchId(e.target.value)}>
            {(returnSale.lines.find((l) => l.id === returnLineId)?.allocations ?? []).map((a) => <option key={a.batchId} value={a.batchId}>{a.lotNumber} — {a.quantityAllocated} units</option>)}
          </select></div>}
          <div className="field"><label htmlFor="return-reason">Reason</label><textarea id="return-reason" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} required /></div>
          <button className="btn btn-primary" type="submit">Record Return</button>
          <button className="btn" type="button" onClick={() => setReturnSale(null)}>Cancel</button>
        </form>
      )}
    </div>
  );
}

// UI-12 & UI-13: Prescription Queue (Admin aggregate vs Pharmacist full detail)
export function PrescriptionsPage() {
  const { user } = useAuth();
  const [queue, setQueue] = useState<PrescriptionDetail[] | PrescriptionAggregateQueue | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [patientName, setPatientName] = useState('');
  const [source, setSource] = useState<'paper' | 'manual_entry' | 'other'>('paper');
  const [issueDate, setIssueDate] = useState('');
  const [rxLines, setRxLines] = useState([{ productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }]);
  const [products, setProducts] = useState<ProductSummary[]>([]);

  const load = () => pharmacyApi.getPrescriptionQueue().then((r) => setQueue(r.data));
  useEffect(() => {
    void load();
    if (user?.role === 'Pharmacist') pharmacyApi.listProducts().then((r) => setProducts(r.data.filter((p) => p.isActive))).catch((e) => setError(e.message));
  }, [user]);

  async function createPrescription(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      await pharmacyApi.createPrescription({
        patient: { displayName: patientName, dateOfBirth: null },
        source,
        issueDate: issueDate || null,
        lines: rxLines.map((line) => ({ ...line, productId: line.productId || null })),
      });
      setPatientName(''); setRxLines([{ productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }]); setMsg('Prescription added to the review queue.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create prescription.'); }
  }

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
    setError(null);
    try { await pharmacyApi.reviewPrescription(rxId, outcome, note); setMsg(`Prescription #${rxId} marked ${outcome}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Review could not be saved.'); }
  }

  async function dispense(rx: PrescriptionDetail, line: PrescriptionDetail['lines'][number]) {
    if (!line.productId) { setError('Match this prescription line to a catalogue product before dispensing.'); return; }
    const qty = window.prompt(`Quantity to dispense (remaining ${line.quantityRemaining}):`, line.quantityRemaining);
    if (!qty) return;
    setError(null);
    try {
      await pharmacyApi.dispensePrescription(
        rx.id,
        { notes: 'Dispensed via FEFO', lines: [{ prescriptionLineId: line.id, productId: line.productId, quantityDispensed: qty }] },
        createIdempotencyKey()
      );
      setMsg(`Dispense recorded for Prescription #${rx.id} using automatic FEFO allocation.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Dispense failed.'); }
  }

  async function cancelPrescription(rxId: string) {
    const reason = window.prompt('Reason for cancellation:'); if (!reason) return;
    setError(null);
    try { await pharmacyApi.cancelPrescription(rxId, reason); setMsg(`Prescription #${rxId} cancelled.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.'); }
  }

  async function editPrescription(rx: PrescriptionDetail) {
    const issueDateValue = window.prompt('Issue date (YYYY-MM-DD, blank if unknown):', rx.issueDate ?? '');
    if (issueDateValue === null) return;
    const sourceValue = window.prompt('Source: paper, manual_entry, or other', rx.source);
    if (sourceValue === null) return;
    const lines: Array<{ productId: string | null; prescribedItemText: string; directionsText: string; quantityPrescribed: string }> = [];
    for (const line of rx.lines) {
      const item = window.prompt('Prescribed item as written:', line.prescribedItemText);
      if (item === null) return;
      const directions = window.prompt('Directions exactly as written:', line.directionsText);
      if (directions === null) return;
      const quantity = window.prompt('Prescribed quantity:', line.quantityPrescribed);
      if (quantity === null) return;
      lines.push({ productId: line.productId ?? null, prescribedItemText: item, directionsText: directions, quantityPrescribed: quantity });
    }
    setError(null);
    try {
      await pharmacyApi.updatePrescription(rx.id, { issueDate: issueDateValue || null, source: sourceValue, lines });
      setMsg(`Prescription #${rx.id} updated for review.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Prescription update failed.'); }
  }

  return (
    <div>
      <h1>Prescription Queue & Dispensing</h1>
      {user?.role === 'Pharmacist' && <form className="card" onSubmit={createPrescription} style={{ marginBottom: 16 }}>
        <h2>Record Prescription</h2>
        <div className="field"><label htmlFor="rx-patient">Patient name (fictional)</label><input id="rx-patient" value={patientName} onChange={(e) => setPatientName(e.target.value)} required /></div>
        <div className="row-actions">
          <label>Source <select value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="paper">Paper</option><option value="manual_entry">Manual entry</option><option value="other">Other</option></select></label>
          <label>Issue date <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></label>
        </div>
        <h3>Prescription lines</h3>
        {rxLines.map((line, index) => <div className="card" key={index}>
          <div className="row-actions">
            <label>Catalogue product (optional) <select value={line.productId} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, productId: e.target.value } : x))}>
              <option value="">Unmatched / choose later</option>{products.map((p) => <option key={p.id} value={p.id}>{p.brandName} {p.strength}</option>)}
            </select></label>
            <label>Prescribed item as written <input value={line.prescribedItemText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, prescribedItemText: e.target.value } : x))} required /></label>
            <label>Directions exactly as written <input value={line.directionsText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, directionsText: e.target.value } : x))} required /></label>
            <label>Quantity <input type="number" min="0.001" step="0.001" value={line.quantityPrescribed} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, quantityPrescribed: e.target.value } : x))} required /></label>
            {rxLines.length > 1 && <button type="button" className="btn" onClick={() => setRxLines((old) => old.filter((_, i) => i !== index))}>Remove line</button>}
          </div>
        </div>)}
        <button type="button" className="btn" onClick={() => setRxLines((old) => [...old, { productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }])}>Add prescription line</button>
        <button className="btn btn-primary" type="submit">Add to Review Queue</button>
      </form>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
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
                  {rx.flags.map((flag) => <div className="alert alert-warning" key={flag}>{flag}</div>)}
                  {rx.lines.map((l) => (
                    <div key={l.id}>
                      <strong>{l.prescribedItemText}</strong> — Prescribed: {l.quantityPrescribed}, Dispensed: {l.quantityDispensed}, Remaining: {l.quantityRemaining}
                      <div><small>Directions: {l.directionsText}</small></div>
                    </div>
                  ))}
                </td>
                <td className="row-actions">
                  {rx.prescriptionStatus === 'pending_review' && (
                    <>
                      <button type="button" className="btn" onClick={() => void editPrescription(rx)}>Correct details</button>
                      <button type="button" className="btn btn-primary" onClick={() => void review(rx.id, 'ready')}>Mark Ready</button>
                      <button type="button" className="btn" onClick={() => void review(rx.id, 'awaiting_clarification')}>Needs Clarification</button>
                      <button type="button" className="btn" onClick={() => void review(rx.id, 'awaiting_stock')}>Awaiting Stock</button>
                    </>
                  )}
                  {(rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed') && (
                    rx.lines.filter((line) => Number(line.quantityRemaining) > 0).map((line) => <button key={line.id} type="button" className="btn btn-primary" onClick={() => void dispense(rx, line)}>Dispense {line.prescribedItemText} (FEFO)</button>)
                  )}
                  {rx.prescriptionStatus !== 'dispensed' && rx.prescriptionStatus !== 'cancelled' && <button type="button" className="btn btn-danger" onClick={() => void cancelPrescription(rx.id)}>Cancel</button>}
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
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadReports() {
    setError(null); setLoading(true);
    const results = await Promise.allSettled([
      pharmacyApi.getInventoryReport(),
      user?.role === 'Admin' || user?.role === 'Pharmacist' ? pharmacyApi.getSalesReport(from, to) : Promise.resolve(null),
      user?.role === 'Admin' || user?.role === 'Inventory' ? pharmacyApi.getPurchasingReport(from, to) : Promise.resolve(null),
    ]);
    if (results[0].status === 'fulfilled') setInv(results[0].value.data);
    if (results[1].status === 'fulfilled' && results[1].value) setSales(results[1].value.data);
    if (results[2].status === 'fulfilled' && results[2].value) setPurchasing(results[2].value.data);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed?.status === 'rejected') setError(failed.reason instanceof Error ? failed.reason.message : 'One or more reports could not be loaded.');
    setLoading(false);
  }
  useEffect(() => { if (user) void loadReports(); }, [user]);

  return (
    <div>
      <h1>Operational Reports</h1>
      <p style={{ color: 'var(--color-text-muted)' }}>On-screen role-filtered reports derived from persisted SQL Server records.</p>
      <div className="card row-actions">
        <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void loadReports()}>{loading ? 'Loading…' : 'Refresh reports'}</button>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!loading && !error && !inv && !sales && !purchasing && <div className="card">No report data is available.</div>}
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
  const [error, setError] = useState<string | null>(null);

  const load = () => pharmacyApi.listUsers().then((r) => setUsers(r.data));
  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await pharmacyApi.createUser(form);
      setForm({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
      setMsg('User account created.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create user.'); }
  }

  return (
    <div>
      <h1>User & Role Management</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}
      <form className="card" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
        <div className="row-actions">
          <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
          <input placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          <input type="email" placeholder="Email (optional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option><option value="Inventory">Inventory</option>
          </select>
          <input type="password" placeholder="Initial password (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button type="submit" className="btn btn-primary">Create User</button>
        </div>
      </form>
      <div className="card">
        <table>
          <thead><tr><th>Username</th><th>Full Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><code>{u.username}</code></td>
                <td>{u.fullName}</td>
                <td>{u.email || '-'}</td>
                <td><select aria-label={`Role for ${u.username}`} value={u.role} onChange={async (e) => {
                  try { await pharmacyApi.updateUser(u.id, { role: e.target.value }); await load(); }
                  catch (err) { setError(err instanceof Error ? err.message : 'Could not update role.'); }
                }}><option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option><option value="Inventory">Inventory</option></select></td>
                <td><StatusBadge status={u.isActive ? 'available' : 'inactive'} /></td>
                <td>
                  <button type="button" className="btn" onClick={async () => {
                    const fullName = window.prompt('Full name:', u.fullName); if (fullName === null) return;
                    const email = window.prompt('Email:', u.email ?? ''); if (email === null) return;
                    try { await pharmacyApi.updateUser(u.id, { fullName, email }); await load(); }
                    catch (e) { setError(e instanceof Error ? e.message : 'Could not update user.'); }
                  }}>Edit</button>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => { try { await pharmacyApi.updateUser(u.id, { isActive: !u.isActive }); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not update account.'); } }}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button type="button" className="btn" onClick={async () => {
                    const newPassword = window.prompt(`New password for ${u.username} (minimum 8 characters):`);
                    if (!newPassword) return;
                    try { await pharmacyApi.resetUserPassword(u.id, newPassword); setMsg(`Password reset for ${u.username}.`); }
                    catch (e) { setError(e instanceof Error ? e.message : 'Password reset failed.'); }
                  }}>Reset password</button>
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
  const [targetType, setTargetType] = useState('');
  const [actorUserId, setActorUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () => pharmacyApi.listAuditLogs({ action: actionFilter, targetType, actorUserId, from, to })
    .then((r) => { setLogs(r.data); setError(null); })
    .catch((e) => setError(e instanceof Error ? e.message : 'Audit history could not be loaded.'));
  useEffect(() => { void load(); }, []);

  return (
    <div>
      <h1>Audit Log</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row-actions">
          <input placeholder="Filter by action (e.g. stock.adjusted)" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
          <input placeholder="Target type" value={targetType} onChange={(e) => setTargetType(e.target.value)} />
          <input placeholder="Actor user ID" inputMode="numeric" value={actorUserId} onChange={(e) => setActorUserId(e.target.value)} />
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>Apply Filters</button>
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
