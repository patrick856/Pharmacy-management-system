import React, { useEffect, useMemo, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { Sale } from '../types/api';
import { formatCairoTime, formatEgp, formatProductSnapshot } from '../utils/formatters';

// UI-11: Sales & Returns
export function SalesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const canManageSales = isAdmin || user?.role === 'Pharmacist';
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewingSale, setViewingSale] = useState<Sale | null>(null);
  const [voidingSale, setVoidingSale] = useState<Sale | null>(null);
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnLineId, setReturnLineId] = useState('');
  const [returnQuantity, setReturnQuantity] = useState('1');
  const [refundAmount, setRefundAmount] = useState('0.00');
  const [returnBatchId, setReturnBatchId] = useState('');
  const [stockDisposition, setStockDisposition] = useState('quarantine');
  const [returnReason, setReturnReason] = useState('');

  const load = () => {
    setLoading(true);
    return pharmacyApi.listSales()
      .then((r) => setSales(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load sales.'))
      .finally(() => setLoading(false));
  };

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

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.saleStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.processedByName.toLowerCase().includes(q) ||
        s.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [sales, search, statusFilter]);

  const completedCount = sales.filter((s) => s.saleStatus === 'completed').length;
  const refundedCount = sales.filter((s) => s.saleStatus === 'partially_refunded' || s.saleStatus === 'refunded').length;
  const totalVolume = sales.filter((s) => s.saleStatus !== 'voided').reduce((sum, s) => sum + Number(s.grandTotal || 0), 0);

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Counter & Returns"
        title="Sales & Customer Returns"
        subtitle="Review completed transactions, process customer returns or refunds, and audit voided sales."
        actions={
          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <section className={pageStyles.kpiGrid} aria-label="Sales ledger summary">
        <StatCard label="Loaded Sales" value={sales.length} tone="primary" />
        <StatCard label="Gross Non-Voided" value={formatEgp(totalVolume)} tone="success" />
        <StatCard label="Completed" value={completedCount} tone="success" />
        <StatCard label="With Returns" value={refundedCount} tone={refundedCount > 0 ? 'warn' : 'neutral'} />
      </section>

      {loading && sales.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Sales Ledger"
          count={filteredSales.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search sales"
                placeholder="Search sale # or staff..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter sales by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="completed">Completed</option>
                <option value="partially_refunded">Partially refunded</option>
                <option value="refunded">Refunded</option>
                <option value="voided">Voided</option>
              </select>
            </>
          }
        >
          {filteredSales.length === 0 ? (
            <EmptyState symbol="▤" title="No sales match" body="Adjust your search or status filter." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sale #</th>
                    <th>Time (Cairo)</th>
                    <th>Processed By</th>
                    <th>Payment</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map((s) => (
                    <tr key={s.id}>
                      <td><strong>#{s.id}</strong></td>
                      <td>{formatCairoTime(s.createdAt)}</td>
                      <td>{s.processedByName}</td>
                      <td><strong>{s.paymentMethod.toUpperCase()}</strong></td>
                      <td style={{ textAlign: 'right' }}><strong>{formatEgp(s.grandTotal)}</strong></td>
                      <td><StatusBadge status={s.saleStatus} /></td>
                      <td>
                        <div className="table-actions">
                          {isAdmin && <button type="button" className="btn" onClick={() => setViewingSale(s)}>View Items</button>}
                          {canManageSales && (s.saleStatus === 'completed' || s.saleStatus === 'partially_refunded') && (
                            <>
                              <button type="button" className="btn" onClick={() => { setReturnSale(s); setReturnLineId(s.lines[0]?.id ?? ''); setReturnBatchId(s.lines[0]?.allocations[0]?.batchId ?? ''); setRefundAmount(s.lines[0]?.unitPriceSnapshot ?? '0.00'); }}>Return / Refund</button>
                              {s.saleStatus === 'completed' && s.returns.length === 0 && (
                                <button type="button" className="btn btn-danger" onClick={() => setVoidingSale(s)}>Void</button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <Modal
        open={isAdmin && Boolean(viewingSale)}
        title={viewingSale ? `Items Sold for Sale #${viewingSale.id}` : 'Items Sold'}
        onClose={() => setViewingSale(null)}
        wide
      >
        {viewingSale && (viewingSale.lines.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Quantity Sold</th><th>Unit Price</th><th>Line Total</th></tr></thead>
              <tbody>
                {viewingSale.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{formatProductSnapshot(line.descriptionSnapshot)}</td>
                    <td>{line.quantity}</td>
                    <td>{formatEgp(line.unitPriceSnapshot)}</td>
                    <td>{formatEgp(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>No items recorded for this sale.</p>)}
      </Modal>

      <Modal
        open={Boolean(returnSale)}
        title={returnSale ? `Return / Refund Sale #${returnSale.id}` : 'Return / Refund'}
        subtitle={returnSale ? `Processed by ${returnSale.processedByName}` : undefined}
        onClose={() => setReturnSale(null)}
      >
        {returnSale && (
          <form onSubmit={submitReturn}>
            <div className="field">
              <label htmlFor="return-line">Sale line</label>
              <select
                id="return-line"
                value={returnLineId}
                onChange={(e) => {
                  const line = returnSale.lines.find((x) => x.id === e.target.value);
                  setReturnLineId(e.target.value);
                  setReturnBatchId(line?.allocations[0]?.batchId ?? '');
                  setRefundAmount(line?.unitPriceSnapshot ?? '0.00');
                }}
              >
                {returnSale.lines.map((l) => (
                  <option key={l.id} value={l.id}>{formatProductSnapshot(l.descriptionSnapshot)} — sold {l.quantity}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="return-qty">Quantity returned</label>
              <input id="return-qty" type="number" min="0.001" step="0.001" value={returnQuantity} onChange={(e) => setReturnQuantity(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="return-refund">Refund amount (EGP)</label>
              <input id="return-refund" type="number" min="0" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="return-disposition">Returned stock disposition</label>
              <select id="return-disposition" value={stockDisposition} onChange={(e) => setStockDisposition(e.target.value)}>
                <option value="quarantine">Quarantine</option>
                <option value="restock_eligible">Return to saleable stock</option>
                <option value="wastage">Wastage</option>
                <option value="no_stock_return">No stock returned</option>
              </select>
            </div>
            {stockDisposition !== 'no_stock_return' && (
              <div className="field">
                <label htmlFor="return-batch">Original sale batch</label>
                <select id="return-batch" value={returnBatchId} onChange={(e) => setReturnBatchId(e.target.value)}>
                  {(returnSale.lines.find((l) => l.id === returnLineId)?.allocations ?? []).map((a) => (
                    <option key={a.batchId} value={a.batchId}>{a.lotNumber} — {a.quantityAllocated} units</option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="return-reason">Reason</label>
              <textarea id="return-reason" rows={3} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} required />
            </div>
            <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" type="button" onClick={() => setReturnSale(null)}>Cancel</button>
              <button className="btn btn-primary" type="submit">Record Return</button>
            </div>
          </form>
        )}
      </Modal>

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
