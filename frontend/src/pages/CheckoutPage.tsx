import React, { useState } from 'react';
import { ConfirmDialog } from '../components/Modal';
import { EmptyState, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { ApiClientError } from '../services/apiClient';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { ProductSummary, Sale } from '../types/api';
import { createIdempotencyKey, formatCairoTime, formatEgp, formatProductSnapshot } from '../utils/formatters';

interface BasketItem {
  product: ProductSummary;
  quantity: string;
}

export function CheckoutPage() {
  const [searchQ, setSearchQ] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
  const [searched, setSearched] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card'>('cash');
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setError(null);
    const res = await pharmacyApi.searchProducts(searchQ.trim(), 'partial', '', true, 5);
    setResults(res.data.items);
    setSearched(true);
  }

  function addToBasket(product: ProductSummary) {
    setBasket((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) => i.product.id === product.id ? { ...i, quantity: String(Number(i.quantity) + 1) } : i);
      }
      return [...prev, { product, quantity: '1' }];
    });
  }

  const estimatedTotal = basket.reduce((sum, i) => sum + Number(i.product.salePrice) * Number(i.quantity || 0), 0);

  function handleCheckout() {
    if (basket.length === 0) return;
    setConfirmOpen(true);
  }

  async function confirmCheckout() {
    if (basket.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await pharmacyApi.checkout(
        {
          customerId: null,
          lines: basket.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
          paymentMethod,
        },
        createIdempotencyKey()
      );
      setCompletedSale(res.data);
      setBasket([]);
      setConfirmOpen(false);
    } catch (err) {
      setConfirmOpen(false);
      setError(err instanceof ApiClientError ? err.message : 'Checkout failed. No partial sale or stock change was committed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (completedSale) {
    return (
      <div className={pageStyles.page}>
        <PageHeader
          eyebrow="Sale Completed"
          title={`Receipt — Sale #${completedSale.id}`}
          subtitle={`Processed by ${completedSale.processedByName} · ${formatCairoTime(completedSale.createdAt)}`}
          meta={
            <>
              <span className={`${pageStyles.metaPill} ${pageStyles.metaPillStrong}`}>
                {completedSale.paymentMethod.toUpperCase()} ({completedSale.paymentStatus})
              </span>
              <StatusBadge status={completedSale.saleStatus} />
            </>
          }
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print Receipt</button>
              <button type="button" className="btn" onClick={() => setCompletedSale(null)}>New Sale</button>
            </>
          }
        />

        <section className={pageStyles.kpiGrid}>
          <StatCard label="Subtotal" value={formatEgp(completedSale.subtotal)} tone="neutral" />
          <StatCard label="Grand Total" value={formatEgp(completedSale.grandTotal)} hint="FEFO batch stock allocated" tone="success" />
          <StatCard label="Line Items" value={completedSale.lines.length} tone="primary" />
        </section>

        <SectionCard title="Allocated Line Items" count={completedSale.lines.length}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Item</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Unit Price</th><th style={{ textAlign: 'right' }}>Line Total</th><th>FEFO Batches Allocated</th></tr>
              </thead>
              <tbody>
                {completedSale.lines.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{formatProductSnapshot(l.descriptionSnapshot)}</strong></td>
                    <td style={{ textAlign: 'right' }}>{l.quantity}</td>
                    <td style={{ textAlign: 'right' }}>{formatEgp(l.unitPriceSnapshot)}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatEgp(l.lineTotal)}</strong></td>
                    <td>{l.allocations.map((a) => `${a.lotNumber} (exp ${a.expiryDate || 'N/A'}): ${a.quantityAllocated}`).join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Pharmacist Counter"
        title="Point of Sale — Checkout"
        subtitle="Add in-stock items to the basket and commit atomic FEFO sales."
        meta={
          <span className={`${pageStyles.metaPill} ${pageStyles.metaPillStrong}`}>
            Basket Total: {formatEgp(estimatedTotal)}
          </span>
        }
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}

      <div className={pageStyles.splitGrid}>
        <SectionCard title="Product Lookup" count={results.length}>
          <form onSubmit={handleSearch} className="row-actions">
            <input
              aria-label="Search product to add"
              style={{ flex: 1 }}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search by product name, generic, or code..."
            />
            <button type="submit" className="btn btn-primary">Find Product</button>
          </form>

          {results.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Product</th><th style={{ textAlign: 'right' }}>Price</th><th style={{ textAlign: 'right' }}>Saleable</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {results.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.brandName}</strong> {p.strength} {p.dosageForm}</td>
                      <td style={{ textAlign: 'right' }}>{formatEgp(p.salePrice)}</td>
                      <td style={{ textAlign: 'right' }}>{p.saleableQuantity} {p.unitOfMeasure}</td>
                      <td><StatusBadge status={p.availability} /></td>
                      <td>
                        <button type="button" className="btn" disabled={p.availability !== 'in_stock'} onClick={() => addToBasket(p)}>
                          Add
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              symbol="⌕"
              title={searched ? 'No products matched' : 'Search to add products'}
              body={searched ? 'Try another brand, generic name, or product code.' : 'Use the search bar above to look up active products with saleable stock.'}
            />
          )}
        </SectionCard>

        <SectionCard title="Current Basket" count={basket.length} countTone={basket.length > 0 ? 'ok' : undefined}>
          {basket.length === 0 ? (
            <EmptyState
              symbol="+"
              title="Basket is empty"
              body="Search and add products from the left panel to begin a walk-in or counter sale."
            />
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Product</th><th>Qty</th><th style={{ textAlign: 'right' }}>Est. Line</th><th /></tr>
                  </thead>
                  <tbody>
                    {basket.map((item) => (
                      <tr key={item.product.id}>
                        <td>
                          <strong>{item.product.brandName}</strong> {item.product.strength}
                          <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                            {formatEgp(item.product.salePrice)} each
                          </div>
                        </td>
                        <td>
                          <input
                            aria-label={`Quantity for ${item.product.brandName}`}
                            type="number"
                            min="0.001"
                            step="1"
                            style={{ width: 82 }}
                            value={item.quantity}
                            onChange={(e) =>
                              setBasket((prev) => prev.map((x) => x.product.id === item.product.id ? { ...x, quantity: e.target.value } : x))
                            }
                          />
                        </td>
                        <td style={{ textAlign: 'right' }}><strong>{formatEgp(Number(item.product.salePrice) * Number(item.quantity || 0))}</strong></td>
                        <td>
                          <button type="button" className="btn" onClick={() => setBasket((prev) => prev.filter((x) => x.product.id !== item.product.id))}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={pageStyles.subBox}>
                <div className="inline-fields" style={{ justifyContent: 'space-between' }}>
                  <label>
                    Payment Method (Single Tender)
                    <select id="paymentMethod" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'card')}>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                    </select>
                  </label>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                      Estimated Total
                    </div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                      {formatEgp(estimatedTotal)}
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting} onClick={handleCheckout}>
                  {submitting ? 'Processing...' : 'Complete Atomic Checkout'}
                </button>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Atomic Checkout"
        confirmLabel="Confirm & Complete Sale"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmCheckout()}
        message={
          <div>
            <p style={{ marginTop: 0 }}>
              Complete sale for <strong>{basket.length}</strong> item{basket.length === 1 ? '' : 's'} totaling{' '}
              <strong>{formatEgp(estimatedTotal)}</strong> via <strong>{paymentMethod.toUpperCase()}</strong>?
            </p>
            <p style={{ marginBottom: 0, color: 'var(--color-text-muted)', fontSize: '0.88rem' }}>
              Stock will be allocated automatically in a single atomic transaction using FEFO (First-Expired, First-Out).
            </p>
          </div>
        }
      />
    </div>
  );
}
