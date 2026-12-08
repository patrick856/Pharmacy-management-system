import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { pharmacyApi } from '../services/pharmacyApi';
import type { ProductSummary } from '../types/api';
import { formatEgp } from '../utils/formatters';

export function ProductDetailPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const { user } = useAuth();
  const canEdit = user?.role === 'Pharmacist';

  const [product, setProduct] = useState<ProductSummary | null>(null);
  const [form, setForm] = useState({
    productCode: '', barcode: '', brandName: '', genericName: '', strength: '',
    dosageForm: '', packSize: '', unitOfMeasure: 'pack', manufacturer: '',
    category: 'medicine', prescriptionClass: 'OTC', salePrice: '0.00', aliases: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    if (!isNew && id) {
      pharmacyApi.getProduct(id).then((res) => {
        const p = res.data;
        setProduct(p);
        setForm({
          productCode: p.productCode,
          barcode: p.barcode || '',
          brandName: p.brandName,
          genericName: p.genericName || '',
          strength: p.strength || '',
          dosageForm: p.dosageForm || '',
          packSize: p.packSize || '',
          unitOfMeasure: p.unitOfMeasure,
          manufacturer: p.manufacturer || '',
          category: p.category,
          prescriptionClass: p.prescriptionClass,
          salePrice: p.salePrice,
          aliases: p.aliases.join(', '),
        });
      }).catch((e) => setError(e.message));
    }
  }, [id, isNew]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSuccess(null);
    const payload = {
      ...form,
      aliases: form.aliases.split(',').map((a) => a.trim()).filter(Boolean),
    };
    try {
      if (isNew) {
        const res = await pharmacyApi.createProduct(payload);
        navigate(`/products/${res.data.id}`, { replace: true });
      } else if (id) {
        const res = await pharmacyApi.updateProduct(id, payload);
        setProduct(res.data);
        setSuccess('Product saved and AVL search index updated.');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setError('Unable to save product.');
      }
    }
  }

  async function confirmDeactivate() {
    if (!id) return;
    setDeactivating(true);
    setError(null);
    try {
      const res = await pharmacyApi.deactivateProduct(id);
      setProduct(res.data);
      setSuccess('Product deactivated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to deactivate product.');
    } finally {
      setDeactivating(false);
      setDeactivateOpen(false);
    }
  }

  return (
    <div>
      <h1>{isNew ? 'New Catalogue Product' : `Product: ${product?.brandName ?? ''}`}</h1>
      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {product && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>Current Saleable Availability:</strong> {product.saleableQuantity} {product.unitOfMeasure} — {formatEgp(product.salePrice)}
            </div>
            <StatusBadge status={product.availability} />
          </div>
          <small style={{ color: 'var(--color-text-muted)' }}>
            Catalogue fields are separate from batch stock. Edit quantities through Goods Receiving or Stock Adjustments.
          </small>
        </div>
      )}

      <form className="card" onSubmit={handleSave}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="productCode">Product Code *</label>
            <input id="productCode" value={form.productCode} disabled={!canEdit || !isNew} onChange={(e) => setForm({ ...form, productCode: e.target.value })} required />
            {fieldErrors.productCode && <span className="field-error">{fieldErrors.productCode}</span>}
          </div>
          <div className="field">
            <label htmlFor="barcode">Barcode</label>
            <input id="barcode" value={form.barcode} disabled={!canEdit} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
            {fieldErrors.barcode && <span className="field-error">{fieldErrors.barcode}</span>}
          </div>
          <div className="field">
            <label htmlFor="brandName">Brand Name *</label>
            <input id="brandName" value={form.brandName} disabled={!canEdit} onChange={(e) => setForm({ ...form, brandName: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="genericName">Generic Name</label>
            <input id="genericName" value={form.genericName} disabled={!canEdit} onChange={(e) => setForm({ ...form, genericName: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="strength">Strength</label>
            <input id="strength" value={form.strength} disabled={!canEdit} onChange={(e) => setForm({ ...form, strength: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="dosageForm">Dosage Form</label>
            <input id="dosageForm" value={form.dosageForm} disabled={!canEdit} onChange={(e) => setForm({ ...form, dosageForm: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="packSize">Pack Size</label>
            <input id="packSize" value={form.packSize} disabled={!canEdit} onChange={(e) => setForm({ ...form, packSize: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="uom">Unit of Measure *</label>
            <select id="uom" value={form.unitOfMeasure} disabled={!canEdit} onChange={(e) => setForm({ ...form, unitOfMeasure: e.target.value })}>
              <option value="pack">pack</option><option value="piece">piece</option><option value="mL">mL</option><option value="g">g</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="category">Category *</label>
            <select id="category" value={form.category} disabled={!canEdit} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="medicine">medicine</option><option value="medical_supply">medical_supply</option><option value="personal_care">personal_care</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="rxClass">Prescription Class *</label>
            <select id="rxClass" value={form.prescriptionClass} disabled={!canEdit} onChange={(e) => setForm({ ...form, prescriptionClass: e.target.value })}>
              <option value="OTC">OTC</option><option value="prescription_only">prescription_only</option><option value="not_applicable">not_applicable</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="salePrice">Sale Price (EGP) *</label>
            <input id="salePrice" value={form.salePrice} disabled={!canEdit} onChange={(e) => setForm({ ...form, salePrice: e.target.value })} required />
            {fieldErrors.salePrice && <span className="field-error">{fieldErrors.salePrice}</span>}
          </div>
          <div className="field">
            <label htmlFor="aliases">Search Aliases (comma-separated)</label>
            <input id="aliases" value={form.aliases} disabled={!canEdit} onChange={(e) => setForm({ ...form, aliases: e.target.value })} />
          </div>
        </div>

        {canEdit && (
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">Save Product</button>
            {!isNew && product?.isActive && (
              <button type="button" className="btn btn-danger" onClick={() => setDeactivateOpen(true)}>Deactivate</button>
            )}
          </div>
        )}
      </form>

      <ConfirmDialog
        open={deactivateOpen}
        tone="danger"
        title="Deactivate Product"
        confirmLabel="Deactivate Product"
        busy={deactivating}
        onCancel={() => setDeactivateOpen(false)}
        onConfirm={() => void confirmDeactivate()}
        message={
          <p style={{ margin: 0 }}>
            Deactivate <strong>{product?.brandName}</strong>? It will be hidden from active sales while preserving all historical transactions and batches.
          </p>
        }
      />
    </div>
  );
}

