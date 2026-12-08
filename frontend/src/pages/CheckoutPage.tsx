import React, { useState } from 'react';
import { ConfirmDialog } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiClientError } from '../services/apiClient';
import { pharmacyApi } from '../services/pharmacyApi';
import type { ProductSummary, Sale } from '../types/api';
import { createIdempotencyKey, formatCairoTime, formatEgp } from '../utils/formatters';

interface BasketItem {
  product: ProductSummary;
  quantity: string;
}

export function CheckoutPage() {
  const [searchQ, setSearchQ] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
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
    const res = await pharmacyApi.searchProducts(searchQ.trim(), 'partial', '', true);
    setResults(res.data.items);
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
      <div className="card">
        <div className="row-actions no-print" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          <h1>Receipt — Sale #{completedSale.id}</h1>
          <div className="row-actions">
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print Receipt</button>
            <button type="button" className="btn" onClick={() => setCompletedSale(null)}>New Sale</button>
          </div>
        </div>
        <p>
          <strong>Processed by:</strong> {completedSale.processedByName}<br />
          <strong>Date/Time:</strong> {formatCairoTime(completedSale.createdAt)}<br />
          <strong>Payment:</strong> {completedSale.paymentMethod.toUpperCase()} ({completedSale.paymentStatus})
        </p>
        <table>
          <thead>
            <tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Line Total</th><th>FEFO Batches Allocated</th></tr>
          </thead>
          <tbody>
            {completedSale.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.descriptionSnapshot}</td>
                <td>{l.quantity}</td>
                <td>{formatEgp(l.unitPriceSnapshot)}</td>
                <td>{formatEgp(l.lineTotal)}</td>
                <td>{l.allocations.map((a) => `${a.lotNumber} (exp ${a.expiryDate || 'N/A'}): ${a.quantityAllocated}`).join('; ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 style={{ textAlign: 'right', marginTop: 16 }}>Grand Total: {formatEgp(completedSale.grandTotal)}</h2>
      </div>
    );
  }

  return (
    <div>
      <h1>Point of Sale — Checkout</h1>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <form className="card" onSubmit={handleSearch} style={{ marginBottom: 16 }}>
        <div className="row-actions">
          <input
            aria-label="Search product to add"
            style={{ flex: 1, padding: '8px 10px' }}
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search by product name, generic, or code..."
          />
          <button type="submit" className="btn btn-primary">Find Product</button>
        </div>
        {results.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead>
                <tr><th>Product</th><th>Price</th><th>Saleable</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {results.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.brandName}</strong> {[p.strength, p.dosageForm, p.packSize].filter(Boolean).join(' · ')}</td>
                    <td>{formatEgp(p.salePrice)}</td>
                    <td>{p.saleableQuantity} {p.unitOfMeasure}</td>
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
        )}
      </form>

      <div className="card">
        <h2>Current Basket</h2>
        {basket.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)' }}>Search and add products to begin a walk-in or counter sale.</p>
        ) : (
          <>
            <table>
              <thead>
                <tr><th>Product</th><th>Quantity</th><th>Unit Price</th><th>Estimated Line</th><th /></tr>
              </thead>
              <tbody>
                {basket.map((item) => (
                  <tr key={item.product.id}>
                    <td>{[item.product.brandName, item.product.strength, item.product.dosageForm, item.product.packSize].filter(Boolean).join(' · ')}</td>
                    <td>
                      <input
                        aria-label={`Quantity for ${item.product.brandName}`}
                        type="number"
                        min="0.001"
                        step="1"
                        style={{ width: 90, padding: 6 }}
                        value={item.quantity}
                        onChange={(e) =>
                          setBasket((prev) => prev.map((x) => x.product.id === item.product.id ? { ...x, quantity: e.target.value } : x))
                        }
                      />
                    </td>
                    <td>{formatEgp(item.product.salePrice)}</td>
                    <td>{formatEgp(Number(item.product.salePrice) * Number(item.quantity || 0))}</td>
                    <td>
                      <button type="button" className="btn" onClick={() => setBasket((prev) => prev.filter((x) => x.product.id !== item.product.id))}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
              <div>
                <label htmlFor="paymentMethod" style={{ fontWeight: 600, marginRight: 8 }}>Payment Method (Single Tender):</label>
                <select id="paymentMethod" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'card')}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <strong>Estimated Total (backend authoritative, no tax/discount): {formatEgp(estimatedTotal)}</strong>
              </div>
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={handleCheckout}>
                {submitting ? 'Processing...' : 'Complete Atomic Checkout'}
              </button>
            </div>
          </>
        )}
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
