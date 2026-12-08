import { Fragment, useMemo, useState } from 'react';
import styles from '../../pages/Reports.module.css';
import type { PurchasingOrderReport, PurchasingReport } from '../../types/api';
import { formatCairoTime, formatEgp } from '../../utils/formatters';
import { StatusBadge } from '../StatusBadge';
import { EmptyState, KpiCard, SegmentedBar } from './ReportWidgets';

const ORDER_STATUS_META: Record<string, { label: string; color: string }> = {
  received: { label: 'Received', color: '#1a7f37' },
  partially_received: { label: 'Partially received', color: '#9a6700' },
  submitted: { label: 'Submitted', color: '#0969da' },
  draft: { label: 'Draft', color: '#6e7781' },
  cancelled: { label: 'Cancelled', color: '#b42318' },
};

function orderEstimatedTotal(order: PurchasingOrderReport): number {
  return order.lines.reduce(
    (sum, line) => sum + Number(line.quantityOrdered || 0) * Number(line.expectedUnitCost || 0),
    0,
  );
}

export function PurchasingReportView({ report }: { report: PurchasingReport }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const orders = report.orders ?? [];
  const countsByStatus = report.countsByStatus ?? {};

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.orderStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(order.purchaseOrderId).toLowerCase().includes(q) ||
        order.supplierName.toLowerCase().includes(q) ||
        order.orderedBy.toLowerCase().includes(q) ||
        (order.reference ?? '').toLowerCase().includes(q) ||
        order.lines.some((line) => line.brandName.toLowerCase().includes(q))
      );
    });
  }, [orders, search, statusFilter]);

  function toggleRow(poId: string) {
    setExpandedIds((prev) => ({ ...prev, [poId]: !prev[poId] }));
  }

  const receivedCount = (countsByStatus['received'] ?? 0) + (countsByStatus['partially_received'] ?? 0);
  const openCount = (countsByStatus['submitted'] ?? 0) + (countsByStatus['draft'] ?? 0);

  const segments = Object.entries(countsByStatus).map(([status, count]) => ({
    key: status,
    label: ORDER_STATUS_META[status]?.label ?? status.replaceAll('_', ' '),
    value: count,
    displayValue: `${count} order${count === 1 ? '' : 's'}`,
    color: ORDER_STATUS_META[status]?.color ?? '#0f5c4d',
  }));

  return (
    <div className={styles.page}>
      <section className={styles.kpiGrid} aria-label="Purchasing key metrics">
        <KpiCard
          label="Total Orders"
          value={report.totalOrders}
          hint="Purchase orders matching scope"
          tone="primary"
        />
        <KpiCard
          label="Estimated Order Value"
          value={formatEgp(report.estimatedOrderValue ?? '0.00')}
          hint="Sum of ordered qty × expected cost"
          tone="info"
        />
        <KpiCard
          label="Received / Partial"
          value={receivedCount}
          hint="Orders with recorded deliveries"
          tone="success"
        />
        <KpiCard
          label="Open / Draft"
          value={openCount}
          hint="Awaiting submission or delivery"
          tone={openCount > 0 ? 'warn' : 'neutral'}
        />
      </section>

      <SegmentedBar
        title="Orders by Status"
        segments={segments}
        emptyMessage="No purchase orders match the selected filters."
      />

      <section className={styles.sectionCard} aria-labelledby="purchasing-orders-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <h2 id="purchasing-orders-heading" className={styles.sectionTitle}>Purchase Orders &amp; Deliveries</h2>
            <span className={styles.countChip}>{filteredOrders.length}</span>
          </div>
          <div className={`row-actions ${styles.noPrint}`}>
            <input
              type="search"
              className={styles.searchInput}
              aria-label="Filter purchase orders"
              placeholder="Search PO #, supplier, ref, or item..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter by order status"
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
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <EmptyState
            symbol="▤"
            title="No purchase orders match"
            body={orders.length === 0 ? 'No purchase orders were found for this filter.' : 'Try adjusting your search or status filter.'}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PO #</th>
                  <th>Supplier</th>
                  <th>Ordered At</th>
                  <th>Expected Delivery</th>
                  <th>Status</th>
                  <th className={styles.numCell}>Est. Value</th>
                  <th>Receipts</th>
                  <th className={styles.noPrint}>Lines</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const idKey = String(order.purchaseOrderId);
                  const expanded = Boolean(expandedIds[idKey]);
                  const estTotal = orderEstimatedTotal(order);
                  return (
                    <Fragment key={idKey}>
                      <tr>
                        <td>
                          <span className={styles.mono}><strong>#{idKey}</strong></span>
                          {order.reference && <span className={styles.tableSub}>Ref: {order.reference}</span>}
                        </td>
                        <td>
                          <strong>{order.supplierName}</strong>
                          <span className={styles.tableSub}>By {order.orderedBy}</span>
                        </td>
                        <td>{formatCairoTime(order.orderedAt)}</td>
                        <td>{order.expectedDeliveryDate || '—'}</td>
                        <td><StatusBadge status={order.orderStatus} /></td>
                        <td className={styles.numCell}><strong>{formatEgp(estTotal)}</strong></td>
                        <td>
                          <span className={styles.countChip}>
                            {order.receipts.length} receipt{order.receipts.length === 1 ? '' : 's'}
                          </span>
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
                            {order.notes && (
                              <div className="alert alert-info" style={{ marginBottom: 12 }}>
                                <strong>Order notes:</strong> {order.notes}
                              </div>
                            )}
                            <div className={styles.detailGrid}>
                              <div className={styles.subPanel}>
                                <h3 className={styles.subPanelTitle}>Ordered Lines ({order.lines.length})</h3>
                                <div className="table-wrap">
                                  <table>
                                    <thead>
                                      <tr>
                                        <th>Product</th>
                                        <th className={styles.numCell}>Qty</th>
                                        <th className={styles.numCell}>Expected Cost</th>
                                        <th className={styles.numCell}>Line Est.</th>
                                        <th>Status</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {order.lines.map((line, idx) => (
                                        <tr key={`${idKey}-line-${idx}`}>
                                          <td><strong>{line.brandName}</strong></td>
                                          <td className={styles.numCell}>{line.quantityOrdered}</td>
                                          <td className={styles.numCell}>{formatEgp(line.expectedUnitCost)}</td>
                                          <td className={styles.numCell}>
                                            <strong>{formatEgp(Number(line.quantityOrdered) * Number(line.expectedUnitCost))}</strong>
                                          </td>
                                          <td><StatusBadge status={line.lineStatus} /></td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              <div className={styles.subPanel}>
                                <h3 className={styles.subPanelTitle}>Goods Receipts ({order.receipts.length})</h3>
                                {order.receipts.length === 0 ? (
                                  <EmptyState
                                    symbol="◷"
                                    title="No deliveries recorded"
                                    body="Goods receipts will appear here once stock is received against this order."
                                  />
                                ) : (
                                  order.receipts.map((receipt) => (
                                    <div key={String(receipt.goodsReceiptId)} className={styles.receiptCard}>
                                      <div className={styles.receiptMeta}>
                                        <strong>Receipt #{receipt.goodsReceiptId}</strong>
                                        <StatusBadge status={receipt.status} />
                                      </div>
                                      <div className={styles.tableSub}>
                                        {formatCairoTime(receipt.receivedAt)} · Received by {receipt.receivedBy}
                                        {receipt.supplierDocumentReference ? ` · Doc: ${receipt.supplierDocumentReference}` : ''}
                                      </div>
                                      <div className="table-wrap">
                                        <table>
                                          <thead>
                                            <tr>
                                              <th>Product</th>
                                              <th>Lot</th>
                                              <th>Expiry</th>
                                              <th className={styles.numCell}>Qty</th>
                                              <th className={styles.numCell}>Unit Cost</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {receipt.lines.map((rl, rIdx) => (
                                              <tr key={`${receipt.goodsReceiptId}-${rIdx}`}>
                                                <td>
                                                  <strong>{rl.brandName}</strong>
                                                  {rl.discrepancyReason && (
                                                    <span className={styles.tableSub} style={{ color: 'var(--color-danger)' }}>
                                                      Discrepancy: {rl.discrepancyReason}
                                                    </span>
                                                  )}
                                                </td>
                                                <td><code>{rl.lotNumber}</code></td>
                                                <td>{rl.expiryDate || 'N/A'}</td>
                                                <td className={styles.numCell}><strong>{rl.quantityReceived}</strong></td>
                                                <td className={styles.numCell}>{formatEgp(rl.unitCost)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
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
