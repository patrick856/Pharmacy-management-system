import React, { useEffect, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { mergeProductOptions, ProductOptionsSearch, productOptionLabel } from '../components/ProductOptionsSearch';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { PrescriptionDetail, ProductSummary } from '../types/api';
import { createIdempotencyKey, formatProductSnapshot } from '../utils/formatters';

const REVIEW_OUTCOME_LABEL: Record<string, string> = {
  ready: 'Mark Ready',
  awaiting_clarification: 'Needs Clarification',
  awaiting_stock: 'Awaiting Stock',
};

const QUEUE_VIEWS = { active: 'Active Work Queue', dispensed: 'Dispensed Prescriptions', cancelled: 'Cancelled Prescriptions' } as const;
type QueueView = keyof typeof QUEUE_VIEWS;
type LineForm = { productId: string; notes: string; quantityPrescribed: string; existingItem?: string; existingProductId?: string };
const emptyLine: LineForm = { productId: '', notes: '', quantityPrescribed: '1' };

function lineInput(line: LineForm) {
  return {
    productId: line.productId || null,
    prescribedItemText: line.productId === line.existingProductId ? line.existingItem : undefined,
    directionsText: line.notes.trim() || null,
    quantityPrescribed: line.quantityPrescribed,
  };
}

function PrescriptionLineFields({ line, products, onChange }: {
  line: LineForm;
  products: ProductSummary[];
  onChange: (value: LineForm) => void;
}) {
  const hasSelectedOption = products.some((product) => product.id === line.productId);
  const canKeepUnmatched = line.existingProductId === '';
  return (
    <>
      <label>
        Catalogue product
        <select value={line.productId} required={!canKeepUnmatched} onChange={(e) => onChange({ ...line, productId: e.target.value })}>
          <option value="">{canKeepUnmatched ? `${formatProductSnapshot(line.existingItem ?? '')} (unmatched)` : 'Select product'}</option>
          {line.productId && !hasSelectedOption && <option value={line.productId}>{formatProductSnapshot(line.existingItem ?? `Product #${line.productId}`)}</option>}
          {products.map((product) => <option key={product.id} value={product.id}>{productOptionLabel(product)}</option>)}
        </select>
      </label>
      <label>Notes (optional) <input maxLength={500} value={line.notes} onChange={(e) => onChange({ ...line, notes: e.target.value })} /></label>
      <label>Quantity <input type="number" min="0.001" step="0.001" value={line.quantityPrescribed} onChange={(e) => onChange({ ...line, quantityPrescribed: e.target.value })} required /></label>
    </>
  );
}

// UI-12 & UI-13: Prescription Queue and pharmacist workflow
export function PrescriptionsPage() {
  const { user } = useAuth();
  const canManagePrescriptions = user?.role === 'Pharmacist';
  const [list, setList] = useState<PrescriptionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<QueueView>('active');
  const [statusFilter, setStatusFilter] = useState('active');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [reload, setReload] = useState(0);
  const [patientName, setPatientName] = useState('');
  const [rxLines, setRxLines] = useState<LineForm[]>([emptyLine]);
  const [products, setProducts] = useState<ProductSummary[]>([]);

  const [reviewModal, setReviewModal] = useState<{ rx: PrescriptionDetail; outcome: string } | null>(null);
  const [dispenseModal, setDispenseModal] = useState<{ rx: PrescriptionDetail; line: PrescriptionDetail['lines'][number] } | null>(null);
  const [cancellingRx, setCancellingRx] = useState<PrescriptionDetail | null>(null);
  const [editingRx, setEditingRx] = useState<PrescriptionDetail | null>(null);
  const [editLines, setEditLines] = useState<LineForm[]>([]);
  const queueStatus = view === 'active' ? statusFilter : view;
  const refresh = () => setReload((current) => current + 1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    pharmacyApi.getPrescriptionQueue(queueStatus, page, search)
      .then(({ data, meta }) => {
        if (!active) return;
        const lastPage = meta ? Math.max(1, Math.ceil(meta.totalItems / meta.pageSize)) : 1;
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setList(data);
        setTotal(meta?.totalItems ?? data.length);
        setPageCount(lastPage);
      })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Could not load prescription queue.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [queueStatus, page, search, reload, canManagePrescriptions]);

  useEffect(() => {
    if (canManagePrescriptions) pharmacyApi.listProducts()
      .then((r) => setProducts((current) => mergeProductOptions(r.data.filter((p) => p.isActive), current)))
      .catch((e) => setError(e.message));
  }, [canManagePrescriptions]);

  function addProductOptions(results: ProductSummary[]) {
    setProducts((current) => mergeProductOptions(current, results));
  }

  async function createPrescription(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      await pharmacyApi.createPrescription({
        patient: { displayName: patientName, dateOfBirth: null },
        lines: rxLines.map(lineInput),
      });
      setPatientName(''); setRxLines([emptyLine]); setMsg('Prescription added to the review queue.'); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create prescription.'); }
  }

  const activeQueue = view === 'active';
  const canAct = activeQueue && canManagePrescriptions;
  const filteredList = list.filter((rx) => queueStatus === 'active'
    ? rx.prescriptionStatus !== 'dispensed' && rx.prescriptionStatus !== 'cancelled'
    : rx.prescriptionStatus === queueStatus);

  async function confirmReview(note: string) {
    if (!reviewModal) return;
    const { rx, outcome } = reviewModal;
    setReviewModal(null);
    setError(null);
    try {
      await pharmacyApi.reviewPrescription(rx.id, outcome, note);
      setMsg(`Prescription #${rx.id} marked ${outcome}.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Review could not be saved.'); }
  }

  function startDispense(rx: PrescriptionDetail, line: PrescriptionDetail['lines'][number]) {
    if (!line.productId) {
      setError('Match this prescription line to a catalogue product before dispensing.');
      return;
    }
    setDispenseModal({ rx, line });
  }

  async function confirmDispense(qty: string) {
    if (!dispenseModal || !dispenseModal.line.productId) return;
    const { rx, line } = dispenseModal;
    setDispenseModal(null);
    setError(null);
    try {
      await pharmacyApi.dispensePrescription(
        rx.id,
        { notes: 'Dispensed via FEFO', lines: [{ prescriptionLineId: line.id, productId: line.productId!, quantityDispensed: qty }] },
        createIdempotencyKey()
      );
      setMsg(`Dispense recorded for Prescription #${rx.id} using automatic FEFO allocation.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Dispense failed.'); }
  }

  async function confirmCancelPrescription(reason: string) {
    if (!cancellingRx) return;
    const rxId = cancellingRx.id;
    setCancellingRx(null);
    setError(null);
    try {
      await pharmacyApi.cancelPrescription(rxId, reason);
      setMsg(`Prescription #${rxId} cancelled.`);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.'); }
  }

  function openEditPrescription(rx: PrescriptionDetail) {
    setEditingRx(rx);
    setEditLines(rx.lines.map((line) => ({
        productId: line.productId ?? '',
        existingProductId: line.productId ?? '',
        existingItem: line.prescribedItemText,
        notes: line.directionsText,
        quantityPrescribed: line.quantityPrescribed,
    })));
  }

  async function submitEditPrescription(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRx) return;
    setError(null);
    try {
      await pharmacyApi.updatePrescription(editingRx.id, {
        lines: editLines.map(lineInput),
      });
      setMsg(`Prescription #${editingRx.id} updated for review.`);
      setEditingRx(null);
      refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Prescription update failed.'); }
  }

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow={canManagePrescriptions ? 'Clinical Workflow' : 'Read-only'}
        title={canManagePrescriptions ? 'Prescription Queue & Dispensing' : 'Prescription Queue'}
        subtitle={canManagePrescriptions ? 'Record written prescriptions, verify clinical details, and dispense matched lines using automatic FEFO.' : undefined}
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <div className={pageStyles.tabs} role="group" aria-label="Prescription views">
        {(Object.keys(QUEUE_VIEWS) as QueueView[]).map((key) => (
          <button key={key} type="button"
            aria-pressed={view === key}
            className={`${pageStyles.tabBtn} ${view === key ? pageStyles.tabBtnActive : ''}`}
            onClick={() => {
              setView(key);
              setPage(1);
            }}>
            {key === 'active' ? 'Active Queue' : key === 'dispensed' ? 'Dispensed' : 'Cancelled'}
          </button>
        ))}
      </div>

      {activeQueue && (
        <section className={pageStyles.kpiGrid} aria-label="Prescription queue metrics">
          <StatCard label={search.trim() || statusFilter !== 'active' ? 'Matching Prescriptions' : 'Total in Queue'} value={total} tone="primary" />
          <StatCard label="Pending Review" value={filteredList.filter((rx) => rx.prescriptionStatus === 'pending_review').length} hint="On this page" tone="warn" />
          <StatCard label="Ready / Partial" value={filteredList.filter((rx) => rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed').length} hint="On this page" tone="success" />
          <StatCard label="Needs Attention" value={filteredList.filter((rx) => rx.prescriptionStatus === 'awaiting_clarification' || rx.prescriptionStatus === 'awaiting_stock').length} hint="On this page" tone="neutral" />
        </section>
      )}

      {canAct && (
        <SectionCard title="Record Prescription">
          <form onSubmit={createPrescription}>
            <div className="inline-fields">
              <label style={{ flex: '1 1 240px' }}>
                Patient name *
                <input id="rx-patient" value={patientName} onChange={(e) => setPatientName(e.target.value)} required />
              </label>
            </div>
            <h3 style={{ marginTop: 16, marginBottom: 10 }}>Prescription lines</h3>
            <ProductOptionsSearch onResults={addProductOptions} onError={setError} />
            {rxLines.map((line, index) => (
              <div className={pageStyles.subBox} key={index} style={{ marginBottom: 12 }}>
                <div className="inline-fields">
                  <PrescriptionLineFields line={line} products={products}
                    onChange={(value) => setRxLines((old) => old.map((x, i) => i === index ? value : x))} />
                  {rxLines.length > 1 && <button type="button" className="btn" onClick={() => setRxLines((old) => old.filter((_, i) => i !== index))}>Remove line</button>}
                </div>
              </div>
            ))}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setRxLines((old) => [...old, emptyLine])}>Add prescription line</button>
              <button className="btn btn-primary" type="submit">Add to Review Queue</button>
            </div>
          </form>
        </SectionCard>
      )}

      <SectionCard
        title={QUEUE_VIEWS[view]}
        count={loading ? undefined : total}
        actions={
          <>
            <input
              type="search"
              aria-label="Search prescriptions"
              placeholder="Search Rx #, patient, or item..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
            {activeQueue && <select
              aria-label="Filter prescriptions by status"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="active">All active statuses</option>
              <option value="pending_review">Pending review</option>
              <option value="ready">Ready</option>
              <option value="partially_dispensed">Partially dispensed</option>
              <option value="awaiting_clarification">Awaiting clarification</option>
              <option value="awaiting_stock">Awaiting stock</option>
            </select>}
          </>
        }
      >
        {loading ? <LoadingSkeleton cards={0} /> : filteredList.length === 0 ? (
          <EmptyState symbol="◷" title="No prescriptions match" body="Adjust your search or status filter." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rx #</th><th>Patient</th><th>Prescriber</th><th>Status</th><th>Prescription Lines</th>{canAct && <th>Actions</th>}</tr></thead>
              <tbody>
                {filteredList.map((rx) => (
                  <tr key={rx.id}>
                    <td><strong>#{rx.id}</strong></td>
                    <td><strong>{rx.patientName}</strong></td>
                    <td>{rx.prescriberName ?? 'Not recorded'}</td>
                    <td><StatusBadge status={rx.prescriptionStatus} /></td>
                    <td>
                      {rx.flags.map((flag) => <div className="alert alert-warning" key={flag}>{flag}</div>)}
                      {rx.lines.map((l) => (
                        <div key={l.id} style={{ marginBottom: 6 }}>
                          <strong>{formatProductSnapshot(l.prescribedItemText)}</strong> — Prescribed: {l.quantityPrescribed}, Dispensed: {l.quantityDispensed}, Remaining: {l.quantityRemaining}
                          {l.directionsText && <div><small>Notes: {l.directionsText}</small></div>}
                        </div>
                      ))}
                    </td>
                    {canAct && <td>
                      <div className="table-actions">
                        {rx.prescriptionStatus === 'pending_review' && (
                          <>
                            <button type="button" className="btn" onClick={() => openEditPrescription(rx)}>Correct details</button>
                            <button type="button" className="btn btn-primary" onClick={() => setReviewModal({ rx, outcome: 'ready' })}>Mark Ready</button>
                            <button type="button" className="btn" onClick={() => setReviewModal({ rx, outcome: 'awaiting_clarification' })}>Needs Clarification</button>
                            <button type="button" className="btn" onClick={() => setReviewModal({ rx, outcome: 'awaiting_stock' })}>Awaiting Stock</button>
                          </>
                        )}
                        {(rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed') && (
                          rx.lines.filter((line) => Number(line.quantityRemaining) > 0).map((line) => (
                            <button key={line.id} type="button" className="btn btn-primary" onClick={() => startDispense(rx, line)}>
                              Dispense {formatProductSnapshot(line.prescribedItemText)} (FEFO)
                            </button>
                          ))
                        )}
                        <button type="button" className="btn btn-danger" onClick={() => setCancellingRx(rx)}>Cancel</button>
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pageCount > 1 && (
          <div className="row-actions" aria-label="Prescription pagination">
            <button type="button" className="btn" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {pageCount}</span>
            <button type="button" className="btn" disabled={loading || page === pageCount} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </SectionCard>

      <PromptDialog
        open={canManagePrescriptions && Boolean(reviewModal)}
        title={reviewModal ? `Review Prescription #${reviewModal.rx.id}` : 'Review Prescription'}
        subtitle={reviewModal ? `${reviewModal.rx.patientName} · Outcome: ${REVIEW_OUTCOME_LABEL[reviewModal.outcome] ?? reviewModal.outcome}` : undefined}
        label="Review note (optional)"
        placeholder="Add clinical or verification note..."
        required={false}
        multiline
        confirmLabel={reviewModal ? (REVIEW_OUTCOME_LABEL[reviewModal.outcome] ?? 'Save Review') : 'Save'}
        onCancel={() => setReviewModal(null)}
        onConfirm={(note) => void confirmReview(note)}
      />

      <PromptDialog
        open={canManagePrescriptions && Boolean(dispenseModal)}
        title="Dispense Prescription Line (FEFO)"
        subtitle={dispenseModal ? `Rx #${dispenseModal.rx.id} · ${formatProductSnapshot(dispenseModal.line.prescribedItemText)} (Remaining: ${dispenseModal.line.quantityRemaining})` : undefined}
        label="Quantity to dispense *"
        inputType="number"
        min="0.001"
        max={dispenseModal?.line.quantityRemaining}
        step="0.001"
        initialValue={dispenseModal?.line.quantityRemaining ?? '1'}
        confirmLabel="Confirm Dispense"
        onCancel={() => setDispenseModal(null)}
        onConfirm={(qty) => void confirmDispense(qty)}
      />

      <PromptDialog
        open={canManagePrescriptions && Boolean(cancellingRx)}
        tone="danger"
        title={cancellingRx ? `Cancel Prescription #${cancellingRx.id}` : 'Cancel Prescription'}
        subtitle={cancellingRx?.patientName}
        label="Reason for cancellation *"
        placeholder="Provide cancellation reason..."
        confirmLabel="Cancel Prescription"
        multiline
        onCancel={() => setCancellingRx(null)}
        onConfirm={(reason) => void confirmCancelPrescription(reason)}
      />

      <Modal
        open={canManagePrescriptions && Boolean(editingRx)}
        wide
        title={editingRx ? `Correct Prescription #${editingRx.id}` : 'Correct Prescription'}
        subtitle={editingRx?.patientName}
        onClose={() => setEditingRx(null)}
      >
        <form onSubmit={submitEditPrescription}>
          <ProductOptionsSearch onResults={addProductOptions} onError={setError} />
          {editLines.map((line, index) => (
            <div key={index} className={pageStyles.subBox} style={{ marginBottom: 10 }}>
              <strong>Line {index + 1}</strong>
              <div className="inline-fields">
                <PrescriptionLineFields line={line} products={products}
                  onChange={(value) => setEditLines((old) => old.map((item, i) => i === index ? value : item))} />
              </div>
            </div>
          ))}
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingRx(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
