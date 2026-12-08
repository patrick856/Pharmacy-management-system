import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { SegmentedBar } from '../components/reports/ReportWidgets';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import styles from './DashboardPage.module.css';
import type { AdminDashboard, InventoryReport, PharmacistDashboard } from '../types/api';
import { formatCairoTime, formatEgp } from '../utils/formatters';

const RX_COLORS: Record<string, string> = {
  pending_review: '#9a6700',
  ready: '#1a7f37',
  partially_dispensed: '#0969da',
  awaiting_stock: '#d97706',
  awaiting_clarification: '#b42318',
};

const ORDERS = [
  ['draft', 'Drafts'],
  ['submitted', 'Awaiting Delivery'],
  ['partially_received', 'Partially Received'],
  ['received', 'Fully Received'],
  ['cancelled', 'Cancelled'],
];

function NetSalesChart({ days }: { days: AdminDashboard['dailyNetSales'] }) {
  const amounts = days.map((day) => Number(day.netSales));
  const high = Math.max(0, ...amounts);
  const low = Math.min(0, ...amounts);
  const range = high - low || 1;
  const baseline = high || low ? high / range * 100 : 100;
  const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <>
      <p className={styles.period}>EGP · Last 14 days, including today. Refunds count on the day they were processed.</p>
      <div className={styles.chartScroll}>
        <ol className={styles.chart} aria-label="Daily net sales">
          {days.map(({ date, netSales }, index) => {
            const day = dayFormat.format(new Date(date));
            const amount = amounts[index];
            const label = day + ': ' + formatEgp(netSales);
            return (
              <li key={date} className={styles.chartDay} tabIndex={0} aria-label={label} title={label}>
                <span className={styles.chartValue} aria-hidden="true">{formatEgp(netSales)}</span>
                <span className={styles.plot} aria-hidden="true">
                  <span className={styles.zeroLine} style={{ top: baseline + '%' }} />
                  <span
                    className={amount < 0 ? styles.negativeBar : styles.positiveBar}
                    style={{
                      top: (high - Math.max(0, amount)) / range * 100 + '%',
                      height: Math.abs(amount) / range * 100 + '%',
                    }}
                  />
                </span>
                <time dateTime={date}>{day}</time>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role;
  const isAdmin = role === 'Admin';
  const [inventoryReport, setInventoryReport] = useState<InventoryReport | null>(null);
  const [admin, setAdmin] = useState<AdminDashboard | null>(null);
  const [pharmacist, setPharmacist] = useState<PharmacistDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!role) return;
    let active = true;
    setLoading(true);
    setError(null);
    const requests = role === 'Admin'
      ? [
          pharmacyApi.getInventoryReport().then(({ data }) => { if (active) setInventoryReport(data); }),
          pharmacyApi.getAdminDashboard().then(({ data }) => { if (active) setAdmin(data); }),
        ]
      : [pharmacyApi.getPharmacistDashboard().then(({ data }) => { if (active) setPharmacist(data); })];
    void Promise.allSettled(requests).then((results) => {
      if (!active) return;
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) setError(failure.reason instanceof Error ? failure.reason.message : 'Could not load dashboard data.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [role]);

  if (!user) return null;

  const inventory = isAdmin ? inventoryReport : pharmacist?.inventory;
  const rxQueue = isAdmin ? undefined : pharmacist?.prescriptionsInQueue;
  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow={user.role + ' workspace'}
        title={user.role + ' Dashboard'}
        subtitle={'Signed in as ' + user.fullName + '. All timestamps in Africa/Cairo.'}
        meta={inventory && <span className={pageStyles.metaPill}>Last refreshed {formatCairoTime(inventory.generatedAt)}</span>}
        actions={isAdmin ? (
          <div className="row-actions">
            <Link to="/reports" className="btn btn-primary">Operational Reports</Link>
            <Link to="/audit-logs" className="btn">Audit Log</Link>
          </div>
        ) : <Link to="/checkout" className="btn btn-primary">Open Checkout (POS)</Link>}
      />

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading && !inventory && <LoadingSkeleton cards={4} />}

      {isAdmin && admin && (
        <>
          <section className={pageStyles.kpiGrid} aria-label="Sales and purchasing totals for the last 14 days">
            <StatCard label="Net Sales" to="/reports/sales#net-sales" value={formatEgp(admin.netSales)} hint={'Last 14 days · ' + admin.saleCount + ' sales'} tone="success" />
            <StatCard label="Gross Sales" to="/reports/sales" value={formatEgp(admin.grossSales)} hint="Last 14 days" />
            <StatCard label="Refunds" to="/sales" value={formatEgp(admin.totalRefunds)} hint="Last 14 days" tone="warn" />
            <StatCard label="Value of Deliveries Received" to="/reports/purchasing" value={formatEgp(admin.receivedValue)} hint="Confirmed receipts over the last 14 days" />
          </section>
          <SectionCard title="Net Sales per Day" actions={<Link className="btn" to="/reports/sales">Sales Report</Link>}>
            <NetSalesChart days={admin.dailyNetSales} />
          </SectionCard>
          <SectionCard title="Purchase Order Status" actions={<Link className="btn" to="/purchase-orders">View Purchase Orders</Link>}>
            <div className={pageStyles.kpiGrid}>
              {ORDERS.map(([status, label]) => (
                <StatCard key={status} label={label} value={admin.ordersByStatus[status] ?? 0}
                  to={'/purchase-orders?status=' + status} tone={status === 'submitted' || status === 'partially_received' ? 'warn' : 'neutral'} />
              ))}
            </div>
          </SectionCard>
        </>
      )}

      <section className={pageStyles.kpiGrid} aria-label="Inventory and queue totals">
        {isAdmin && inventoryReport && (
          <StatCard label="Saleable Valuation" to="/reports/inventory#saleable-valuation"
            value={formatEgp(inventoryReport.saleableValuation ?? '0.00')} hint="Eligible non-expired stock" />
        )}
        {inventory && (
          <>
            <StatCard label="Low Stock Items" to={isAdmin ? '/reports/inventory?section=low-stock' : undefined}
              value={inventory.lowStockCount} tone={inventory.lowStockCount ? 'warn' : 'success'} />
            <StatCard label="Near-Expiry Batches" to={isAdmin ? '/reports/inventory?section=near-expiry' : undefined}
              value={inventory.nearExpiryCount} tone={inventory.nearExpiryCount ? 'warn' : 'success'} />
            <StatCard label="Blocked / Quarantined" to={isAdmin ? '/reports/inventory?section=blocked' : undefined}
              value={inventory.blockedCount} tone={inventory.blockedCount ? 'danger' : 'success'} />
          </>
        )}
        {rxQueue && (
          <StatCard label="Prescriptions in Queue" to="/prescriptions" value={rxQueue.totalCount}
            hint={'Pending review: ' + (rxQueue.countsByStatus.pending_review ?? 0)} tone="info" />
        )}
      </section>

      {rxQueue && (
        <SegmentedBar
          title="Prescription Queue Distribution"
          segments={Object.entries(rxQueue.countsByStatus).map(([status, count]) => ({
            key: status,
            label: status.replaceAll('_', ' '),
            value: count,
            displayValue: String(count),
            color: RX_COLORS[status] ?? '#0f5c4d',
          }))}
          emptyMessage="No active prescriptions."
        />
      )}
      {!isAdmin && (
        <SectionCard title="Counter & Clinical Shortcuts">
          <div className="row-actions">
            <Link to="/products/search" className="btn">Product Catalogue</Link>
            <Link to="/prescriptions" className="btn">Prescription Queue</Link>
            <Link to="/sales" className="btn">Sales &amp; Returns</Link>
            <Link to="/purchase-orders" className="btn">Purchase Orders</Link>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
