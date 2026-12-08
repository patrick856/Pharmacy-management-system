import React, { useEffect, useMemo, useState } from 'react';
import { PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { ProductSummary, PurchaseOrder, Supplier } from '../types/api';
import { createIdempotencyKey, formatEgp } from '../utils/formatters';

// UI-07 & UI-08: Purchase Orders & Goods Receiving
export function PurchaseOrdersPage() {
  const { user } = useAuth();
  const canManageOrders = user?.role === 'Pharmacist';
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('0.00');
  const [draftLines, setDraftLines] = useState<Array<{ productId: string; quantityOrdered: string; expectedUnitCost: string }>>([]);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [orderNotes, setOrderNotes] = useState('');
  const [savingOrder, setSavingOrder] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<PurchaseOrder | null>(null);
  const [receiveFields, setReceiveFields] = useState<Record<string, { quantity: string; lotNumber: string; expiryDate: string; unitCost: string; discrepancyReason: string }>>({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    return pharmacyApi.listPurchaseOrders()
      .then((r) => setOrders(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load purchase orders.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void load();
    pharmacyApi.listSuppliers().then((r) => setSuppliers(r.data.filter((s) => s.isActive))).catch((e) => setError(e.message));
    pharmacyApi.listProducts().then((r) => setProducts(r.data.filter((p) => p.isActive))).catch((e) => setError(e.message));
  }, []);

  function resetOrderLine() {
    setProductId('');
    setQuantity('1');
    setUnitCost('0.00');
  }

  function readOrderLine() {
    if (!productId) {
      setSaveError('Select a product for the order.');
      return null;
    }
    const orderedQuantity = Number(quantity);
    if (!Number.isFinite(orderedQuantity) || orderedQuantity < 0.001) {
      setSaveError('Enter a quantity of at least 0.001.');
      return null;
    }
    const expectedUnitCost = unitCost.trim() || '0.00';
    const cost = Number(expectedUnitCost);
    if (!Number.isFinite(cost) || cost < 0) {
      setSaveError('Enter a non-negative unit cost.');
      return null;
    }
    return { productId, quantityOrdered: quantity, expectedUnitCost };
  }

  async function saveOrder(e: React.FormEvent) {
    e.preventDefault();
    if (savingOrder) return;
    setSaveError(null);

    const pendingLine = productId ? readOrderLine() : null;
    if (productId && !pendingLine) return;
    const lines = pendingLine ? [...draftLines, pendingLine] : draftLines;
    if (!lines.length) {
      setSaveError('Select at least one product for the order.');
      return;
    }

    const notes = orderNotes.trim();
    setSavingOrder(true);
    try {
      if (editingOrderId) {
        await pharmacyApi.updatePurchaseOrder(editingOrderId, { notes, lines });
        setMsg(`Draft purchase order #${editingOrderId} updated.`);
      } else {
        await pharmacyApi.createPurchaseOrder({ supplierId, notes: notes || null, lines });
        setMsg('Draft purchase order created.');
      }
      setDraftLines([]);
      setEditingOrderId(null);
      setOrderNotes('');
      resetOrderLine();
      await load();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save purchase order.');
    } finally {
      setSavingOrder(false);
    }
  }

  function addOrderLine() {
    setSaveError(null);
    const line = readOrderLine();
    if (!line) return;
    setDraftLines((lines) => [...lines, line]);
    resetOrderLine();
  }

  async function confirmCancelOrder(reason: string) {
    if (!cancellingOrder) return;
    const poId = cancellingOrder.id;
    setCancellingOrder(null);
    setError(null);
    try {
      await pharmacyApi.cancelPurchaseOrder(poId, reason);
      setMsg(`Purchase order #${poId} cancelled.`);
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

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((po) => {
      if (statusFilter !== 'all' && po.orderStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        po.id.toLowerCase().includes(q) ||
        po.supplierName.toLowerCase().includes(q) ||
        po.lines.some((l) => l.productName.toLowerCase().includes(q))
      );
    });
  }, [orders, statusFilter, search]);

  const draftCount = orders.filter((o) => o.orderStatus === 'draft').length;
  const openCount = orders.filter((o) => o.orderStatus === 'submitted' || o.orderStatus === 'partially_received').length;
  const receivedCount = orders.filter((o) => o.orderStatus === 'received').length;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Procurement & Receiving"
        title="Purchase Orders & Goods Receiving"
        subtitle="Create draft orders, submit to suppliers, and confirm deliveries into FEFO batch inventory."
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <section className={pageStyles.kpiGrid} aria-label="Purchase order summary">
        <StatCard label="Total Orders" value={orders.length} tone="primary" />
        <StatCard label="Drafts" value={draftCount} hint="Editable before submission" tone="neutral" />
        <StatCard label="Awaiting Delivery" value={openCount} hint="Submitted or partial" tone={openCount > 0 ? 'warn' : 'success'} />
        <StatCard label="Fully Received" value={receivedCount} tone="success" />
      </section>

      {canManageOrders && (
        <SectionCard title={editingOrderId ? `Edit Draft Order #${editingOrderId}` : 'Create Draft Purchase Order'}>
          <form onSubmit={saveOrder}>
            <div className="inline-fields">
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
            <div className="inline-fields" style={{ marginTop: 12 }}>
              <label>Notes (optional) <input value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} maxLength={500} /></label>
            </div>
            {draftLines.length > 0 && (
              <div className={pageStyles.subBox} style={{ marginTop: 12 }}>
                <strong>Draft Lines ({draftLines.length})</strong>
                {draftLines.map((line, i) => (
                  <div key={`${line.productId}-${i}`} style={{ fontSize: '0.9rem' }}>
                    {products.find((p) => p.id === line.productId)?.brandName} — {line.quantityOrdered} at {formatEgp(line.expectedUnitCost)}
                  </div>
                ))}
              </div>
            )}
            {saveError && <div className="alert alert-error" role="alert">{saveError}</div>}
            <div className="form-actions">
              {draftLines.length > 0 && <button type="button" className="btn" onClick={() => setDraftLines((old) => old.slice(0, -1))}>Remove last line</button>}
              <button type="submit" className="btn btn-primary" disabled={savingOrder}>{savingOrder ? 'Saving…' : editingOrderId ? 'Save Order Changes' : 'Save Draft Order'}</button>
              {editingOrderId && <button type="button" className="btn" disabled={savingOrder} onClick={() => {
                setEditingOrderId(null);
                setDraftLines([]);
                setOrderNotes('');
                setSaveError(null);
                resetOrderLine();
              }}>Stop Editing</button>}
            </div>
          </form>
        </SectionCard>
      )}

      {canManageOrders && receivingOrder && (
        <SectionCard
          title={`Receive Delivery — PO #${receivingOrder.id}`}
          actions={
            <button type="button" className="btn" onClick={() => setReceivingOrder(null)}>Close</button>
          }
        >
          <form onSubmit={(e) => { e.preventDefault(); void receive(receivingOrder); }}>
            <p style={{ marginTop: 0, color: 'var(--color-text-muted)' }}>
              Enter only the quantities received in this delivery. Use a discrepancy reason when delivered quantity differs from the order.
            </p>
            {receivingOrder.lines.filter((l) => Number(l.quantityRemaining) > 0).map((line) => {
              const f = receiveFields[line.id];
              return (
                <div className={pageStyles.subBox} key={line.id} style={{ marginBottom: 12 }}>
                  <strong>{line.productName}</strong>
                  <span style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
                    Remaining: {line.quantityRemaining} {line.unitOfMeasure}
                  </span>
                  <div className="inline-fields">
                    <label>Received qty <input type="number" min="0" max={line.quantityRemaining} step="0.001" value={f?.quantity ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], quantity: e.target.value } }))} /></label>
                    <label>Lot number <input value={f?.lotNumber ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], lotNumber: e.target.value } }))} /></label>
                    <label>Expiry date <input type="date" value={f?.expiryDate ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], expiryDate: e.target.value } }))} /></label>
                    <label>Unit cost <input type="number" min="0" step="0.01" value={f?.unitCost ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], unitCost: e.target.value } }))} /></label>
                    <label>Discrepancy reason <input value={f?.discrepancyReason ?? ''} onChange={(e) => setReceiveFields((old) => ({ ...old, [line.id]: { ...old[line.id], discrepancyReason: e.target.value } }))} /></label>
                  </div>
                </div>
              );
            })}
            <div className="form-actions">
              <button className="btn btn-primary" type="submit">Confirm Receipt</button>
              <button className="btn" type="button" onClick={() => setReceivingOrder(null)}>Cancel</button>
            </div>
          </form>
        </SectionCard>
      )}

      {loading && orders.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Purchase Orders"
          count={filteredOrders.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search purchase orders"
                placeholder="Search PO #, supplier, or product..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter purchase orders by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="submitted">Submitted</option>
                <option value="partially_received">Partially received</option>
                <option value="received">Received</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </>
          }
        >
          {filteredOrders.length === 0 ? (
            <EmptyState
              symbol="▤"
              title="No purchase orders match"
              body="Adjust your search filter or create a new draft purchase order."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>PO #</th><th>Supplier</th><th>Status</th><th>Lines</th>{canManageOrders && <th>Actions</th>}</tr></thead>
                <tbody>
                  {filteredOrders.map((po) => (
                    <tr key={po.id}>
                      <td><strong>#{po.id}</strong></td>
                      <td>{po.supplierName}</td>
                      <td><StatusBadge status={po.orderStatus} /></td>
                      <td>
                        {po.lines.map((l) => (
                          <div key={l.id}>{l.productName}: ordered {l.quantityOrdered}, received {l.quantityReceived}</div>
                        ))}
                      </td>
                      {canManageOrders && <td>
                        <div className="table-actions">
                          {po.orderStatus === 'draft' && (
                            <>
                              <button type="button" className="btn" disabled={savingOrder} onClick={() => {
                                setEditingOrderId(po.id); setSupplierId(po.supplierId); setOrderNotes(po.notes ?? '');
                                setSaveError(null);
                                resetOrderLine();
                                setDraftLines(po.lines.map((l) => ({ productId: l.productId, quantityOrdered: l.quantityOrdered, expectedUnitCost: l.expectedUnitCost })));
                              }}>Edit Draft</button>
                              <button type="button" className="btn btn-danger" onClick={() => setCancellingOrder(po)}>Cancel Order</button>
                              <button type="button" className="btn btn-primary" onClick={async () => { try { await pharmacyApi.submitPurchaseOrder(po.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Submit failed.'); } }}>
                                Submit
                              </button>
                            </>
                          )}
                          {(po.orderStatus === 'submitted' || po.orderStatus === 'partially_received') && (
                            <button type="button" className="btn btn-primary" onClick={() => {
                              setReceivingOrder(po);
                              setReceiveFields(Object.fromEntries(po.lines.map((l) => [l.id, { quantity: '', lotNumber: '', expiryDate: '', unitCost: l.expectedUnitCost, discrepancyReason: '' }])));
                            }}>
                              Receive Delivery
                            </button>
                          )}
                        </div>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <PromptDialog
        open={canManageOrders && Boolean(cancellingOrder)}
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
