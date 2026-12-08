import { Link } from 'react-router-dom';
import React, { useEffect, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import modalStyles from '../components/Modal.module.css';
import { mergeProductOptions, productOptionLabel, ProductOptionsSearch } from '../components/ProductOptionsSearch';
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

type BatchActionKind = 'quarantine' | 'request' | 'approve' | 'reject';

const BATCH_MODAL_META: Record<BatchActionKind, { title: string; confirmLabel: string; tone: 'primary' | 'danger' }> = {
  quarantine: { title: 'Quarantine Batch', confirmLabel: 'Quarantine Batch', tone: 'danger' },
  request: { title: 'Request Batch Release', confirmLabel: 'Submit Release Request', tone: 'primary' },
  approve: { title: 'Approve Batch Release', confirmLabel: 'Approve Release', tone: 'primary' },
  reject: { title: 'Reject Batch Release', confirmLabel: 'Reject Release', tone: 'danger' },
};

// UI-05: Batches & Movements + Quarantine/Release
export function BatchesPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [movements, setMovements] = useState<StockMovement[] | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [batchModal, setBatchModal] = useState<{ batch: Batch; action: BatchActionKind } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => pharmacyApi.listBatches()
    .then((r) => setBatches(r.data))
    .catch((err: Error) => setError(err.message));
  useEffect(() => { void load(); }, []);

  async function viewMovements(batchId: string) {
    setSelectedBatchId(batchId);
    const res = await pharmacyApi.getBatchMovements(batchId);
    setMovements(res.data);
  }

  async function submitBatchAction(reason: string) {
    if (!batchModal) return;
    const { batch, action } = batchModal;
    setBatchModal(null);
    setError(null);
    setMessage(null);
    try {
      if (action === 'quarantine') await pharmacyApi.quarantineBatch(batch.id, reason);
      if (action === 'request') await pharmacyApi.requestRelease(batch.id, reason);
      if (action === 'approve') await pharmacyApi.approveRelease(batch.id, reason);
      if (action === 'reject') await pharmacyApi.rejectRelease(batch.id, reason);
      setMessage('Batch status updated and audited.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the batch.');
    }
  }

  return (
    <div>
      <h1>Batches & Stock Movements</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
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
                  <td>
                    <div className="table-actions">
                      <button type="button" className="btn" onClick={() => void viewMovements(b.id)}>Movements</button>
                      {b.status === 'available' && (
                        <button type="button" className="btn btn-danger" onClick={() => setBatchModal({ batch: b, action: 'quarantine' })}>Quarantine</button>
                      )}
                      {b.status === 'quarantined' && !b.releaseRequested && (
                        <button type="button" className="btn" onClick={() => setBatchModal({ batch: b, action: 'request' })}>Request Release</button>
                      )}
                      {b.status === 'quarantined' && b.releaseRequested && (
                        <>
                          <button type="button" className="btn btn-primary" onClick={() => setBatchModal({ batch: b, action: 'approve' })}>Approve Release</button>
                          <button type="button" className="btn btn-danger" onClick={() => setBatchModal({ batch: b, action: 'reject' })}>Reject</button>
                        </>
                      )}
                    </div>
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
          <div className="table-wrap">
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
        </div>
      )}

      <PromptDialog
        open={Boolean(batchModal)}
        title={batchModal ? BATCH_MODAL_META[batchModal.action].title : ''}
        subtitle={batchModal ? `${batchModal.batch.productName} · Lot ${batchModal.batch.lotNumber}` : undefined}
        tone={batchModal ? BATCH_MODAL_META[batchModal.action].tone : 'primary'}
        confirmLabel={batchModal ? BATCH_MODAL_META[batchModal.action].confirmLabel : 'Confirm'}
        label="Audit reason *"
        placeholder="Enter reason (required for audit history)..."
        multiline
        onCancel={() => setBatchModal(null)}
        onConfirm={(reason) => void submitBatchAction(reason)}
      />
    </div>
  );
}

