import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { SegmentedBar } from '../components/reports/ReportWidgets';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { InventoryReport, PrescriptionAggregateQueue, SalesReport } from '../types/api';
import { formatCairoTime, formatEgp } from '../utils/formatters';

const RX_COLORS: Record<string, string> = {
  pending_review: '#9a6700',
  ready: '#1a7f37',
  partially_dispensed: '#0969da',
  awaiting_stock: '#d97706',
  awaiting_clarification: '#b42318',
  dispensed: '#0f5c4d',
  cancelled: '#6e7781',
};

export function DashboardPage() {
  const { user } = useAuth();
  const [invReport, setInvReport] = useState<InventoryReport | null>(null);
  const [salesReport, setSalesReport] = useState<SalesReport | null>(null);
  const [rxAgg, setRxAgg] = useState<PrescriptionAggregateQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setError(null);
    setLoading(true);
    Promise.allSettled([
      pharmacyApi.getInventoryReport(),
      user.role === 'Admin' ? pharmacyApi.getSalesReport() : Promise.resolve(null),
      user.role === 'Pharmacist' ? pharmacyApi.getPrescriptionWorkQueueReport() : Promise.resolve(null),
    ])
      .then((results) => {
        if (results[0].status === 'fulfilled') setInvReport(results[0].value.data);
        else setError(results[0].reason instanceof Error ? results[0].reason.message : 'Could not load inventory summary.');

        if (results[1].status === 'fulfilled' && results[1].value) setSalesReport(results[1].value.data);
        if (results[2].status === 'fulfilled' && results[2].value) setRxAgg(results[2].value.data);
      })
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return null;

  const isAdmin = user.role === 'Admin';
  const isPharmacist = user.role === 'Pharmacist';
  const rxSegments = rxAgg
    ? Object.entries(rxAgg.countsByStatus ?? {}).map(([status, count]) => ({
        key: status,
        label: status.replaceAll('_', ' '),
        value: count,
        displayValue: `${count}`,
        color: RX_COLORS[status] ?? '#0f5c4d',
        to: `/reports/prescription-work-queue#rx-status-${status}`,
      }))
    : [];

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow={`${user.role} workspace`}
        title={`${user.role} Dashboard`}
        subtitle={`Signed in as ${user.fullName}. All timestamps in Africa/Cairo.`}
        meta={
          invReport?.generatedAt ? (
            <>
              <span className={pageStyles.metaPill}>Last refreshed {formatCairoTime(invReport.generatedAt)}</span>
              {isAdmin && <span className={`${pageStyles.metaPill} ${pageStyles.metaPillStrong}`}>Currency: EGP</span>}
            </>
          ) : undefined
        }
        actions={
          <>
            {isPharmacist && (
              <Link to="/checkout" className="btn btn-primary">
                Open Checkout (POS)
              </Link>
            )}
            <Link to="/reports" className={isPharmacist ? 'btn' : 'btn btn-primary'}>
              Operational Reports
            </Link>
            {!isPharmacist && (
              <Link to="/audit-logs" className="btn">
                Audit Log
              </Link>
            )}
          </>
        }
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}

      {loading && !invReport && !salesReport && !rxAgg ? (
        <LoadingSkeleton cards={4} />
      ) : (
        <>
          <section className={pageStyles.kpiGrid} aria-label="Operational summary metrics">
            {invReport && (
              <>
                {isAdmin && (
                  <StatCard
                    label="Saleable Valuation"
                    to="/reports/inventory#saleable-valuation"
                    value={formatEgp(invReport.saleableValuation ?? '0.00')}
                    hint="Eligible non-expired stock"
                    tone="primary"
                  />
                )}
                <StatCard
                  label="Low Stock Items"
                  to="/reports/inventory?section=low-stock"
                  value={invReport.lowStockCount}
                  hint={invReport.lowStockCount > 0 ? 'Products below threshold' : 'Stock levels healthy'}
                  tone={invReport.lowStockCount > 0 ? 'warn' : 'success'}
                />
                <StatCard
                  label="Near-Expiry Batches"
                  to="/reports/inventory?section=near-expiry"
                  value={invReport.nearExpiryCount}
                  hint={invReport.nearExpiryCount > 0 ? 'Batches nearing expiry' : 'No upcoming expiries'}
                  tone={invReport.nearExpiryCount > 0 ? 'warn' : 'success'}
                />
                <StatCard
                  label="Blocked / Quarantined"
                  to="/reports/inventory?section=blocked"
                  value={invReport.blockedCount}
                  hint={invReport.blockedCount > 0 ? 'Excluded from FEFO & sales' : 'No blocked stock'}
                  tone={invReport.blockedCount > 0 ? 'danger' : 'success'}
                />
              </>
            )}

            {isAdmin && salesReport && (
              <StatCard
                label="Net Sales"
                to="/reports/sales#net-sales"
                value={formatEgp(salesReport.netSales ?? '0.00')}
                hint={`${salesReport.saleCount} transactions · Refunds ${formatEgp(salesReport.totalRefunds ?? '0.00')}`}
                tone="success"
              />
            )}

            {isPharmacist && rxAgg && (
              <StatCard
                label="Prescriptions in Queue"
                to="/reports/prescription-work-queue#rx-status-table-heading"
                value={rxAgg.totalCount}
                hint={`Pending review: ${rxAgg.countsByStatus['pending_review'] ?? 0}`}
                tone={(rxAgg.countsByStatus['pending_review'] ?? 0) > 0 ? 'info' : 'neutral'}
              />
            )}
          </section>

          {isPharmacist && rxAgg && (
            <SegmentedBar
              title="Prescription Queue Distribution"
              segments={rxSegments}
              emptyMessage="No prescriptions currently in the system."
            />
          )}

          <div className={pageStyles.twoCol}>
            <SectionCard
              title={isPharmacist ? 'Counter & Clinical Shortcuts' : 'Governance & Stock Oversight'}
              actions={
                <Link to="/products/search" className="btn">
                  Product Catalogue
                </Link>
              }
            >
              <div className={pageStyles.subBox}>
                <strong>{isPharmacist ? 'Daily Pharmacy Workflows' : 'Administrative Controls'}</strong>
                <div className="row-actions">
                  {isPharmacist ? (
                    <>
                      <Link to="/checkout" className="btn btn-primary">Point of Sale</Link>
                      <Link to="/prescriptions" className="btn">Prescription Queue</Link>
                      <Link to="/sales" className="btn">Sales &amp; Returns</Link>
                      <Link to="/purchase-orders" className="btn">Purchase Orders</Link>
                    </>
                  ) : (
                    <>
                      <Link to="/batches" className="btn btn-primary">Batches &amp; Movements</Link>
                      <Link to="/users" className="btn">Users &amp; Roles</Link>
                      <Link to="/audit-logs" className="btn">Audit Log</Link>
                      <Link to="/prescriptions" className="btn">Prescription Queue</Link>
                    </>
                  )}
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="Report Deep Links"
              actions={
                <Link to="/reports" className="btn">
                  All Reports
                </Link>
              }
            >
              <div className={pageStyles.subBox}>
                <div className="row-actions">
                  <Link to="/reports/inventory" className="btn">Inventory Report</Link>
                  <Link to="/reports/sales" className="btn">Sales Report</Link>
                  <Link to="/reports/purchasing" className="btn">Purchasing Report</Link>
                  <Link to="/reports/prescription-work-queue" className="btn">Rx Queue Report</Link>
                </div>
                {isPharmacist && rxSegments.length > 0 && (
                  <div className="row-actions" style={{ marginTop: 4 }}>
                    {rxSegments.map((segment) => (
                      <Link key={segment.key} to={segment.to} className={`${pageStyles.metaPill} ${pageStyles.metricLink}`}>
                        <StatusBadge status={segment.key} />
                        <strong>{segment.displayValue}</strong>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
