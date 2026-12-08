import { Fragment, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiFetch } from '../services/apiClient';
import { formatCairoTime } from '../utils/formatters';

const titles: Record<string, string> = {
  inventory: 'Inventory report',
  purchasing: 'Purchasing report',
  sales: 'Sales report',
  'prescription-work-queue': 'Prescription work queue',
};

function fieldLabel(key: string) {
  const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

function ReportValue({ value }: { value: unknown }) {
  if (Array.isArray(value)) {
    if (!value.length) return <span>No records</span>;
    return <ol>{value.map((item, index) => {
      const label = item.productName ?? item.brandName ?? item.product ?? item.supplierName
        ?? (item.saleId ? 'Sale #' + item.saleId : item.goodsReceiptId ? 'Receipt #' + item.goodsReceiptId : 'Record ' + (index + 1));
      return <li key={index}><details>
        <summary>{item.purchaseOrderId ? 'Order #' + item.purchaseOrderId + ' · ' : ''}{label}</summary>
        <ReportValue value={item} />
      </details></li>;
    })}</ol>;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return <span>No records</span>;
    return <dl>{entries.map(([key, entry]) => <Fragment key={key}>
      <dt><strong>{fieldLabel(key)}</strong></dt><dd><ReportValue value={entry} /></dd>
    </Fragment>)}</dl>;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return <>{formatCairoTime(value)}</>;
  return <>{value == null ? '—' : String(value)}</>;
}

export function ReportDetailPage() {
  const { kind = '' } = useParams();
  const { search } = useLocation();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const query = new URLSearchParams(search);
  const supplier = kind === 'purchasing' && query.get('supplierId');
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    if (!Object.hasOwn(titles, kind)) return;
    const params = new URLSearchParams(search);
    params.set('details', 'true');
    apiFetch<Record<string, unknown>>('/reports/' + kind + '?' + params)
      .then(response => { if (active) setData(response.data); })
      .catch(e => { if (active) setError(e.message || 'Could not load report.'); });
    return () => { active = false; };
  }, [kind, search]);
  return <main>
    <Link to={supplier ? '/suppliers' : '/reports'}>{supplier ? 'Back to suppliers' : 'All reports'}</Link>
    <h1>{supplier ? 'Purchase log for supplier #' + supplier : titles[kind] ?? 'Unknown report'}</h1>
    {error && <p role="alert">{error}</p>}
    {Object.hasOwn(titles, kind) && !error && !data && <p>Loading report…</p>}
    {data && <section className="card"><ReportValue value={data} /></section>}
  </main>;
}
