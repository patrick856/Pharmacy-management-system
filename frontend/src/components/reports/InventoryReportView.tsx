import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import styles from '../../pages/Reports.module.css';
import { pharmacyApi } from '../../services/pharmacyApi';
import type { InventoryBlockedItem, InventoryReport } from '../../types/api';
import { canReleaseQuarantinedBatch } from '../../utils/batches';
import { formatEgp } from '../../utils/formatters';
import { PromptDialog } from '../Modal';
import { StatusBadge } from '../StatusBadge';
import { EmptyState, KpiCard } from './ReportWidgets';

type InventoryTab = 'all' | 'low-stock' | 'near-expiry' | 'blocked';

function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target.getTime() - todayUtc) / 86_400_000);
}

export function InventoryReportView({ report, onBatchReleased }: { report: InventoryReport; onBatchReleased: () => void }) {
  const { user } = useAuth();
  const canManageBatches = user?.role === 'Admin';
  const [params, setParams] = useSearchParams();
  const section = params.get('section');
  const activeTab = section === 'low-stock' || section === 'near-expiry' || section === 'blocked' ? section : 'all';
  const [search, setSearch] = useState('');
  const [releaseTarget, setReleaseTarget] = useState<InventoryBlockedItem | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState('');

  function setActiveTab(tab: InventoryTab) {
    const next = new URLSearchParams(params);
    if (tab === 'all') next.delete('section');
    else next.set('section', tab);
    setParams(next);
  }

  async function releaseBatch(reason: string) {
    if (!releaseTarget || releasing) return;
    setReleasing(true);
    setReleaseTarget(null);
    setReleaseError('');
    try {
      await pharmacyApi.approveRelease(releaseTarget.batchId, reason || undefined);
      onBatchReleased();
    } catch (err) {
      setReleaseError(err instanceof Error ? err.message : 'Could not release the batch.');
    } finally {
      setReleasing(false);
    }
  }

  const lowStock = report.lowStock ?? [];
  const nearExpiry = report.nearExpiry ?? [];
  const blocked = report.blocked ?? [];

  const q = search.trim().toLowerCase();

  const filteredLowStock = useMemo(
    () =>
      !q
        ? lowStock
        : lowStock.filter(
            (item) =>
              item.brandName.toLowerCase().includes(q) ||
              item.productId.toLowerCase().includes(q) ||
              item.unitOfMeasure.toLowerCase().includes(q),
          ),
    [lowStock, q],
  );

  const filteredNearExpiry = useMemo(
    () =>
      !q
        ? nearExpiry
        : nearExpiry.filter(
            (item) =>
              item.productName.toLowerCase().includes(q) ||
              item.lotNumber.toLowerCase().includes(q) ||
              item.batchId.toLowerCase().includes(q),
          ),
    [nearExpiry, q],
  );

  const filteredBlocked = useMemo(
    () =>
      !q
        ? blocked
        : blocked.filter(
            (item) =>
              item.productName.toLowerCase().includes(q) ||
              item.lotNumber.toLowerCase().includes(q) ||
              item.status.toLowerCase().includes(q) ||
              item.batchId.toLowerCase().includes(q),
          ),
    [blocked, q],
  );

  const showSection = (section: Exclude<InventoryTab, 'all'>) =>
    activeTab === 'all' || activeTab === section;

  const totalAlerts = report.lowStockCount + report.nearExpiryCount + report.blockedCount;

  return (
    <div className={styles.page}>
      <section className={styles.kpiGrid} aria-label="Inventory key metrics">
        <KpiCard
          id="saleable-valuation"
          label="Saleable Valuation"
          value={formatEgp(report.saleableValuation ?? '0.00')}
          hint="Eligible non-expired stock at unit cost"
          tone="primary"
        />
        <KpiCard
          label="Low Stock Products"
          value={report.lowStockCount}
          hint={report.lowStockCount > 0 ? 'Active items at or below threshold' : 'All active items stocked'}
          tone={report.lowStockCount > 0 ? 'warn' : 'success'}
        />
        <KpiCard
          label="Near-Expiry Batches"
          value={report.nearExpiryCount}
          hint={report.nearExpiryCount > 0 ? 'Batches approaching expiry window' : 'No upcoming expiries'}
          tone={report.nearExpiryCount > 0 ? 'warn' : 'success'}
        />
        <KpiCard
          label="Blocked / Expired Lots"
          value={report.blockedCount}
          hint={report.blockedCount > 0 ? 'Excluded from checkout & FEFO' : 'No blocked stock'}
          tone={report.blockedCount > 0 ? 'danger' : 'success'}
        />
      </section>

      <div className={`${styles.tabsBar} ${styles.noPrint}`}>
        <div className={styles.tabs} role="tablist" aria-label="Inventory sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`${styles.tabBtn} ${activeTab === 'all' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <span>All Sections</span>
            <span className={styles.countChip}>{totalAlerts}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'low-stock'}
            className={`${styles.tabBtn} ${activeTab === 'low-stock' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('low-stock')}
          >
            <span>Low Stock</span>
            <span className={styles.countChip}>{lowStock.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'near-expiry'}
            className={`${styles.tabBtn} ${activeTab === 'near-expiry' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('near-expiry')}
          >
            <span>Near Expiry</span>
            <span className={styles.countChip}>{nearExpiry.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'blocked'}
            className={`${styles.tabBtn} ${activeTab === 'blocked' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('blocked')}
          >
            <span>Blocked</span>
            <span className={styles.countChip}>{blocked.length}</span>
          </button>
        </div>

        <input
          type="search"
          className={styles.searchInput}
          aria-label="Filter inventory report"
          placeholder="Filter by product, lot, or ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {showSection('low-stock') && (
        <section className={styles.sectionCard} aria-labelledby="inv-low-stock-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleGroup}>
              <h2 id="inv-low-stock-heading" className={styles.sectionTitle}>Low Stock Products</h2>
              <span className={`${styles.countChip} ${filteredLowStock.length > 0 ? styles.countChipWarn : styles.countChipOk}`}>
                {filteredLowStock.length}
              </span>
            </div>
            <Link to="/purchase-orders" className={`btn ${styles.noPrint}`}>Create Purchase Order</Link>
          </div>

          {filteredLowStock.length === 0 ? (
            <EmptyState
              title={q ? 'No matching low-stock products' : 'No low-stock alerts'}
              body={q ? 'Try clearing your filter to see all low-stock items.' : 'Every active product currently meets minimum stock levels.'}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product ID</th>
                    <th>Brand Name</th>
                    <th>Unit</th>
                    <th className={styles.numCell}>Saleable Qty</th>
                    <th>Stock Level</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLowStock.map((item) => {
                    const qty = Number(item.saleableQuantity);
                    const isOut = Number.isFinite(qty) && qty <= 0;
                    return (
                      <tr key={item.productId}>
                        <td className={styles.mono}>#{item.productId}</td>
                        <td>
                          <Link to={`/products/${item.productId}`}>
                            <strong>{item.brandName}</strong>
                          </Link>
                        </td>
                        <td>{item.unitOfMeasure}</td>
                        <td className={styles.numCell}>
                          <strong>{item.saleableQuantity}</strong>
                        </td>
                        <td>
                          {isOut ? (
                            <StatusBadge status="out_of_stock" />
                          ) : (
                            <span className={`${styles.countChip} ${styles.countChipWarn}`}>Low stock</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showSection('near-expiry') && (
        <section className={styles.sectionCard} aria-labelledby="inv-near-expiry-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleGroup}>
              <h2 id="inv-near-expiry-heading" className={styles.sectionTitle}>Near-Expiry Batches</h2>
              <span className={`${styles.countChip} ${filteredNearExpiry.length > 0 ? styles.countChipWarn : styles.countChipOk}`}>
                {filteredNearExpiry.length}
              </span>
            </div>
          </div>

          {filteredNearExpiry.length === 0 ? (
            <EmptyState
              title={q ? 'No matching near-expiry batches' : 'No near-expiry batches'}
              body={q ? 'Try another search term.' : 'No active saleable batches fall within the near-expiry window.'}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Batch ID</th>
                    <th>Product</th>
                    <th>Lot Number</th>
                    <th>Expiry Date</th>
                    <th className={styles.numCell}>Available Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNearExpiry.map((item) => {
                    const days = daysUntil(item.expiryDate);
                    return (
                      <tr key={item.batchId}>
                        <td className={styles.mono}>#{item.batchId}</td>
                        <td><strong>{item.productName}</strong></td>
                        <td><code>{item.lotNumber}</code></td>
                        <td>
                          <span>{item.expiryDate}</span>
                          {days !== null && (
                            <span className={styles.tableSub}>
                              {days <= 0 ? 'Expires today' : `${days} day${days === 1 ? '' : 's'} remaining`}
                            </span>
                          )}
                        </td>
                        <td className={styles.numCell}><strong>{item.quantityAvailable}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showSection('blocked') && (
        <section className={styles.sectionCard} aria-labelledby="inv-blocked-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleGroup}>
              <h2 id="inv-blocked-heading" className={styles.sectionTitle}>Blocked &amp; Expired Lots</h2>
              <span className={`${styles.countChip} ${filteredBlocked.length > 0 ? styles.countChipDanger : styles.countChipOk}`}>
                {filteredBlocked.length}
              </span>
            </div>
          </div>

          {releaseError && <div className="alert alert-error" role="alert">{releaseError}</div>}
          {filteredBlocked.length === 0 ? (
            <EmptyState
              title={q ? 'No matching blocked batches' : 'No blocked batches'}
              body={q ? 'Try clearing the search query.' : 'No quarantined, recalled, or expired stock batches were found.'}
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Batch ID</th>
                    <th>Product</th>
                    <th>Lot Number</th>
                    <th>Status</th>
                    <th>Expiry Date</th>
                    <th className={styles.numCell}>Qty</th>
                    <th>Release Request</th>
                    {canManageBatches && <th className={styles.noPrint}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredBlocked.map((item) => (
                    <tr key={item.batchId}>
                      <td className={styles.mono}>#{item.batchId}</td>
                      <td><strong>{item.productName}</strong></td>
                      <td><code>{item.lotNumber}</code></td>
                      <td><StatusBadge status={item.status} /></td>
                      <td>{item.expiryDate || 'N/A'}</td>
                      <td className={styles.numCell}><strong>{item.quantityAvailable}</strong></td>
                      <td>
                        {item.releaseRequested ? (
                          <span className={`${styles.countChip} ${styles.countChipWarn}`}>Release requested</span>
                        ) : (
                          <span className={styles.tableSub}>Not requested</span>
                        )}
                      </td>
                      {canManageBatches && (
                        <td className={styles.noPrint}>
                          {canReleaseQuarantinedBatch(item) && (
                            <button type="button" className="btn btn-primary" disabled={releasing} onClick={() => setReleaseTarget(item)}>
                              {item.releaseRequested ? 'Approve Release' : 'Release Batch'}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <PromptDialog
        open={canManageBatches && Boolean(releaseTarget)}
        title={releaseTarget?.releaseRequested ? 'Approve Batch Release' : 'Release Batch'}
        subtitle={releaseTarget ? `${releaseTarget.productName} · Lot ${releaseTarget.lotNumber}` : undefined}
        label="Audit reason (optional)"
        required={false}
        multiline
        confirmLabel={releaseTarget?.releaseRequested ? 'Approve Release' : 'Release Batch'}
        onCancel={() => setReleaseTarget(null)}
        onConfirm={(reason) => void releaseBatch(reason)}
      />
    </div>
  );
}
