import { useEffect, useMemo, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { Batch, StockMovement } from '../types/api';
import { canReleaseQuarantinedBatch } from '../utils/batches';
import { formatCairoTime } from '../utils/formatters';

type BatchActionKind = 'quarantine' | 'release' | 'approve' | 'reject';

const BATCH_MODAL_META: Record<BatchActionKind, { title: string; confirmLabel: string; tone: 'primary' | 'danger' }> = {
  quarantine: { title: 'Quarantine Batch', confirmLabel: 'Quarantine Batch', tone: 'danger' },
  release: { title: 'Release Batch', confirmLabel: 'Release Batch', tone: 'primary' },
  approve: { title: 'Approve Batch Release', confirmLabel: 'Approve Release', tone: 'primary' },
  reject: { title: 'Reject Batch Release', confirmLabel: 'Reject Release', tone: 'danger' },
};

// UI-05: Batches & Movements + Quarantine/Release
export function BatchesPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [movements, setMovements] = useState<StockMovement[] | null>(null);
  const [movementError, setMovementError] = useState<string | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<Batch | null>(null);
  const [batchModal, setBatchModal] = useState<{ batch: Batch; action: BatchActionKind } | null>(null);
  const isRelease = batchModal?.action === 'release' || batchModal?.action === 'approve';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    return pharmacyApi.listBatches()
      .then((r) => setBatches(r.data))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (!selectedBatch) return;

    let active = true;
    pharmacyApi.getBatchMovements(selectedBatch.id)
      .then((res) => {
        if (active) setMovements(res.data);
      })
      .catch((err: unknown) => {
        if (active) setMovementError(err instanceof Error ? err.message : 'Could not load stock movements.');
      });

    return () => { active = false; };
  }, [selectedBatch]);

  function viewMovements(batch: Batch) {
    setMovements(null);
    setMovementError(null);
    setSelectedBatch(batch);
  }

  async function submitBatchAction(reason: string) {
    if (!batchModal) return;
    const { batch, action } = batchModal;
    setBatchModal(null);
    setError(null);
    setMessage(null);
    try {
      if (action === 'quarantine') await pharmacyApi.quarantineBatch(batch.id, reason);
      if (action === 'release' || action === 'approve') await pharmacyApi.approveRelease(batch.id, reason || undefined);
      if (action === 'reject') await pharmacyApi.rejectRelease(batch.id, reason);
      setMessage('Batch status updated and audited.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the batch.');
    }
  }

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (statusFilter === 'release_requested' && !b.releaseRequested) return false;
      if (statusFilter !== 'all' && statusFilter !== 'release_requested' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.productName.toLowerCase().includes(q) ||
        b.lotNumber.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
  }, [batches, search, statusFilter]);

  const availableCount = batches.filter((b) => b.status === 'available').length;
  const blockedCount = batches.filter((b) => b.status === 'quarantined' || b.status === 'recalled' || b.status === 'expired').length;
  const releaseRequests = batches.filter((b) => b.status === 'quarantined' && b.releaseRequested).length;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Inventory Control"
        title="Batches & Stock Movements"
        subtitle="Inspect lot balances, expiry dates, quarantine holds, release approvals, and immutable movement ledgers."
        actions={
          <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {message && <div className="alert alert-success" style={{ marginBottom: 0 }}>{message}</div>}

      <section className={pageStyles.kpiGrid} aria-label="Batch inventory summary">
        <StatCard label="Total Batches" value={batches.length} hint="Persisted lot records" tone="primary" />
        <StatCard label="Available" value={availableCount} hint="Eligible if non-expired" tone="success" />
        <StatCard label="Blocked / Expired" value={blockedCount} hint="Excluded from FEFO allocation" tone={blockedCount > 0 ? 'danger' : 'success'} />
        <StatCard label="Release Requests" value={releaseRequests} hint="Awaiting Admin decision" tone={releaseRequests > 0 ? 'warn' : 'neutral'} />
      </section>

      {loading && batches.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Batch Ledger"
          count={filteredBatches.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search batches"
                placeholder="Search product or lot..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter batches by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="available">Available</option>
                <option value="quarantined">Quarantined</option>
                <option value="release_requested">Release requested</option>
                <option value="expired">Expired</option>
                <option value="recalled">Recalled</option>
                <option value="depleted">Depleted</option>
              </select>
            </>
          }
        >
          {filteredBatches.length === 0 ? (
            <EmptyState
              symbol="▤"
              title="No batches match"
              body="Adjust your search term or status filter."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Lot</th>
                    <th>Expiry</th>
                    <th style={{ textAlign: 'right' }}>Available / Received</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.productName}</strong></td>
                      <td><code>{b.lotNumber}</code></td>
                      <td>{b.expiryDate || 'N/A (non-medicine)'}</td>
                      <td style={{ textAlign: 'right' }}>{b.quantityAvailable} / {b.quantityReceived} {b.unitOfMeasure}</td>
                      <td>
                        <StatusBadge status={b.status} />
                        {b.releaseRequested && (
                          <div style={{ marginTop: 4 }}>
                            <small style={{ color: 'var(--color-warning)' }}>Release requested: {b.releaseRequestReason}</small>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="table-actions">
                          <button type="button" className="btn" aria-haspopup="dialog" onClick={() => viewMovements(b)}>Movements</button>
                          {b.status === 'available' && (
                            <button type="button" className="btn btn-danger" onClick={() => setBatchModal({ batch: b, action: 'quarantine' })}>Quarantine</button>
                          )}
                          {canReleaseQuarantinedBatch(b) && (
                            <button type="button" className="btn btn-primary" onClick={() => setBatchModal({ batch: b, action: b.releaseRequested ? 'approve' : 'release' })}>
                              {b.releaseRequested ? 'Approve Release' : 'Release Batch'}
                            </button>
                          )}
                          {b.status === 'quarantined' && b.releaseRequested && (
                            <button type="button" className="btn btn-danger" onClick={() => setBatchModal({ batch: b, action: 'reject' })}>Reject</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {selectedBatch && (
        <Modal
          open
          wide
          title="Movement Ledger"
          subtitle={`${selectedBatch.productName} (Lot ${selectedBatch.lotNumber})`}
          onClose={() => setSelectedBatch(null)}
        >
          {movementError && <div className="alert alert-error" role="alert">{movementError}</div>}
          {!movements && !movementError && <p role="status">Loading stock movements…</p>}
          {movements?.length === 0 && (
            <EmptyState symbol="◷" title="No movements recorded" body="Stock movements for this batch will appear here." />
          )}
          {movements && movements.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Time (Cairo)</th><th>Type</th><th style={{ textAlign: 'right' }}>Delta</th><th>Actor</th><th>Reason</th></tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td>{formatCairoTime(m.occurredAt)}</td>
                      <td><code>{m.movementType}</code></td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: Number(m.quantityDelta) < 0 ? 'var(--color-danger)' : 'var(--color-success)' }}>
                        {m.quantityDelta}
                      </td>
                      <td>{m.actorName}</td>
                      <td>{m.sourceType === 'seed' && (m.reason === 'Initial fictional demo seed receipt' || m.reason === 'Fictional demo medicine receipt')
                        ? 'Opening stock receipt'
                        : m.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      <PromptDialog
        open={Boolean(batchModal)}
        title={batchModal ? BATCH_MODAL_META[batchModal.action].title : ''}
        subtitle={batchModal ? `${batchModal.batch.productName} · Lot ${batchModal.batch.lotNumber}` : undefined}
        tone={batchModal ? BATCH_MODAL_META[batchModal.action].tone : 'primary'}
        confirmLabel={batchModal ? BATCH_MODAL_META[batchModal.action].confirmLabel : 'Confirm'}
        label={isRelease ? 'Audit reason (optional)' : 'Audit reason *'}
        required={!isRelease}
        multiline
        onCancel={() => setBatchModal(null)}
        onConfirm={(reason) => void submitBatchAction(reason)}
      />
    </div>
  );
}
