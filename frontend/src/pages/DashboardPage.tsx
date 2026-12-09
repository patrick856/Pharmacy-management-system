import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../components/Modal';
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

const INVENTORY_CARDS = [
  {
    section: 'low-stock', label: 'Low Stock Items', key: 'lowStockCount', tone: 'warn',
    description: 'Active products with saleable stock at or below the low-stock threshold.',
    actionTo: '/purchase-orders', actionLabel: 'Open Purchase Orders',
  },
  {
    section: 'near-expiry', label: 'Near-Expiry Batches', key: 'nearExpiryCount', tone: 'warn',
    description: 'Batches with stock on hand that are approaching their expiry date.',
    actionTo: '/products/search', actionLabel: 'Open Product Catalogue',
  },
  {
    section: 'blocked', label: 'Blocked / Quarantined', key: 'blockedCount', tone: 'danger',
    description: 'Quarantined, recalled, and expired batches are excluded from checkout.',
    actionTo: '/products/search', actionLabel: 'Open Product Catalogue',
  },
] as const;

function NetSalesChart({ days }: { days: AdminDashboard['dailyNetSales'] }) {
  const amounts = days.map((day) => Number(day.netSales));
  const high = Math.max(0, ...amounts);
  const low = Math.min(0, ...amounts);
  const range = high - low;
  const chartPosition = (value: number) => range ? 4 + (high - value) / range * 92 : 50;
  const baseline = chartPosition(0);
  const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <>
      <p className={styles.period}>EGP · Last 14 days, including today. Refunds count on the day they were processed.</p>
      <div className={styles.chartScroll}>
        <ol className={styles.chart} aria-label="Daily net sales">
          {days.map(({ date, netSales }, index) => {
            const day = dayFormat.format(new Date(date));
            const amount = amounts[index];
            const position = chartPosition(amount);
            const label = day + ': ' + formatEgp(netSales);
            return (
              <li key={date} className={styles.chartDay} tabIndex={0} aria-label={label} title={label}>
                <span className={styles.chartValue} aria-hidden="true">{formatEgp(netSales)}</span>
                <span className={styles.plot} aria-hidden="true">
                  <span className={styles.zeroLine} style={{ top: baseline + '%' }} />
                  {amount === 0 ? (
                    <span className={styles.zeroPoint} style={{ top: baseline + '%' }} />
                  ) : (
                    <span
                      className={amount < 0 ? styles.negativeBar : styles.positiveBar}
                      style={{ top: Math.min(position, baseline) + '%', height: Math.abs(position - baseline) + '%' }}
                    />
                  )}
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
  const [salesUnavailable, setSalesUnavailable] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [selectedInventoryCard, setSelectedInventoryCard] = useState<typeof INVENTORY_CARDS[number] | null>(null);
  const inventoryCardButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!role) return;
    let active = true;
    setLoading(true);
    setError(null);
    setSalesUnavailable(false);
    const requests = role === 'Admin'
      ? [
          pharmacyApi.getInventoryReport().then(({ data }) => { if (active) setInventoryReport(data); }),
          pharmacyApi.getAdminDashboard()
            .then(({ data }) => {
              if (!active) return;
              setAdmin(data);
              setSalesUnavailable(!data?.dailyNetSales?.length);
            })
            .catch(() => { if (active) setSalesUnavailable(true); }),
        ]
      : [pharmacyApi.getPharmacistDashboard().then(({ data }) => { if (active) setPharmacist(data); })];
    void Promise.allSettled(requests).then((results) => {
      if (!active) return;
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) setError(failure.reason instanceof Error ? failure.reason.message : 'Could not load dashboard data.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [role, refresh]);

  if (!user) return null;

  const inventory = isAdmin ? inventoryReport : pharmacist?.inventory;
  const rxQueue = isAdmin ? undefined : pharmacist?.prescriptionsInQueue;
  const rxSegments = Object.entries(RX_COLORS).map(([status, color]) => {
    const count = rxQueue?.countsByStatus[status] ?? 0;
    return { key: status, label: status.replaceAll('_', ' '), value: count, displayValue: String(count), color };
  });
  const activePrescriptionCount = rxSegments.reduce((total, segment) => total + segment.value, 0);

  function closeInventorySummary() {
    setSelectedInventoryCard(null);
    inventoryCardButton.current?.focus();
  }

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
        <section className={pageStyles.kpiGrid} aria-label="Sales and purchasing totals for the last 14 days">
          <StatCard label="Net Sales" to="/reports/sales#net-sales" value={formatEgp(admin.netSales)} hint={'Last 14 days · ' + admin.saleCount + ' sales'} tone="success" />
          <StatCard label="Gross Sales" to="/reports/sales" value={formatEgp(admin.grossSales)} hint="Last 14 days" />
          <StatCard label="Refunds" to="/sales" value={formatEgp(admin.totalRefunds)} hint="Last 14 days" tone="warn" />
          <StatCard label="Value of Deliveries Received" to="/reports/purchasing" value={formatEgp(admin.receivedValue)} hint="Confirmed receipts over the last 14 days" />
        </section>
      )}
      {isAdmin && (
        <SectionCard title="Net Sales per Day" actions={<Link className="btn" to="/reports/sales">Sales Report</Link>}>
          {salesUnavailable ? (
            <div className="row-actions">
              <span role="alert">Could not load daily net sales.</span>
              <button type="button" className="btn" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
            </div>
          ) : admin ? (
            <>
              {admin.saleCount === 0 && Number(admin.totalRefunds) === 0 && (
                <p className={styles.period}>No sales or refunds recorded in the last 14 days.</p>
              )}
              <NetSalesChart days={admin.dailyNetSales} />
            </>
          ) : <p role="status">Loading daily net sales…</p>}
        </SectionCard>
      )}
      {isAdmin && admin && (
        <SectionCard title="Purchase Order Status" actions={<Link className="btn" to="/purchase-orders">View Purchase Orders</Link>}>
          <div className={pageStyles.kpiGrid}>
            {ORDERS.map(([status, label]) => (
              <StatCard key={status} label={label} value={admin.ordersByStatus[status] ?? 0}
                to={'/purchase-orders?status=' + status} tone={status === 'submitted' || status === 'partially_received' ? 'warn' : 'neutral'} />
            ))}
          </div>
        </SectionCard>
      )}

      <section className={pageStyles.kpiGrid} aria-label="Inventory and queue totals">
        {isAdmin && inventoryReport && (
          <StatCard label="Saleable Valuation" to="/reports/inventory#saleable-valuation"
            value={formatEgp(inventoryReport.saleableValuation ?? '0.00')} hint="Eligible non-expired stock" />
        )}
        {inventory && INVENTORY_CARDS.map((card) => (
          <StatCard key={card.key} label={card.label} value={inventory[card.key]}
            tone={inventory[card.key] ? card.tone : 'success'}
            to={isAdmin ? '/reports/inventory?section=' + card.section : undefined}
            onClick={(event) => {
              inventoryCardButton.current = event.currentTarget;
              setSelectedInventoryCard(card);
            }} />
        ))}
        {rxQueue && (
          <StatCard label="Prescriptions in Queue" to="/prescriptions" value={activePrescriptionCount}
            hint={'Pending review: ' + (rxQueue.countsByStatus.pending_review ?? 0)} tone="info" />
        )}
      </section>

      {!isAdmin && inventory && selectedInventoryCard && (
        <Modal open title={selectedInventoryCard.label} onClose={closeInventorySummary}
          footer={(
            <>
              <button type="button" className="btn" autoFocus onClick={closeInventorySummary}>Close</button>
              <Link className="btn btn-primary" to={selectedInventoryCard.actionTo}>{selectedInventoryCard.actionLabel}</Link>
            </>
          )}>
          <p><strong>{inventory[selectedInventoryCard.key]}</strong> · {selectedInventoryCard.description}</p>
        </Modal>
      )}

      {rxQueue && (
        <SegmentedBar
          title="Prescription Queue Distribution"
          segments={rxSegments}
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
