import { Fragment, useMemo, useState } from 'react';
import styles from '../../pages/Reports.module.css';
import type { SalesReport } from '../../types/api';
import { formatCairoTime, formatEgp, formatProductSnapshot } from '../../utils/formatters';
import { StatusBadge } from '../StatusBadge';
import { EmptyState, KpiCard, SegmentedBar } from './ReportWidgets';

const PAYMENT_COLORS: Record<string, string> = {
  cash: '#0f5c4d',
  card: '#0969da',
};

export function SalesReportView({ report }: { report: SalesReport }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const sales = report.sales ?? [];
  const paymentEntries = Object.entries(report.totalsByPaymentMethod ?? {});

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((sale) => {
      if (statusFilter !== 'all' && sale.saleStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(sale.saleId).toLowerCase().includes(q) ||
        sale.processedBy.toLowerCase().includes(q) ||
        sale.paymentMethod.toLowerCase().includes(q) ||
        sale.lines.some((line) => line.product.toLowerCase().includes(q))
      );
    });
  }, [sales, search, statusFilter]);

  function toggleRow(saleId: string) {
    setExpandedIds((prev) => ({ ...prev, [saleId]: !prev[saleId] }));
  }

  const segments = paymentEntries.map(([method, amount], index) => ({
    key: method,
    label: method.charAt(0).toUpperCase() + method.slice(1),
    value: Number(amount) || 0,
    displayValue: formatEgp(amount),
    color: PAYMENT_COLORS[method.toLowerCase()] ?? (index % 2 === 0 ? '#1a7f37' : '#9a6700'),
  }));

  return (
    <div className={styles.page}>
      <section className={styles.kpiGrid} aria-label="Sales key metrics">
        <KpiCard
          label="Transactions"
          value={report.saleCount}
          hint="All persisted sales in range"
          tone="info"
        />
        <KpiCard
          label="Gross Sales"
          value={formatEgp(report.grossSales ?? '0.00')}
          hint="Excludes voided transactions"
          tone="primary"
        />
        <KpiCard
          label="Total Refunds"
          value={formatEgp(report.totalRefunds ?? '0.00')}
          hint="Customer returns processed"
          tone={Number(report.totalRefunds) > 0 ? 'warn' : 'neutral'}
        />
        <KpiCard
          label="Net Sales"
          id="net-sales"
          value={formatEgp(report.netSales ?? '0.00')}
          hint="Gross sales minus refunds"
          tone="success"
        />
      </section>

      <SegmentedBar
        title="Revenue by Payment Method"
        segments={segments}
        emptyMessage="No completed non-voided sales were recorded in this period."
      />

      <section className={styles.sectionCard} aria-labelledby="sales-ledger-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <h2 id="sales-ledger-heading" className={styles.sectionTitle}>Sales Transactions</h2>
            <span className={styles.countChip}>{filteredSales.length}</span>
          </div>
          <div className={`row-actions ${styles.noPrint}`}>
            <input
              type="search"
              className={styles.searchInput}
              aria-label="Filter sales transactions"
              placeholder="Search sale #, cashier, or product..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter by sale status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="partially_refunded">Partially refunded</option>
              <option value="refunded">Refunded</option>
              <option value="voided">Voided</option>
            </select>
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <EmptyState
            symbol="▤"
            title="No sales transactions match"
            body={sales.length === 0 ? 'No sales exist in the selected date range.' : 'Adjust your search query or status filter.'}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sale #</th>
                  <th>Date &amp; Time</th>
                  <th>Processed By</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th className={styles.numCell}>Grand Total</th>
                  <th>Returns</th>
                  <th className={styles.noPrint}>Items</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.map((sale) => {
                  const idKey = String(sale.saleId);
                  const expanded = Boolean(expandedIds[idKey]);
                  return (
                    <Fragment key={idKey}>
                      <tr>
                        <td className={styles.mono}><strong>#{idKey}</strong></td>
                        <td>{formatCairoTime(sale.createdAt)}</td>
                        <td>{sale.processedBy}</td>
                        <td>
                          <strong>{sale.paymentMethod.toUpperCase()}</strong>
                          <span className={styles.tableSub}>{sale.paymentStatus}</span>
                        </td>
                        <td><StatusBadge status={sale.saleStatus} /></td>
                        <td className={styles.numCell}>
                          <strong>{formatEgp(sale.grandTotal)}</strong>
                          {Number(sale.subtotal) !== Number(sale.grandTotal) && (
                            <span className={styles.tableSub}>Sub: {formatEgp(sale.subtotal)}</span>
                          )}
                        </td>
                        <td>
                          {sale.returns.length > 0 ? (
                            <span className={`${styles.countChip} ${styles.countChipWarn}`}>
                              {sale.returns.length} return{sale.returns.length === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className={styles.tableSub}>None</span>
                          )}
                        </td>
                        <td className={styles.noPrint}>
                          <button
                            type="button"
                            className={styles.expandBtn}
                            aria-expanded={expanded}
                            onClick={() => toggleRow(idKey)}
                          >
                            <span>{expanded ? 'Hide' : 'Details'}</span>
                            <span aria-hidden="true">{expanded ? '▲' : '▼'}</span>
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className={styles.detailRow}>
                          <td colSpan={8}>
                            <div className={styles.detailGrid}>
                              <div className={styles.subPanel}>
                                <h3 className={styles.subPanelTitle}>Sold Line Items ({sale.lines.length})</h3>
                                <div className="table-wrap">
                                  <table>
                                    <thead>
                                      <tr>
                                        <th>Product</th>
                                        <th className={styles.numCell}>Qty</th>
                                        <th className={styles.numCell}>Unit Price</th>
                                        <th className={styles.numCell}>Line Total</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {sale.lines.map((line) => (
                                        <tr key={String(line.saleLineId)}>
                                          <td><strong>{formatProductSnapshot(line.product)}</strong></td>
                                          <td className={styles.numCell}>{line.quantity}</td>
                                          <td className={styles.numCell}>{formatEgp(line.unitPrice)}</td>
                                          <td className={styles.numCell}><strong>{formatEgp(line.lineTotal)}</strong></td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              {sale.returns.length > 0 && (
                                <div className={styles.subPanel}>
                                  <h3 className={styles.subPanelTitle}>Customer Returns ({sale.returns.length})</h3>
                                  {sale.returns.map((ret) => (
                                    <div key={String(ret.customerReturnId)} className={styles.receiptCard}>
                                      <div className={styles.receiptMeta}>
                                        <strong>Return #{ret.customerReturnId}</strong>
                                        <StatusBadge status={ret.returnStatus} />
                                      </div>
                                      <div className={styles.tableSub}>
                                        {formatCairoTime(ret.processedAt)} · Reason: {ret.reason}
                                      </div>
                                      <div className="table-wrap">
                                        <table>
                                          <thead>
                                            <tr>
                                              <th>Line #</th>
                                              <th className={styles.numCell}>Returned</th>
                                              <th className={styles.numCell}>Refund</th>
                                              <th>Disposition</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {ret.lines.map((rl, idx) => (
                                              <tr key={`${ret.customerReturnId}-${rl.saleLineId}-${idx}`}>
                                                <td className={styles.mono}>#{rl.saleLineId}</td>
                                                <td className={styles.numCell}>{rl.quantityReturned}</td>
                                                <td className={styles.numCell}>{formatEgp(rl.refundAmount)}</td>
                                                <td><code>{rl.stockDisposition}</code></td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