// UI-06: Suppliers
export function SuppliersPage() {
  const { user } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editForm, setEditForm] = useState({ supplierName: '', contactName: '', phone: '', email: '', address: '' });
  const [error, setError] = useState<string | null>(null);
  const load = () => pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data));
  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await pharmacyApi.createSupplier({ supplierName: name, phone });
      setName(''); setPhone(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create supplier.'); }
  }

  function openEdit(s: Supplier) {
    setEditingSupplier(s);
    setEditForm({
      supplierName: s.supplierName,
      contactName: s.contactName ?? '',
      phone: s.phone ?? '',
      email: s.email ?? '',
      address: s.address ?? '',
    });
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSupplier) return;
    setError(null);
    try {
      await pharmacyApi.updateSupplier(editingSupplier.id, editForm);
      setEditingSupplier(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update supplier.');
    }
  }

  return (
    <div>
      <h1>Suppliers</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {user?.role === 'Pharmacist' && (
        <form className="card" onSubmit={handleCreate} style={{ marginBottom: 16 }}>
          <div className="row-actions">
            <input placeholder="Supplier name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button type="submit" className="btn btn-primary">Add Supplier</button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="row-actions">
                      <strong>{s.supplierName}</strong>
                      <Link to={'/reports/purchasing?supplierId=' + s.id}>Purchase log</Link>
                    </div>
                  </td>
                  <td>{s.contactName || '—'}</td>
                  <td>{s.phone || '—'}</td>
                  <td><StatusBadge status={s.isActive ? 'available' : 'inactive'} /></td>
                  <td>{user?.role === 'Pharmacist' && (
                    <div className="table-actions">
                      <button type="button" className="btn" onClick={() => openEdit(s)}>Edit</button>
                      <button type="button" className="btn" onClick={async () => {
                        try { await pharmacyApi.updateSupplier(s.id, { isActive: !s.isActive }); await load(); }
                        catch (e) { setError(e instanceof Error ? e.message : 'Could not update supplier.'); }
                      }}>{s.isActive ? 'Deactivate' : 'Reactivate'}</button>
                    </div>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editingSupplier)}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.supplierName}` : 'Edit Supplier'}
        onClose={() => setEditingSupplier(null)}
      >
        <form onSubmit={submitEdit}>
          <div className="field">
            <label htmlFor="edit-sup-name">Supplier name *</label>
            <input
              id="edit-sup-name"
              value={editForm.supplierName}
              onChange={(e) => setEditForm({ ...editForm, supplierName: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-contact">Contact name</label>
            <input
              id="edit-sup-contact"
              value={editForm.contactName}
              onChange={(e) => setEditForm({ ...editForm, contactName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-phone">Phone</label>
            <input
              id="edit-sup-phone"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-email">Email</label>
            <input
              id="edit-sup-email"
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-address">Address</label>
            <input
              id="edit-sup-address"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
          </div>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingSupplier(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Supplier</button>
          </div>
        </form>
      </Modal>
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
  const [cancellingOrder, setCancellingOrder] = useState<PurchaseOrder | null>(null);
  const [receiveFields, setReceiveFields] = useState<Record<string, { quantity: string; lotNumber: string; expiryDate: string; unitCost: string; discrepancyReason: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => pharmacyApi.listPurchaseOrders().then((r) => setOrders(r.data));
  useEffect(() => {
    void load();
    pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data.filter((s) => s.isActive))).catch((e) => setError(e.message));
    pharmacyApi.listProducts().then((r) => setProducts((current) =>
      mergeProductOptions(r.data.filter((p) => p.isActive), current))).catch((e) => setError(e.message));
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

  async function confirmCancelOrder(reason: string) {
    if (!cancellingOrder) return;
    const poId = cancellingOrder.id;
    setCancellingOrder(null);
    setError(null);
    try {
      await pharmacyApi.cancelPurchaseOrder(poId, reason);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cancellation failed.');
    }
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
      {user?.role === 'Pharmacist' && (
        <form className="card" onSubmit={createOrder} style={{ marginBottom: 16 }}>
          <h2>Create Draft Purchase Order</h2>
          <ProductOptionsSearch onError={setError} onResults={(results) => setProducts((current) =>
            mergeProductOptions(current, results))} />
          <div className="inline-fields">
            <label>Supplier <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required disabled={Boolean(editingOrderId)}>
              <option value="">Select supplier</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplierName}</option>)}
            </select></label>
            <label>Product <select value={productId} onChange={(e) => {
              setProductId(e.target.value);
              if (e.target.value) setUnitCost('0.00');
            }}>
              <option value="">Select product</option>{products.map((p) => <option key={p.id} value={p.id}>{productOptionLabel(p)}</option>)}
            </select></label>
            <label>Quantity <input aria-label="Order quantity" type="number" min="0.001" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
            <label>Expected unit cost <input aria-label="Expected unit cost" type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} /></label>
            <button type="button" className="btn" onClick={addOrderLine}>Add line</button>
          </div>
          <div className="inline-fields" style={{ marginTop: 12 }}>
            <label>Expected delivery <input type="date" value={expectedDeliveryDate} onChange={(e) => setExpectedDeliveryDate(e.target.value)} /></label>
            <label>Reference <input value={orderReference} onChange={(e) => setOrderReference(e.target.value)} /></label>
            <label>Notes <input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} /></label>
          </div>
          {draftLines.map((line, i) => {
            const product = products.find((p) => p.id === line.productId);
            return <p key={`${line.productId}-${i}`}>{product ? productOptionLabel(product) : `Product #${line.productId}`} - {line.quantityOrdered} at EGP {line.expectedUnitCost}</p>;
          })}
          <div className="form-actions">
            {draftLines.length > 0 && <button type="button" className="btn" onClick={() => setDraftLines((old) => old.slice(0, -1))}>Remove last line</button>}
            <button type="submit" className="btn btn-primary" disabled={!supplierId || !draftLines.length}>{editingOrderId ? 'Save Order Changes' : 'Save Draft Order'}</button>
            {editingOrderId && <button type="button" className="btn" onClick={() => { setEditingOrderId(null); setDraftLines([]); }}>Stop Editing</button>}
          </div>
        </form>
      )}
      <div className="card">
        <div className="table-wrap">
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
                  <td>
                    <div className="table-actions">
                      {user?.role === 'Pharmacist' && po.orderStatus === 'draft' && (
                        <>
                          <button type="button" className="btn" onClick={() => {
                            setEditingOrderId(po.id); setSupplierId(po.supplierId); setExpectedDeliveryDate(po.expectedDeliveryDate ?? '');
                            setOrderReference(po.reference ?? ''); setOrderNotes(po.notes ?? '');
                            setDraftLines(po.lines.map((l) => ({ productId: l.productId, quantityOrdered: l.quantityOrdered, expectedUnitCost: l.expectedUnitCost })));
                          }}>Edit Draft</button>
                          <button type="button" className="btn btn-danger" onClick={() => setCancellingOrder(po)}>Cancel Order</button>
                          <button type="button" className="btn btn-primary" onClick={async () => { try { await pharmacyApi.submitPurchaseOrder(po.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Submit failed.'); } }}>
                            Submit
                          </button>
                        </>
                      )}
                      {user?.role === 'Pharmacist' && (po.orderStatus === 'submitted' || po.orderStatus === 'partially_received') && (
                        <button type="button" className="btn btn-primary" onClick={() => {
                          setReceivingOrder(po);
                          setReceiveFields(Object.fromEntries(po.lines.map((l) => [l.id, { quantity: '', lotNumber: '', expiryDate: '', unitCost: l.expectedUnitCost, discrepancyReason: '' }])));
                        }}>
                          Receive Delivery
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {receivingOrder && (
        <form className="card" onSubmit={(e) => { e.preventDefault(); void receive(receivingOrder); }} style={{ marginTop: 16 }}>
          <h2>Receive PO #{receivingOrder.id}</h2>
          <p>Enter only the quantities received in this delivery. Use a discrepancy reason when delivered quantity differs from the order.</p>
          {receivingOrder.lines.filter((l) => Number(l.quantityRemaining) > 0).map((line) => {
            const f = receiveFields[line.id];
            return <div className="card" key={line.id} style={{ marginBottom: 12 }}>
              <strong>{line.productName}</strong> (remaining {line.quantityRemaining} {line.unitOfMeasure})
              <div className="inline-fields" style={{ marginTop: 10 }}>
                <label>Received qty <input type="number" min="0" max={line.quantityRemaining} step="0.001" value={f?.quantity ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], quantity: e.target.value } }))} /></label>
                <label>Lot number <input value={f?.lotNumber ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], lotNumber: e.target.value } }))} /></label>
                <label>Expiry date <input type="date" value={f?.expiryDate ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], expiryDate: e.target.value } }))} /></label>
                <label>Unit cost <input type="number" min="0" step="0.01" value={f?.unitCost ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], unitCost: e.target.value } }))} /></label>
                <label>Discrepancy reason <input value={f?.discrepancyReason ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], discrepancyReason: e.target.value } }))} /></label>
              </div>
            </div>;
          })}
          <div className="form-actions">
            <button className="btn btn-primary" type="submit">Confirm Receipt</button>
            <button className="btn" type="button" onClick={() => setReceivingOrder(null)}>Cancel</button>
          </div>
        </form>
      )}

      <PromptDialog
        open={Boolean(cancellingOrder)}
        tone="danger"
        title={cancellingOrder ? `Cancel Purchase Order #${cancellingOrder.id}` : 'Cancel Purchase Order'}
        subtitle={cancellingOrder?.supplierName}
        label="Reason for cancelling this purchase order *"
        placeholder="Provide cancellation reason..."
        confirmLabel="Cancel Order"
        multiline
        onCancel={() => setCancellingOrder(null)}
        onConfirm={(reason) => void confirmCancelOrder(reason)}
      />
    </div>
  );
}

