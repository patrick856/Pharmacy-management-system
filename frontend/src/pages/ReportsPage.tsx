import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { ReportHeader, ReportLoadingSkeleton } from '../components/reports/ReportWidgets';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import type {
  InventoryReport,
  PrescriptionAggregateQueue,
  PurchasingReport,
  SalesReport,
} from '../types/api';
import { formatCairoTime, formatEgp } from '../utils/formatters';
import styles from './Reports.module.css';

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function ReportsPage() {
  const { user } = useAuth();
  const [inv, setInv] = useState<InventoryReport | null>(null);
  const [sales, setSales] = useState<SalesReport | null>(null);
  const [purchasing, setPurchasing] = useState<PurchasingReport | null>(null);
  const [rxQueue, setRxQueue] = useState<PrescriptionAggregateQueue | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preset, setPreset] = useState<DatePreset>('all');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rangeQuery, setRangeQuery] = useState('');

  const canSeeFinancialAndQueue = user?.role === 'Admin' || user?.role === 'Pharmacist';

  const loadReports = useCallback(
    async (nextFrom: string, nextTo: string) => {
      if (!user) return;
      setError(null);
      setLoading(true);
      const results = await Promise.allSettled([
        pharmacyApi.getInventoryReport(),
        canSeeFinancialAndQueue ? pharmacyApi.getSalesReport(nextFrom, nextTo) : Promise.resolve(null),
        canSeeFinancialAndQueue ? pharmacyApi.getPurchasingReport(nextFrom, nextTo) : Promise.resolve(null),
        canSeeFinancialAndQueue ? pharmacyApi.getPrescriptionWorkQueueReport() : Promise.resolve(null),
      ]);

      const params = new URLSearchParams();
      if (nextFrom) params.set('from', nextFrom);
      if (nextTo) params.set('to', nextTo);
      setRangeQuery(params.toString());

      if (results[0].status === 'fulfilled') setInv(results[0].value.data);
      if (results[1].status === 'fulfilled' && results[1].value) setSales(results[1].value.data);
      if (results[2].status === 'fulfilled' && results[2].value) setPurchasing(results[2].value.data);
      if (results[3].status === 'fulfilled' && results[3].value) setRxQueue(results[3].value.data);

      const failed = results.find((r) => r.status === 'rejected');
      if (failed?.status === 'rejected') {
        setError(failed.reason instanceof Error ? failed.reason.message : 'One or more reports could not be loaded.');
      }
      setLoading(false);
    },
    [user, canSeeFinancialAndQueue],
  );

  useEffect(() => {
    if (user) {
      void loadReports(from, to);
    }
    // Initial load when user context becomes available
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  function applyPreset(nextPreset: Exclude<DatePreset, 'custom'>) {
    let nextFrom = '';
    let nextTo = '';
    if (nextPreset === 'today') {
      nextFrom = isoDateDaysAgo(0);
      nextTo = isoDateDaysAgo(0);
    } else if (nextPreset === '7d') {
      nextFrom = isoDateDaysAgo(6);
      nextTo = isoDateDaysAgo(0);
    } else if (nextPreset === '30d') {
      nextFrom = isoDateDaysAgo(29);
      nextTo = isoDateDaysAgo(0);
    }
    setPreset(nextPreset);
    setFrom(nextFrom);
    setTo(nextTo);
    void loadReports(nextFrom, nextTo);
  }

  const querySuffix = rangeQuery ? `?${rangeQuery}` : '';
  const hasAnyData = Boolean(inv || sales || purchasing || rxQueue);

  return (
    <div className={styles.page}>
      <ReportHeader
        title="Operational Reports"
        subtitle="Role-filtered operational insights derived from live SQL Server records."
        generatedAt={inv?.generatedAt ?? sales?.generatedAt ?? purchasing?.generatedAt}
        currencyCode={inv?.currencyCode ?? sales?.currencyCode ?? purchasing?.currencyCode ?? 'EGP'}
        actions={
          <button
            type="button"
            className="btn"
            onClick={() => window.print()}
          >
            Print Summary
          </button>
        }
      />

      <section className={`${styles.toolbar} ${styles.noPrint}`} aria-label="Report date range filters">
        <div className={styles.presets} role="group" aria-label="Quick date presets">
          <button
            type="button"
            className={`${styles.presetBtn} ${preset === 'all' ? styles.presetBtnActive : ''}`}
            onClick={() => applyPreset('all')}
          >
            All dates
          </button>
          <button
            type="button"
            className={`${styles.presetBtn} ${preset === 'today' ? styles.presetBtnActive : ''}`}
            onClick={() => applyPreset('today')}
          >
            Today
          </button>
          <button
            type="button"
            className={`${styles.presetBtn} ${preset === '7d' ? styles.presetBtnActive : ''}`}
            onClick={() => applyPreset('7d')}
          >
            Last 7 days
          </button>
          <button
            type="button"
            className={`${styles.presetBtn} ${preset === '30d' ? styles.presetBtnActive : ''}`}
            onClick={() => applyPreset('30d')}
          >
            Last 30 days
          </button>
        </div>

        <form
          className={styles.toolbarGroup}
          onSubmit={(e) => {
            e.preventDefault();
            void loadReports(from, to);
          }}
        >
          <label className={styles.inlineField}>
            <span>From</span>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setPreset('custom');
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className={styles.inlineField}>
            <span>To</span>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setPreset('custom');
                setTo(e.target.value);
              }}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Loading…' : 'Refresh reports'}
          </button>
        </form>
      </section>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
          {error}
        </div>
      )}

      {loading && !hasAnyData && <ReportLoadingSkeleton />}

      {!loading && !error && !hasAnyData && (
        <div className="card">No report data is available.</div>
      )}

      {hasAnyData && (
        <div className={styles.hubGrid}>
          {inv && (
            <article className={styles.hubCard}>
              <div>
                <div className={styles.hubCardHeader}>
                  <div>
                    <span className={styles.hubCardEyebrow}>Stock &amp; Valuation</span>
                    <h2 className={styles.hubCardTitle}>Inventory Report</h2>
                  </div>
                  <span className={styles.metaPill}>Live snapshot</span>
                </div>

                <div className={styles.hubHero} style={{ marginTop: 14 }}>
                  <span className={styles.hubHeroLabel}>Saleable Valuation</span>
                  <span className={styles.hubHeroValue}>{formatEgp(inv.saleableValuation ?? '0.00')}</span>
                </div>

                <div className={styles.hubMetricsRow} style={{ marginTop: 14 }}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Low Stock</span>
                    <span className={styles.miniStatValue}>{inv.lowStockCount}</span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Near Expiry</span>
                    <span className={styles.miniStatValue}>{inv.nearExpiryCount}</span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Blocked</span>
                    <span className={styles.miniStatValue}>{inv.blockedCount}</span>
                  </div>
                </div>
              </div>

              <div className={styles.hubFooter}>
                <span className={styles.tableSub}>Updated {formatCairoTime(inv.generatedAt)}</span>
                <Link to={`/reports/inventory${querySuffix}`} className="btn btn-primary">
                  View full report
                </Link>
              </div>
            </article>
          )}

          {sales && (
            <article className={styles.hubCard}>
              <div>
                <div className={styles.hubCardHeader}>
                  <div>
                    <span className={styles.hubCardEyebrow}>Revenue &amp; Returns</span>
                    <h2 className={styles.hubCardTitle}>Sales Summary</h2>
                  </div>
                  <span className={styles.metaPill}>{sales.saleCount} sales</span>
                </div>

                <div className={styles.hubHero} style={{ marginTop: 14 }}>
                  <span className={styles.hubHeroLabel}>Net Sales</span>
                  <span className={styles.hubHeroValue}>{formatEgp(sales.netSales ?? '0.00')}</span>
                </div>

                <div className={styles.hubMetricsRow} style={{ marginTop: 14 }}>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Gross Sales</span>
                    <span className={styles.miniStatValue}>{formatEgp(sales.grossSales ?? '0.00')}</span>
                  </div>
                  <div className={styles.miniStat}>
                    <span className={styles.miniStatLabel}>Refunds</span>
                    <span className={styles.miniStatValue}>{formatEgp(sales.totalRefunds ?? '0.00')}</span>
                  </div>
                </div>

                {Object.keys(sales.totalsByPaymentMethod ?? {}).length > 0 && (
                  <div className={styles.chipList} style={{ marginTop: 12 }}>
                    {Object.entries(sales.totalsByPaymentMethod).map(([method, amount]) => (
                      <span key={method} className={styles.metaPill}>
                        {method.toUpperCase()}: {formatEgp(amount)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.hubFooter}>
                <span className={styles.tableSub}>
                  {from || to ? `${from || 'Start'} → ${to || 'Today'}` : 'All recorded dates'}
                </span>
                <Link to={`/reports/sales${querySuffix}`} className="btn btn-primary">
                  View full report
                </Link>
              </div>
            </article>
          )}

          {purchasing && (
            <article className={styles.hubCard}>
              <div>
                <div className={styles.hubCardHeader}>
                  <div>
                    <span className={styles.hubCardEyebrow}>Procurement &amp; Receipts</span>
                    <h2 className={styles.hubCardTitle}>Purchasing Summary</h2>
                  </div>
                  <span className={styles.metaPill}>{purchasing.totalOrders} orders</span>
                </div>

                <div className={styles.hubHero} style={{ marginTop: 14 }}>
                  <span className={styles.hubHeroLabel}>Estimated Order Value</span>
                  <span className={styles.hubHeroValue}>{formatEgp(purchasing.estimatedOrderValue ?? '0.00')}</span>
                </div>

                <div className={styles.chipList} style={{ marginTop: 14 }}>
                  {Object.entries(purchasing.countsByStatus ?? {}).length > 0 ? (
                    Object.entries(purchasing.countsByStatus).map(([status, count]) => (
                      <span key={status} className={styles.metaPill}>
                        <StatusBadge status={status} />
                        <strong>{count}</strong>
                      </span>
                    ))
                  ) : (
                    <span className={styles.tableSub}>No purchase orders in this period.</span>
                  )}
                </div>
              </div>

              <div className={styles.hubFooter}>
                <span className={styles.tableSub}>
                  {from || to ? `${from || 'Start'} → ${to || 'Today'}` : 'All recorded dates'}
                </span>
                <Link to={`/reports/purchasing${querySuffix}`} className="btn btn-primary">
                  View full report
                </Link>
              </div>
            </article>
          )}

          {canSeeFinancialAndQueue && (
            <article className={styles.hubCard}>
              <div>
                <div className={styles.hubCardHeader}>
                  <div>
                    <span className={styles.hubCardEyebrow}>Aggregate Workflow</span>
                    <h2 className={styles.hubCardTitle}>Prescription Work Queue</h2>
                  </div>
                  <span className={styles.metaPill}>Privacy-filtered</span>
                </div>

                <div className={styles.hubHero} style={{ marginTop: 14 }}>
                  <span className={styles.hubHeroLabel}>Total Prescriptions</span>
                  <span className={styles.hubHeroValue}>{rxQueue ? rxQueue.totalCount : '—'}</span>
                </div>

                <div className={styles.chipList} style={{ marginTop: 14 }}>
                  {rxQueue && Object.entries(rxQueue.countsByStatus ?? {}).length > 0 ? (
                    Object.entries(rxQueue.countsByStatus).map(([status, count]) => (
                      <span key={status} className={styles.metaPill}>
                        <StatusBadge status={status} />
                        <strong>{count}</strong>
                      </span>
                    ))
                  ) : (
                    <span className={styles.tableSub}>Aggregate counts by workflow status.</span>
                  )}
                </div>
              </div>

              <div className={styles.hubFooter}>
                <span className={styles.tableSub}>No patient identifiers exposed</span>
                <Link to="/reports/prescription-work-queue" className="btn btn-primary">
                  View full report
                </Link>
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
