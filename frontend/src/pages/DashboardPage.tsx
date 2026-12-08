import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import type { InventoryReport, SalesReport } from '../types/api';
import { formatCairoTime, formatEgp } from '../utils/formatters';

export function DashboardPage() {
  const { user } = useAuth();
  const [invReport, setInvReport] = useState<InventoryReport | null>(null);
  const [salesReport, setSalesReport] = useState<SalesReport | null>(null);
  const [rxAgg, setRxAgg] = useState<{ totalCount: number; countsByStatus: Record<string, number> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setError(null);
    pharmacyApi.getInventoryReport().then((r) => setInvReport(r.data)).catch((e) => setError(e.message));
    if (user.role === 'Admin' || user.role === 'Pharmacist') {
      pharmacyApi.getSalesReport().then((r) => setSalesReport(r.data)).catch((e) => setError(e.message));
      pharmacyApi.getPrescriptionWorkQueueReport().then((r) => setRxAgg(r.data)).catch((e) => setError(e.message));
    }
  }, [user]);

  if (!user) return null;

  return (
    <div>
      <h1>{user.role} Dashboard</h1>
      <p style={{ color: 'var(--color-text-muted)' }}>
        Signed in as <strong>{user.fullName}</strong>. All times displayed in Africa/Cairo time; amounts in EGP.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid-cards">
        {invReport && (
          <>
            <div className="card">
              <h3>Low Stock Items</h3>
              <p style={{ fontSize: '1.8rem', fontWeight: 800, margin: '4px 0' }}>{String(invReport.lowStockCount ?? 0)}</p>
              <Link to="/reports/inventory">View inventory report</Link>
            </div>
            <div className="card">
              <h3>Near-Expiry Batches</h3>
              <p style={{ fontSize: '1.8rem', fontWeight: 800, margin: '4px 0' }}>{String(invReport.nearExpiryCount ?? 0)}</p>
              <Link to="/reports/inventory">Inspect batches</Link>
            </div>
            <div className="card">
              <h3>Blocked / Quarantined</h3>
              <p style={{ fontSize: '1.8rem', fontWeight: 800, margin: '4px 0' }}>{String(invReport.blockedCount ?? 0)}</p>
              <Link to="/reports/inventory">Review blocked lots</Link>
            </div>
          </>
        )}

        {salesReport && (
          <div className="card">
            <h3>Net Sales</h3>
            <p style={{ fontSize: '1.6rem', fontWeight: 800, margin: '4px 0' }}>{formatEgp(String(salesReport.netSales ?? '0.00'))}</p>
            <div className="row-actions" style={{ marginTop: 8 }}>
              <Link to="/reports/sales">View sales report</Link>
              <Link to={user.role === 'Pharmacist' ? '/checkout' : '/sales'}>
                {user.role === 'Pharmacist' ? 'Open Checkout' : 'View Sales Summary'}
              </Link>
            </div>
          </div>
        )}

        {rxAgg && (
          <div className="card">
            <h3>Prescriptions in Queue</h3>
            <p style={{ fontSize: '1.8rem', fontWeight: 800, margin: '4px 0' }}>{rxAgg.totalCount}</p>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
              Pending review: {rxAgg.countsByStatus['pending_review'] ?? 0}
            </p>
            <div className="row-actions" style={{ marginTop: 8 }}>
              <Link to="/reports/prescription-work-queue">View queue report</Link>
              <Link to="/prescriptions">
                {user.role === 'Admin' ? 'View aggregate counts' : 'Open prescription queue'}
              </Link>
            </div>
          </div>
        )}
      </div>

      {invReport?.generatedAt ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
          Last refreshed: {formatCairoTime(String(invReport.generatedAt))}
        </p>
      ) : null}
    </div>
  );
}
