import { Link } from 'react-router-dom';
import styles from '../../pages/Reports.module.css';
import type { PrescriptionAggregateQueue } from '../../types/api';
import { StatusBadge } from '../StatusBadge';
import { EmptyState, KpiCard, SegmentedBar } from './ReportWidgets';

const RX_STATUS_META: Record<string, { label: string; color: string }> = {
  pending_review: { label: 'Pending review', color: '#9a6700' },
  ready: { label: 'Ready', color: '#1a7f37' },
  partially_dispensed: { label: 'Partially dispensed', color: '#0969da' },
  awaiting_stock: { label: 'Awaiting stock', color: '#d97706' },
  awaiting_clarification: { label: 'Awaiting clarification', color: '#b42318' },
  dispensed: { label: 'Dispensed', color: '#0f5c4d' },
  cancelled: { label: 'Cancelled', color: '#6e7781' },
};

const ACTIVE_STATUSES = new Set([
  'pending_review',
  'ready',
  'partially_dispensed',
  'awaiting_stock',
  'awaiting_clarification',
]);

export function PrescriptionQueueReportView({ report }: { report: PrescriptionAggregateQueue }) {
  const counts = report.countsByStatus ?? {};
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  const activeCount = entries
    .filter(([status]) => ACTIVE_STATUSES.has(status))
    .reduce((sum, [, count]) => sum + count, 0);
  const pendingReview = counts['pending_review'] ?? 0;
  const dispensedCount = counts['dispensed'] ?? 0;

  const segments = entries.map(([status, count]) => ({
    key: status,
    label: RX_STATUS_META[status]?.label ?? status.replaceAll('_', ' '),
    value: count,
    displayValue: `${count}`,
    color: RX_STATUS_META[status]?.color ?? '#0f5c4d',
  }));

  return (
    <div className={styles.page}>
      <div className="alert alert-info" style={{ marginBottom: 0 }}>
        <strong>Privacy boundary:</strong> This report exposes aggregate prescription workflow counts only. No patient-identifying details are included.
      </div>

      <section className={styles.kpiGrid} aria-label="Prescription queue metrics">
        <KpiCard
          label="Total Prescriptions"
          value={report.totalCount}
          hint="All persisted prescriptions"
          tone="primary"
        />
        <KpiCard
          label="Active Queue"
          value={activeCount}
          hint="Pending, awaiting, ready, or partial"
          tone={activeCount > 0 ? 'warn' : 'success'}
        />
        <KpiCard
          label="Pending Review"
          value={pendingReview}
          hint="Awaiting pharmacist verification"
          tone={pendingReview > 0 ? 'warn' : 'success'}
        />
        <KpiCard
          label="Dispensed"
          value={dispensedCount}
          hint="Completed dispensations"
          tone="success"
        />
      </section>

      <SegmentedBar
        title="Queue Status Distribution"
        segments={segments}
        emptyMessage="No prescriptions have been recorded yet."
      />

      <section className={styles.sectionCard} aria-labelledby="rx-status-table-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <h2 id="rx-status-table-heading" className={styles.sectionTitle}>Breakdown by Status</h2>
            <span className={styles.countChip}>{entries.length}</span>
          </div>
          <Link to="/prescriptions" className={`btn btn-primary ${styles.noPrint}`}>
            Open Prescription Queue
          </Link>
        </div>

        {entries.length === 0 ? (
          <EmptyState
            symbol="◷"
            title="Queue is empty"
            body="No prescriptions are currently stored in the system."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Workflow Status</th>
                  <th className={styles.numCell}>Prescriptions</th>
                  <th style={{ width: '45%' }}>Share of Total</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(([status, count]) => {
                  const pct = report.totalCount > 0 ? (count / report.totalCount) * 100 : 0;
                  const barColor = RX_STATUS_META[status]?.color ?? 'var(--color-primary)';
                  return (
                    <tr id={`rx-status-${status}`} key={status}>
                      <td><StatusBadge status={status} /></td>
                      <td className={styles.numCell}><strong>{count}</strong></td>
                      <td>
                        <div className={styles.statusShareRow}>
                          <div className={styles.progressTrack} aria-hidden="true">
                            <div
                              className={styles.progressFill}
                              style={{ width: `${pct}%`, backgroundColor: barColor }}
                            />
                          </div>
                          <span className={styles.mono}>{pct.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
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