// UI-11: Sales & Returns
export function SalesPage() {
  const { user } = useAuth();
  const [sales, setSales] = useState<Sale[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voidingSale, setVoidingSale] = useState<Sale | null>(null);
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnLineId, setReturnLineId] = useState('');
  const [returnQuantity, setReturnQuantity] = useState('1');
  const [refundAmount, setRefundAmount] = useState('0.00');
  const [returnBatchId, setReturnBatchId] = useState('');
  const [stockDisposition, setStockDisposition] = useState('quarantine');
  const [returnReason, setReturnReason] = useState('');

  const load = () => pharmacyApi.listSales().then((r) => setSales(r.data));
  useEffect(() => { void load(); }, []);

  async function confirmVoid(reason: string) {
    if (!voidingSale) return;
    const saleId = voidingSale.id;
    setVoidingSale(null);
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
        <div className="table-wrap">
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
                      <div className="table-actions">
                        <button type="button" className="btn" onClick={() => { setReturnSale(s); setReturnLineId(s.lines[0]?.id ?? ''); setReturnBatchId(s.lines[0]?.allocations[0]?.batchId ?? ''); setRefundAmount(s.lines[0]?.unitPriceSnapshot ?? '0.00'); }}>Return / Refund</button>
                        <button type="button" className="btn btn-danger" onClick={() => setVoidingSale(s)}>Void</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
          <div className="form-actions">
            <button className="btn btn-primary" type="submit">Record Return</button>
            <button className="btn" type="button" onClick={() => setReturnSale(null)}>Cancel</button>
          </div>
        </form>
      )}

      <PromptDialog
        open={Boolean(voidingSale)}
        tone="danger"
        title={voidingSale ? `Void Sale #${voidingSale.id}` : 'Void Sale'}
        subtitle={voidingSale ? `${formatEgp(voidingSale.grandTotal)} · Allocated stock will return to quarantine` : undefined}
        label="Reason for voiding this sale *"
        placeholder="Enter audit reason..."
        confirmLabel="Void Sale"
        multiline
        onCancel={() => setVoidingSale(null)}
        onConfirm={(reason) => void confirmVoid(reason)}
      />
    </div>
  );
}

