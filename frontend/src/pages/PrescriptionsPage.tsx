import React, { useEffect, useMemo, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import modalStyles from '../components/Modal.module.css';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { PrescriptionDetail, ProductSummary } from '../types/api';
import { createIdempotencyKey } from '../utils/formatters';

const REVIEW_OUTCOME_LABEL: Record<string, string> = {
  ready: 'Mark Ready',
  awaiting_clarification: 'Needs Clarification',
  awaiting_stock: 'Awaiting Stock',
};

// UI-12 & UI-13: Prescription Queue and pharmacist workflow
export function PrescriptionsPage() {
  const { user } = useAuth();
  const canManagePrescriptions = user?.role === 'Pharmacist';
  const [list, setList] = useState<PrescriptionDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [patientName, setPatientName] = useState('');
  const [source, setSource] = useState<'paper' | 'manual_entry' | 'other'>('paper');
  const [issueDate, setIssueDate] = useState('');
  const [rxLines, setRxLines] = useState([{ productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }]);
  const [products, setProducts] = useState<ProductSummary[]>([]);

  const [reviewModal, setReviewModal] = useState<{ rx: PrescriptionDetail; outcome: string } | null>(null);
  const [dispenseModal, setDispenseModal] = useState<{ rx: PrescriptionDetail; line: PrescriptionDetail['lines'][number] } | null>(null);
  const [cancellingRx, setCancellingRx] = useState<PrescriptionDetail | null>(null);
  const [editingRx, setEditingRx] = useState<PrescriptionDetail | null>(null);
  const [editRxForm, setEditRxForm] = useState<{
    issueDate: string;
    source: string;
    lines: Array<{ productId: string | null; prescribedItemText: string; directionsText: string; quantityPrescribed: string }>;
  }>({ issueDate: '', source: 'paper', lines: [] });

  const load = () => {
    setLoading(true);
    return pharmacyApi.getPrescriptionQueue()
      .then((r) => setList(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load prescription queue.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void load();
    if (user?.role === 'Pharmacist') pharmacyApi.listProducts().then((r) => setProducts(r.data.filter((p) => p.isActive))).catch((e) => setError(e.message));
  }, [user]);

  async function createPrescription(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      await pharmacyApi.createPrescription({
        patient: { displayName: patientName, dateOfBirth: null },
        source,
        issueDate: issueDate || null,
        lines: rxLines.map((line) => ({ ...line, productId: line.productId || null })),
      });
      setPatientName(''); setRxLines([{ productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }]); setMsg('Prescription added to the review queue.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create prescription.'); }
  }

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((rx) => {
      if (statusFilter !== 'all' && rx.prescriptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        rx.id.toLowerCase().includes(q) ||
        rx.patientName.toLowerCase().includes(q) ||
        rx.lines.some((l) => l.prescribedItemText.toLowerCase().includes(q))
      );
    });
  }, [list, search, statusFilter]);

  async function confirmReview(note: string) {
    if (!reviewModal) return;
    const { rx, outcome } = reviewModal;
    setReviewModal(null);
    setError(null);
    try {
      await pharmacyApi.reviewPrescription(rx.id, outcome, note);
      setMsg(`Prescription #${rx.id} marked ${outcome}.`);
      await load();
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
      await load();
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
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Cancellation failed.'); }
  }

  function openEditPrescription(rx: PrescriptionDetail) {
    setEditingRx(rx);
    setEditRxForm({
      issueDate: rx.issueDate ?? '',
      source: rx.source,
      lines: rx.lines.map((line) => ({
        productId: line.productId ?? null,
        prescribedItemText: line.prescribedItemText,
        directionsText: line.directionsText,
        quantityPrescribed: line.quantityPrescribed,
      })),
    });
  }

  async function submitEditPrescription(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRx) return;
    setError(null);
    try {
      await pharmacyApi.updatePrescription(editingRx.id, {
        issueDate: editRxForm.issueDate || null,
        source: editRxForm.source,
        lines: editRxForm.lines,
      });
      setMsg(`Prescription #${editingRx.id} updated for review.`);
      setEditingRx(null);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Prescription update failed.'); }
  }

  const pendingCount = list.filter((rx) => rx.prescriptionStatus === 'pending_review').length;
  const readyCount = list.filter((rx) => rx.prescriptionStatus === 'ready' || rx.prescriptionStatus === 'partially_dispensed').length;
  const attentionCount = list.filter((rx) => rx.prescriptionStatus === 'awaiting_clarification' || rx.prescriptionStatus === 'awaiting_stock').length;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow={canManagePrescriptions ? 'Clinical Workflow' : 'Read-only'}
        title={canManagePrescriptions ? 'Prescription Queue & Dispensing' : 'Prescription Queue'}
        subtitle={canManagePrescriptions ? 'Record written prescriptions, verify clinical details, and dispense matched lines using automatic FEFO.' : undefined}
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <section className={pageStyles.kpiGrid} aria-label="Prescription queue metrics">
        <StatCard label="Total in Queue" value={list.length} tone="primary" />
        <StatCard label="Pending Review" value={pendingCount} tone={pendingCount > 0 ? 'warn' : 'success'} />
        <StatCard label="Ready / Partial" value={readyCount} tone="success" />
        <StatCard label="Needs Attention" value={attentionCount} hint="Clarification or stock wait" tone={attentionCount > 0 ? 'danger' : 'neutral'} />
      </section>

      {canManagePrescriptions && (
        <SectionCard title="Record Prescription">
          <form onSubmit={createPrescription}>
            <div className="inline-fields">
              <label style={{ flex: '1 1 240px' }}>
                Patient name (fictional) *
                <input id="rx-patient" value={patientName} onChange={(e) => setPatientName(e.target.value)} required />
              </label>
              <label>
                Source
                <select value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
                  <option value="paper">Paper</option>
                  <option value="manual_entry">Manual entry</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                Issue date
                <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </label>
            </div>
            <h3 style={{ marginTop: 16, marginBottom: 10 }}>Prescription lines</h3>
            {rxLines.map((line, index) => (
              <div className={pageStyles.subBox} key={index} style={{ marginBottom: 12 }}>
                <div className="inline-fields">
                  <label>Catalogue product (optional) <select value={line.productId} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, productId: e.target.value } : x))}>
                    <option value="">Unmatched / choose later</option>{products.map((p) => <option key={p.id} value={p.id}>{p.brandName} {p.strength}</option>)}
                  </select></label>
                  <label>Prescribed item as written <input value={line.prescribedItemText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, prescribedItemText: e.target.value } : x))} required /></label>
                  <label>Directions exactly as written <input value={line.directionsText} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, directionsText: e.target.value } : x))} required /></label>
                  <label>Quantity <input type="number" min="0.001" step="0.001" value={line.quantityPrescribed} onChange={(e) => setRxLines((old) => old.map((x, i) => i === index ? { ...x, quantityPrescribed: e.target.value } : x))} required /></label>
                  {rxLines.length > 1 && <button type="button" className="btn" onClick={() => setRxLines((old) => old.filter((_, i) => i !== index))}>Remove line</button>}
                </div>
              </div>
            ))}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setRxLines((old) => [...old, { productId: '', prescribedItemText: '', directionsText: '', quantityPrescribed: '1' }])}>Add prescription line</button>
              <button className="btn btn-primary" type="submit">Add to Review Queue</button>
            </div>
          </form>
        </SectionCard>
      )}

      {loading && list.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Active Work Queue"
          count={filteredList.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search prescriptions"
                placeholder="Search Rx #, patient, or item..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter prescriptions by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending_review">Pending review</option>
                <option value="ready">Ready</option>
                <option value="partially_dispensed">Partially dispensed</option>
                <option value="awaiting_clarification">Awaiting clarification</option>
                <option value="awaiting_stock">Awaiting stock</option>
                <option value="dispensed">Dispensed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </>
          }
        >
          {filteredList.length === 0 ? (
            <EmptyState symbol="◷" title="No prescriptions match" body="Adjust your search or status filter." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Rx #</th><th>Patient</th><th>Prescription Details</th><th>Status</th><th>Lines &amp; Directions</th>{canManagePrescriptions && <th>Actions</th>}</tr></thead>
                <tbody>
                  {filteredList.map((rx) => (
                    <tr key={rx.id}>
                      <td><strong>#{rx.id}</strong></td>
                      <td><strong>{rx.patientName}</strong></td>
                      <td>
                        <div>Issued: {rx.issueDate ?? 'Not recorded'}</div>
                        <div>Prescriber: {rx.prescriberName ?? 'Not recorded'}</div>
                        <div>Source: {rx.source.replaceAll('_', ' ')}</div>
                      </td>
                      <td><StatusBadge status={rx.prescriptionStatus} /></td>
                      <td>
                        {rx.flags.map((flag) => <div className="alert alert-warning" key={flag}>{flag}</div>)}
                        {rx.lines.map((l) => (
                          <div key={l.id} style={{ marginBottom: 6 }}>
                            <strong>{l.prescribedItemText}</strong> — Prescribed: {l.quantityPrescribed}, Dispensed: {l.quantityDispensed}, Remaining: {l.quantityRemaining}
                            <div><small>Directions: {l.directionsText}</small></div>
                          </div>
                        ))}
                      </td>
                      {canManagePrescriptions && <td>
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
                                Dispense {line.prescribedItemText} (FEFO)
                              </button>
                            ))
                          )}
                          {rx.prescriptionStatus !== 'dispensed' && rx.prescriptionStatus !== 'cancelled' && (
                            <button type="button" className="btn btn-danger" onClick={() => setCancellingRx(rx)}>Cancel</button>
                          )}
                        </div>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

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
        subtitle={dispenseModal ? `Rx #${dispenseModal.rx.id} · ${dispenseModal.line.prescribedItemText} (Remaining: ${dispenseModal.line.quantityRemaining})` : undefined}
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
          <div className="inline-fields" style={{ marginBottom: 14 }}>
            <label>
              Issue date (blank if unknown)
              <input
                type="date"
                value={editRxForm.issueDate}
                onChange={(e) => setEditRxForm({ ...editRxForm, issueDate: e.target.value })}
              />
            </label>
            <label>
              Source
              <select
                value={editRxForm.source}
                onChange={(e) => setEditRxForm({ ...editRxForm, source: e.target.value })}
              >
                <option value="paper">Paper</option>
                <option value="manual_entry">Manual entry</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>
          {editRxForm.lines.map((line, idx) => (
            <div key={idx} className={modalStyles.lineCard} style={{ marginBottom: 10 }}>
              <strong>Line {idx + 1}</strong>
              <div className="field" style={{ marginBottom: 4 }}>
                <label htmlFor={`edit-rx-item-${idx}`}>Prescribed item as written *</label>
                <input
                  id={`edit-rx-item-${idx}`}
                  value={line.prescribedItemText}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, prescribedItemText: e.target.value } : l),
                  }))}
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: 4 }}>
                <label htmlFor={`edit-rx-dir-${idx}`}>Directions exactly as written *</label>
                <input
                  id={`edit-rx-dir-${idx}`}
                  value={line.directionsText}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, directionsText: e.target.value } : l),
                  }))}
                  required
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor={`edit-rx-qty-${idx}`}>Prescribed quantity *</label>
                <input
                  id={`edit-rx-qty-${idx}`}
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={line.quantityPrescribed}
                  onChange={(e) => setEditRxForm((old) => ({
                    ...old,
                    lines: old.lines.map((l, i) => i === idx ? { ...l, quantityPrescribed: e.target.value } : l),
                  }))}
                  required
                />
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
