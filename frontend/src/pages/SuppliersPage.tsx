import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { Supplier } from '../types/api';

// UI-06: Suppliers
export function SuppliersPage() {
  const { user } = useAuth();
  const canManageSuppliers = user?.role === 'Admin' || user?.role === 'Pharmacist';
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [editForm, setEditForm] = useState({ supplierName: '', contactName: '', phone: '', email: '', address: '' });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    return pharmacyApi.listSuppliers()
      .then((r) => setSuppliers(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load suppliers.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      await pharmacyApi.createSupplier({ supplierName: name, phone });
      setName('');
      setPhone('');
      setMsg('Supplier added.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create supplier.'); }
  }

  function openEdit(s: Supplier) {
    setEditingSupplier(s);
    setEditForm({
      supplierName: s.supplierName,
      contactName: s.contactName ?? '',
      phone: s.phone ?? '',
      email: s.email ?? '',
      address: s.address ?? '',
    });
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSupplier) return;
    setError(null);
    setMsg(null);
    try {
      await pharmacyApi.updateSupplier(editingSupplier.id, editForm);
      setEditingSupplier(null);
      setMsg('Supplier updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update supplier.');
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'inactive' && s.isActive) return false;
      if (!q) return true;
      return (
        s.supplierName.toLowerCase().includes(q) ||
        (s.contactName ?? '').toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, statusFilter]);

  const activeCount = suppliers.filter((s) => s.isActive).length;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Vendor Directory"
        title="Suppliers"
        subtitle="Manage pharmaceutical wholesalers, contact details, active status, and supplier purchase logs."
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <section className={pageStyles.kpiGrid} aria-label="Supplier directory summary">
        <StatCard label="Total Suppliers" value={suppliers.length} tone="primary" />
        <StatCard label="Active" value={activeCount} hint="Available for purchase orders" tone="success" />
        <StatCard label="Inactive" value={suppliers.length - activeCount} hint="Preserved for historical orders" tone="neutral" />
      </section>

      {canManageSuppliers && (
        <SectionCard title="Add New Supplier">
          <form onSubmit={handleCreate}>
            <div className="inline-fields">
              <label style={{ flex: '1 1 220px' }}>
                Supplier name *
                <input placeholder="Supplier name" value={name} onChange={(e) => setName(e.target.value)} required />
              </label>
              <label style={{ flex: '1 1 180px' }}>
                Phone
                <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
              <button type="submit" className="btn btn-primary">Add Supplier</button>
            </div>
          </form>
        </SectionCard>
      )}

      {loading && suppliers.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Registered Suppliers"
          count={filtered.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search suppliers"
                placeholder="Search name, contact, or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter suppliers by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </>
          }
        >
          {filtered.length === 0 ? (
            <EmptyState
              symbol="▤"
              title="No suppliers match"
              body="Add a supplier above or clear your search filter."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="row-actions">
                          <strong>{s.supplierName}</strong>
                          <Link to={(user?.role === 'Admin' ? '/reports/purchasing' : '/purchase-orders') + '?supplierId=' + s.id}>Purchase log</Link>
                        </div>
                      </td>
                      <td>{s.contactName || '—'}</td>
                      <td>{s.phone || '—'}</td>
                      <td><StatusBadge status={s.isActive ? 'available' : 'inactive'} /></td>
                      <td>
                        {canManageSuppliers && (
                          <div className="table-actions">
                            <button type="button" className="btn" onClick={() => openEdit(s)}>Edit</button>
                            <button type="button" className="btn" onClick={async () => {
                              try { await pharmacyApi.updateSupplier(s.id, { isActive: !s.isActive }); await load(); }
                              catch (e) { setError(e instanceof Error ? e.message : 'Could not update supplier.'); }
                            }}>{s.isActive ? 'Deactivate' : 'Reactivate'}</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <Modal
        open={canManageSuppliers && Boolean(editingSupplier)}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.supplierName}` : 'Edit Supplier'}
        onClose={() => setEditingSupplier(null)}
      >
        <form onSubmit={submitEdit}>
          <div className="field">
            <label htmlFor="edit-sup-name">Supplier name *</label>
            <input
              id="edit-sup-name"
              value={editForm.supplierName}
              onChange={(e) => setEditForm({ ...editForm, supplierName: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-contact">Contact name</label>
            <input
              id="edit-sup-contact"
              value={editForm.contactName}
              onChange={(e) => setEditForm({ ...editForm, contactName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-phone">Phone</label>
            <input
              id="edit-sup-phone"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-email">Email</label>
            <input
              id="edit-sup-email"
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="edit-sup-address">Address</label>
            <input
              id="edit-sup-address"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            />
          </div>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingSupplier(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Supplier</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
