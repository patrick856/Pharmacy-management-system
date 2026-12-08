import { useEffect, useState } from 'react';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard } from '../components/PageUI';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { AuditLogDto } from '../types/api';
import { formatCairoTime } from '../utils/formatters';

// UI-16: Audit Log (Admin)
export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [targetType, setTargetType] = useState('');
  const [actorUserId, setActorUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = (overrides?: { action?: string; targetType?: string; actorUserId?: string; from?: string; to?: string }) => {
    setLoading(true);
    const params = overrides ?? { action: actionFilter, targetType, actorUserId, from, to };
    return pharmacyApi.listAuditLogs(params)
      .then((r) => { setLogs(r.data); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Audit history could not be loaded.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { void load(); }, []);

  function resetFilters() {
    setActionFilter('');
    setTargetType('');
    setActorUserId('');
    setFrom('');
    setTo('');
    void load({ action: '', targetType: '', actorUserId: '', from: '', to: '' });
  }

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Compliance & Traceability"
        title="Audit Log"
        subtitle="Immutable chronological log of sensitive pharmacy, inventory, user, and sales actions."
        meta={<span className={pageStyles.metaPill}>Times in Africa/Cairo</span>}
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}

      <form
        className={pageStyles.filterBar}
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <div className="inline-fields" style={{ width: '100%' }}>
          <label style={{ flex: '1 1 200px' }}>
            Action
            <input placeholder="e.g. stock.adjusted" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
          </label>
          <label style={{ flex: '1 1 150px' }}>
            Target Type
            <input placeholder="Target type" value={targetType} onChange={(e) => setTargetType(e.target.value)} />
          </label>
          <label style={{ flex: '0 1 130px' }}>
            Actor User ID
            <input placeholder="User ID" inputMode="numeric" value={actorUserId} onChange={(e) => setActorUserId(e.target.value)} />
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Loading…' : 'Apply Filters'}
            </button>
            {(actionFilter || targetType || actorUserId || from || to) && (
              <button type="button" className="btn" onClick={resetFilters}>Clear</button>
            )}
          </div>
        </div>
      </form>

      {loading && logs.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard title="Recorded Events" count={logs.length}>
          {logs.length === 0 ? (
            <EmptyState symbol="◷" title="No audit events match" body="Try clearing or broadening your filter criteria." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Time (Cairo)</th><th>Actor</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td>{formatCairoTime(l.occurredAt)}</td>
                      <td><strong>{l.actorName}</strong></td>
                      <td><code>{l.action}</code></td>
                      <td>{l.targetType} #{l.action === 'system.seeded' && l.targetId === 'demo' ? 'seed' : l.targetId}</td>
                      <td>{l.action === 'system.seeded' && l.reason === 'Initialized fictional demo dataset' ? 'Initialized starter data' : l.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
