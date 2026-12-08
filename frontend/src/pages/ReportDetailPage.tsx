import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { InventoryReportView } from '../components/reports/InventoryReportView';
import { PrescriptionQueueReportView } from '../components/reports/PrescriptionQueueReportView';
import { PurchasingReportView } from '../components/reports/PurchasingReportView';
import { EmptyState, ReportHeader, ReportLoadingSkeleton } from '../components/reports/ReportWidgets';
import { SalesReportView } from '../components/reports/SalesReportView';
import { pharmacyApi } from '../services/pharmacyApi';
import type {
  InventoryReport,
  PrescriptionAggregateQueue,
  PurchasingReport,
  SalesReport,
} from '../types/api';
import styles from './Reports.module.css';

const REPORT_META: Record<string, { title: string; subtitle: string }> = {
  inventory: {
    title: 'Inventory report',
    subtitle: 'Live stock valuation, low-stock alerts, near-expiry batches, and blocked lots.',
  },
  purchasing: {
    title: 'Purchasing report',
    subtitle: 'Purchase order pipeline, expected values, and goods receipt audit details.',
  },
  sales: {
    title: 'Sales report',
    subtitle: 'Gross and net revenue, payment method splits, line items, and customer returns.',
  },
  'prescription-work-queue': {
    title: 'Prescription work queue',
    subtitle: 'Aggregate workflow distribution across review, stock wait, and dispensing states.',
  },
};

type ReportPayload =
  | { kind: 'inventory'; data: InventoryReport }
  | { kind: 'purchasing'; data: PurchasingReport }
  | { kind: 'sales'; data: SalesReport }
  | { kind: 'prescription-work-queue'; data: PrescriptionAggregateQueue };

export function ReportDetailPage() {
  const { kind = '' } = useParams();
  const { search, hash } = useLocation();
  const navigate = useNavigate();

  const query = new URLSearchParams(search);
  const supplierId = kind === 'purchasing' ? (query.get('supplierId') ?? '') : '';
  const initialFrom = query.get('from') ?? '';
  const initialTo = query.get('to') ?? '';

  const [fromInput, setFromInput] = useState(initialFrom);
  const [toInput, setToInput] = useState(initialTo);
  const [reloadTick, setReloadTick] = useState(0);
  const [payload, setPayload] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setFromInput(initialFrom);
    setToInput(initialTo);
  }, [initialFrom, initialTo, kind]);

  const isKnownKind = Object.hasOwn(REPORT_META, kind);

  useEffect(() => {
    let active = true;
    setPayload((current) => kind === 'inventory' && current?.kind === 'inventory' ? current : null);
    setError('');
    if (!isKnownKind) return;

    setLoading(true);
    const load = async () => {
      if (kind === 'inventory') {
        const res = await pharmacyApi.getInventoryReport();
        if (active) setPayload({ kind: 'inventory', data: res.data });
      } else if (kind === 'purchasing') {
        const res = await pharmacyApi.getPurchasingReport(initialFrom, initialTo, {
          details: true,
          supplierId: supplierId || undefined,
        });
        if (active) setPayload({ kind: 'purchasing', data: res.data });
      } else if (kind === 'sales') {
        const res = await pharmacyApi.getSalesReport(initialFrom, initialTo, { details: true });
        if (active) setPayload({ kind: 'sales', data: res.data });
      } else if (kind === 'prescription-work-queue') {
        const res = await pharmacyApi.getPrescriptionWorkQueueReport();
        if (active) setPayload({ kind: 'prescription-work-queue', data: res.data });
      }
    };

    load()
      .catch((e: unknown) => {
        if (active) {
          setError(e instanceof Error ? e.message : 'Could not load report.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [kind, isKnownKind, initialFrom, initialTo, supplierId, reloadTick]);

  useEffect(() => {
    if (hash && payload?.kind === kind) {
      document.getElementById(hash.slice(1))?.scrollIntoView?.();
    }
  }, [hash, kind, payload]);

  function applyDateRange(nextFrom: string, nextTo: string) {
    const params = new URLSearchParams(search);
    if (nextFrom) params.set('from', nextFrom);
    else params.delete('from');
    if (nextTo) params.set('to', nextTo);
    else params.delete('to');
    const qs = params.toString();
    navigate(`/reports/${kind}${qs ? `?${qs}` : ''}`, { replace: true });
  }

  const meta = REPORT_META[kind];
  const title = supplierId
    ? `Purchase log for supplier #${supplierId}`
    : meta?.title ?? 'Unknown report';
  const subtitle = supplierId
    ? 'Filtered purchasing orders and goods receipts for this supplier.'
    : meta?.subtitle;

  const generatedAt =
    payload && 'generatedAt' in payload.data ? payload.data.generatedAt : null;
  const currencyCode =
    payload && 'currencyCode' in payload.data ? payload.data.currencyCode : null;

  const supportsDateRange = kind === 'sales' || kind === 'purchasing';

  return (
    <div className={styles.page}>
      <ReportHeader
        backTo={supplierId ? '/suppliers' : '/reports'}
        backLabel={supplierId ? 'Back to suppliers' : 'All reports'}
        title={title}
        subtitle={subtitle}
        generatedAt={generatedAt}
        currencyCode={currencyCode}
        actions={
          isKnownKind ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setReloadTick((n) => n + 1)}
                disabled={loading}
              >
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                Print Report
              </button>
            </>
          ) : undefined
        }
      />

      {supportsDateRange && (
        <form
          className={`${styles.toolbar} ${styles.noPrint}`}
          onSubmit={(e) => {
            e.preventDefault();
            applyDateRange(fromInput, toInput);
          }}
        >
          <div className={styles.toolbarGroup}>
            <label className={styles.inlineField}>
              <span>From</span>
              <input type="date" value={fromInput} onChange={(e) => setFromInput(e.target.value)} />
            </label>
            <label className={styles.inlineField}>
              <span>To</span>
              <input type="date" value={toInput} onChange={(e) => setToInput(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              Apply range
            </button>
            {(fromInput || toInput) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setFromInput('');
                  setToInput('');
                  applyDateRange('', '');
                }}
              >
                Clear dates
              </button>
            )}
          </div>
          {supplierId && (
            <span className={`${styles.metaPill} ${styles.metaPillStrong}`}>
              Supplier #{supplierId}
            </span>
          )}
        </form>
      )}

      {!isKnownKind && (
        <section className={styles.sectionCard}>
          <EmptyState
            symbol="!"
            title="Report not found"
            body={`"${kind}" is not a recognized report type.`}
          />
          <div style={{ textAlign: 'center' }}>
            <Link to="/reports" className="btn btn-primary">Return to Reports</Link>
          </div>
        </section>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>
          {error}
        </div>
      )}

      {isKnownKind && !error && loading && !payload && <ReportLoadingSkeleton />}

      {payload?.kind === 'inventory' && <InventoryReportView report={payload.data} onBatchReleased={() => setReloadTick((n) => n + 1)} />}
      {payload?.kind === 'purchasing' && <PurchasingReportView report={payload.data} />}
      {payload?.kind === 'sales' && <SalesReportView report={payload.data} />}
      {payload?.kind === 'prescription-work-queue' && (
        <PrescriptionQueueReportView report={payload.data} />
      )}
    </div>
  );
}