const REVIEW_OUTCOME_LABEL: Record<string, string> = {
  ready: 'Mark Ready',
  awaiting_clarification: 'Needs Clarification',
  awaiting_stock: 'Awaiting Stock',
};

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

  const [reviewModal, setReviewModal] = useState<{ rx: PrescriptionDetail; outcome: string } | null>(null);
  const [dispenseModal, setDispenseModal] = useState<{ rx: PrescriptionDetail; line: PrescriptionDetail['lines'][number] } | null>(null);
  const [cancellingRx, setCancellingRx] = useState<PrescriptionDetail | null>(null);
  const [editingRx, setEditingRx] = useState<PrescriptionDetail | null>(null);
  const [editRxForm, setEditRxForm] = useState<{
    issueDate: string;
    source: string;
    lines: Array<{ productId: string | null; prescribedItemText: string; directionsText: string; quantityPrescribed: string }>;
  }>({ issueDate: '', source: 'paper', lines: [] });

  const load = () => pharmacyApi.getPrescriptionQueue().then((r) => setQueue(r.data));
  useEffect(() => {
    void load();
    if (user?.role === 'Pharmacist') pharmacyApi.listProducts().then((r) => setProducts((current) =>
      mergeProductOptions(r.data.filter((p) => p.isActive), current))).catch((e) => setError(e.message));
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

  async function confirmReview(note: string) {
    if (!reviewModal) return;
    const { rx, outcome } = reviewModal;
    setReviewModal(null);
    setError(null);
    try {
      await pharmacyApi.reviewPrescription(rx.id, outcome, note);
      setMsg(`Prescription #${rx.id} marked ${outcome}.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Review could not be saved.'); }
  }

  function startDispense(rx: PrescriptionDetail, line: PrescriptionDetail['lines'][number]) {
    if (!line.productId) {
      setError('Match this prescription line to a catalogue product before dispensing.');
      return;
    }
    setDispenseModal({ rx, line });
  }

  async function confirmDispense(qty: string) {
    if (!dispenseModal || !dispenseModal.line.productId) return;
    const { rx, line } = dispenseModal;
    setDispenseModal(null);
    setError(null);
    try {
      await pharmacyApi.dispensePrescription(
        rx.id,
        { notes: 'Dispensed via FEFO', lines: [{ prescriptionLineId: line.id, productId: line.productId!, quantityDispensed: qty }] },
        createIdempotencyKey()
      );
      setMsg(`Dispense recorded for Prescription #${rx.id} using automatic FEFO allocation.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Dispense failed.'); }
  }

  async function confirmCancelPrescription(reason: string) {
    if (!cancellingRx) return;
    const rxId = cancellingRx.id;
    setCancellingRx(null);
    setError(null);
    try {
      await pharmacyApi.cancelPrescription(rxId, reason);
      setMsg(`Prescription #${rxId} cancelled.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.'); }
  }

  function openEditPrescription(rx: PrescriptionDetail) {
    setEditingRx(rx);
    setEditRxForm({
      issueDate: rx.issueDate ?? '',
      source: rx.source,
      lines: rx.lines.map((line) => ({
        productId: line.productId ?? null,
        prescribedItemText: line.prescribedItemText,
        directionsText: line.directionsText,
        quantityPrescribed: line.quantityPrescribed,
      })),
    });
  }

  async function submitEditPrescription(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRx) return;
    setError(null);
    try {
      await pharmacyApi.updatePrescription(editingRx.id, {
        issueDate: editRxForm.issueDate || null,
        source: editRxForm.source,
        lines: editRxForm.lines,
      });
      setMsg(`Prescription #${editingRx.id} updated for review.`);
      setEditingRx(null);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Prescription update failed.'); }
  }

  return (
    <div>
      <h1>Prescription Queue & Dispensing</h1>
      {user?.role === 'Pharmacist' && <form className="card" onSubmit={createPrescription} style={{ marginBottom: 16 }}>
        <h2>Record Prescription</h2>
        <div className="field"><label htmlFor="rx-patient">Patient name (fictional)</label><input id="rx-patient" value={patientName} onChange={(e) => setPatientName(e.target.value)} required /></div>
        <div className="inline-fields">
          <label>Source <select value={source} onChange={(e) => setSource(e.target.value as typeof source)}><option value="paper">Paper</option><option value="manual_entry">Manual entry</option><option value="other">Other</option></select></label>
          <label>Issue date <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></label>
        </div>
        <h3 style={{ marginTop: 16 }}>Prescription lines</h3>
        <ProductOptionsSearch onError={setError} onResults={(results) => setProducts((current) =>
          mergeProductOptions(current, results))} />
        {rxLines.map((line, index) => <div className="card" key={index} style={{ marginBottom: 12 }}>
          <div className="inline-fields">
            <label>Catalogue product (optional) <select value={line.productId} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, productId: e.target.value } : x))}>
              <option value="">Unmatched / choose later</option>{products.map((p) => <option key={p.id} value={p.id}>{productOptionLabel(p)}</option>)}
            </select></label>
            <label>Prescribed item as written <input value={line.prescribedItemText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, prescribedItemText: e.target.value } : x))} required /></label>
            <label>Directions exactly as written <input value={line.directionsText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, directionsText: e.target.value } : x))} required /></label>
            <label>Quantity <input type="number" min="0.001" step="0.001" value={line.quantityPrescribed} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, quantityPrescribed: e.target.value } : x))} required /></label>
            {rxLines.length > 1 && <button type="button" className="btn" onClick={() => setRxLines((old) => old.filter((_, i) => i !== index))}>Remove line</button>}
          </div>
        </div>)}
        <div className="form-actions">
          <button type="button" className="btn" onClick={() => setRxLines((old) => [...old, { productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }])}>Add prescription line</button>
          <button className="btn btn-primary" type="submit">Add to Review Queue</button>
        </div>
      </form>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}
      <div className="card">
        <div className="table-wrap">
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
                  <td>
                    <div className="table-actions">
                      {rx.prescriptionStatus === 'pending_review' && (
                        <>
                          <button type="button" className="btn" onClick={() => openEditPrescription(rx)}>Correct details</button>
                          <button type="button" className="btn btn-primary" onClick={() => setReviewModal({ rx, outcome: 'ready' })}>Mark Ready</button>
                          <button type="button" className="btn" onClick={() => setReviewModal({ rx, outcome: 'awaiting_clarification' })}>Needs Clarification</button>
                          <button type="button" className="btn" onClick={() => setReviewModal({ rx, outcome: 'awaiting_stock' })}>Awaiting Stock</button>
                        </>
                      )}
                      {(rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed') && (
                        rx.lines.filter((line) => Number(line.quantityRemaining) > 0).map((line) => (
                          <button key={line.id} type="button" className="btn btn-primary" onClick={() => startDispense(rx, line)}>
                            Dispense {line.prescribedItemText} (FEFO)
                          </button>
                        ))
                      )}
                      {rx.prescriptionStatus !== 'dispensed' && rx.prescriptionStatus !== 'cancelled' && (
                        <button type="button" className="btn btn-danger" onClick={() => setCancellingRx(rx)}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PromptDialog
        open={Boolean(reviewModal)}
        title={reviewModal ? `Review Prescription #${reviewModal.rx.id}` : 'Review Prescription'}
        subtitle={reviewModal ? `${reviewModal.rx.patientName} · Outcome: ${REVIEW_OUTCOME_LABEL[reviewModal.outcome] ?? reviewModal.outcome}` : undefined}
        label="Review note (optional)"
        placeholder="Add clinical or verification note..."
        required={false}
        multiline
        confirmLabel={reviewModal ? (REVIEW_OUTCOME_LABEL[reviewModal.outcome] ?? 'Save Review') : 'Save'}
        onCancel={() => setReviewModal(null)}
        onConfirm={(note) => void confirmReview(note)}
      />

      <PromptDialog
        open={Boolean(dispenseModal)}
        title="Dispense Prescription Line (FEFO)"
        subtitle={dispenseModal ? `Rx #${dispenseModal.rx.id} · ${dispenseModal.line.prescribedItemText} (Remaining: ${dispenseModal.line.quantityRemaining})` : undefined}
        label="Quantity to dispense *"
        inputType="number"
        min="0.001"
        max={dispenseModal?.line.quantityRemaining}
        step="0.001"
        initialValue={dispenseModal?.line.quantityRemaining ?? '1'}
        confirmLabel="Confirm Dispense"
        onCancel={() => setDispenseModal(null)}
        onConfirm={(qty) => void confirmDispense(qty)}
      />

      <PromptDialog
        open={Boolean(cancellingRx)}
        tone="danger"
        title={cancellingRx ? `Cancel Prescription #${cancellingRx.id}` : 'Cancel Prescription'}
        subtitle={cancellingRx?.patientName}
        label="Reason for cancellation *"
        placeholder="Provide cancellation reason..."
        confirmLabel="Cancel Prescription"
        multiline
        onCancel={() => setCancellingRx(null)}
        onConfirm={(reason) => void confirmCancelPrescription(reason)}
      />

      <Modal
        open={Boolean(editingRx)}
        wide
        title={editingRx ? `Correct Prescription #${editingRx.id}` : 'Correct Prescription'}
        subtitle={editingRx?.patientName}
        onClose={() => setEditingRx(null)}
      >
        <form onSubmit={submitEditPrescription}>
          <div className="inline-fields" style={{ marginBottom: 14 }}>
            <label>
              Issue date (blank if unknown)
              <input
                type="date"
                value={editRxForm.issueDate}
                onChange={(e) => setEditRxForm({ ...editRxForm, issueDate: e.target.value })}
              />
            </label>
            <label>
              Source
              <select
                value={editRxForm.source}
                onChange={(e) => setEditRxForm({ ...editRxForm, source: e.target.value })}
              >
                <option value="paper">Paper</option>
                <option value="manual_entry">Manual entry</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>
          {editRxForm.lines.map((line, idx) => (
            <div key={idx} className={modalStyles.lineCard} style={{ marginBottom: 10 }}>
              <strong>Line {idx + 1}</strong>
              <div className="field" style={{ marginBottom: 4 }}>
                <label htmlFor={`edit-rx-item-${idx}`}>Prescribed item as written *</label>
                <input
                  id={`edit-rx-item-${idx}`}
                  value={line.prescribedItemText}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, prescribedItemText: e.target.value } : l),
                  }))}
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: 4 }}>
                <label htmlFor={`edit-rx-dir-${idx}`}>Directions exactly as written *</label>
                <input
                  id={`edit-rx-dir-${idx}`}
                  value={line.directionsText}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, directionsText: e.target.value } : l),
                  }))}
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor={`edit-rx-qty-${idx}`}>Prescribed quantity *</label>
                <input
                  id={`edit-rx-qty-${idx}`}
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={line.quantityPrescribed}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, quantityPrescribed: e.target.value } : l),
                  }))}
                  required
                />
              </div>
            </div>
          ))}
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingRx(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// UI-14: Reports (No export in first release)
export { ReportsPage } from './ReportsPage';

// UI-15: User Management (Admin)
export function UsersPage() {
  const [users, setUsers] = useState<UserAccountDto[]>([]);
  const [form, setForm] = useState({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
  const [editingUser, setEditingUser] = useState<UserAccountDto | null>(null);
  const [editUserForm, setEditUserForm] = useState({ fullName: '', email: '' });
  const [resettingUser, setResettingUser] = useState<UserAccountDto | null>(null);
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

  function openEditUser(u: UserAccountDto) {
    setEditingUser(u);
    setEditUserForm({ fullName: u.fullName, email: u.email ?? '' });
  }

  async function submitEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    try {
      await pharmacyApi.updateUser(editingUser.id, editUserForm);
      setEditingUser(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user.');
    }
  }

  async function confirmResetPassword(newPassword: string) {
    if (!resettingUser) return;
    const target = resettingUser;
    setResettingUser(null);
    setError(null);
    try {
      await pharmacyApi.resetUserPassword(target.id, newPassword);
      setMsg(`Password reset for ${target.username}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Password reset failed.');
    }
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
            <option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option>
          </select>
          <input type="password" placeholder="Initial password (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button type="submit" className="btn btn-primary">Create User</button>
        </div>
      </form>
      <div className="card">
        <div className="table-wrap">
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
                  }}><option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option></select></td>
                  <td><StatusBadge status={u.isActive ? 'available' : 'inactive'} /></td>
                  <td>
                    <div className="table-actions">
                      <button type="button" className="btn" onClick={() => openEditUser(u)}>Edit</button>
                      <button
                        type="button"
                        className="btn"
                        onClick={async () => { try { await pharmacyApi.updateUser(u.id, { isActive: !u.isActive }); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not update account.'); } }}
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button type="button" className="btn" onClick={() => setResettingUser(u)}>Reset password</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editingUser)}
        title={editingUser ? `Edit User — ${editingUser.username}` : 'Edit User'}
        onClose={() => setEditingUser(null)}
      >
        <form onSubmit={submitEditUser}>
          <div className="field">
            <label htmlFor="edit-user-name">Full name *</label>
            <input
              id="edit-user-name"
              value={editUserForm.fullName}
              onChange={(e) => setEditUserForm({ ...editUserForm, fullName: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="edit-user-email">Email</label>
            <input
              id="edit-user-email"
              type="email"
              value={editUserForm.email}
              onChange={(e) => setEditUserForm({ ...editUserForm, email: e.target.value })}
            />
          </div>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingUser(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save User</button>
          </div>
        </form>
      </Modal>

      <PromptDialog
        open={Boolean(resettingUser)}
        title={resettingUser ? `Reset Password — ${resettingUser.username}` : 'Reset Password'}
        subtitle={resettingUser?.fullName}
        label="New password (minimum 8 characters) *"
        inputType="password"
        minLength={8}
        placeholder="Enter new password..."
        confirmLabel="Reset Password"
        onCancel={() => setResettingUser(null)}
        onConfirm={(pw) => void confirmResetPassword(pw)}
      />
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
        <div className="inline-fields">
          <input placeholder="Filter by action (e.g. stock.adjusted)" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
          <input placeholder="Target type" value={targetType} onChange={(e) => setTargetType(e.target.value)} />
          <input placeholder="Actor user ID" inputMode="numeric" value={actorUserId} onChange={(e) => setActorUserId(e.target.value)} />
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>Apply Filters</button>
        </div>
      </div>
      <div className="card">
        <div className="table-wrap">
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
    </div>
  );
}
