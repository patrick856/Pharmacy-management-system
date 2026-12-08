import React, { useEffect, useMemo, useState } from 'react';
import { Modal, PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { StatusBadge } from '../components/StatusBadge';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { UserAccountDto } from '../types/api';

// UI-15: User Management (Admin)
export function UsersPage() {
  const [users, setUsers] = useState<UserAccountDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'Admin' | 'Pharmacist'>('all');
  const [form, setForm] = useState({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
  const [editingUser, setEditingUser] = useState<UserAccountDto | null>(null);
  const [editUserForm, setEditUserForm] = useState({ fullName: '', email: '' });
  const [resettingUser, setResettingUser] = useState<UserAccountDto | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    return pharmacyApi.listUsers()
      .then((r) => setUsers(r.data))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load users.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { void load(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      await pharmacyApi.createUser(form);
      setForm({ username: '', fullName: '', email: '', role: 'Pharmacist', password: '' });
      setMsg('User account created.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create user.'); }
  }

  function openEditUser(u: UserAccountDto) {
    setEditingUser(u);
    setEditUserForm({ fullName: u.fullName, email: u.email ?? '' });
  }

  async function submitEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    try {
      await pharmacyApi.updateUser(editingUser.id, editUserForm);
      setEditingUser(null);
      setMsg('User account updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user.');
    }
  }

  async function confirmResetPassword(newPassword: string) {
    if (!resettingUser) return;
    const target = resettingUser;
    setResettingUser(null);
    setError(null);
    try {
      await pharmacyApi.resetUserPassword(target.id, newPassword);
      setMsg(`Password reset for ${target.username}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Password reset failed.');
    }
  }

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const activeCount = users.filter((u) => u.isActive).length;
  const adminCount = users.filter((u) => u.role === 'Admin').length;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Access & Security"
        title="User & Role Management"
        subtitle="Provision staff accounts, assign Admin or Pharmacist roles, and manage account status or credentials."
      />

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 0 }}>{msg}</div>}

      <section className={pageStyles.kpiGrid} aria-label="User account metrics">
        <StatCard label="Total Accounts" value={users.length} tone="primary" />
        <StatCard label="Active Accounts" value={activeCount} tone="success" />
        <StatCard label="Admins" value={adminCount} tone="info" />
        <StatCard label="Pharmacists" value={users.length - adminCount} tone="neutral" />
      </section>

      <SectionCard title="Create Staff Account">
        <form onSubmit={handleCreate}>
          <div className="inline-fields">
            <label>Username * <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required /></label>
            <label>Full Name * <input placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></label>
            <label>Email <input type="email" placeholder="Email (optional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label>Role <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option>
            </select></label>
            <label>Initial Password * <input type="password" placeholder="Min 8 chars" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></label>
            <button type="submit" className="btn btn-primary">Create User</button>
          </div>
        </form>
      </SectionCard>

      {loading && users.length === 0 ? (
        <LoadingSkeleton cards={0} />
      ) : (
        <SectionCard
          title="Staff Accounts"
          count={filteredUsers.length}
          actions={
            <>
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search username, name, or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Filter users by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
              >
                <option value="all">All roles</option>
                <option value="Admin">Admin</option>
                <option value="Pharmacist">Pharmacist</option>
              </select>
            </>
          }
        >
          {filteredUsers.length === 0 ? (
            <EmptyState symbol="👤" title="No accounts match" body="Adjust your search term or role filter." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Username</th><th>Full Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td><code>{u.username}</code></td>
                      <td><strong>{u.fullName}</strong></td>
                      <td>{u.email || '—'}</td>
                      <td><select aria-label={`Role for ${u.username}`} value={u.role} onChange={async (e) => {
                        try { await pharmacyApi.updateUser(u.id, { role: e.target.value }); await load(); }
                        catch (err) { setError(err instanceof Error ? err.message : 'Could not update role.'); }
                      }}><option value="Admin">Admin</option><option value="Pharmacist">Pharmacist</option></select></td>
                      <td><StatusBadge status={u.isActive ? 'available' : 'inactive'} /></td>
                      <td>
                        <div className="table-actions">
                          <button type="button" className="btn" onClick={() => openEditUser(u)}>Edit</button>
                          <button
                            type="button"
                            className="btn"
                            onClick={async () => { try { await pharmacyApi.updateUser(u.id, { isActive: !u.isActive }); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not update account.'); } }}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button type="button" className="btn" onClick={() => setResettingUser(u)}>Reset password</button>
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

      <Modal
        open={Boolean(editingUser)}
        title={editingUser ? `Edit User — ${editingUser.username}` : 'Edit User'}
        onClose={() => setEditingUser(null)}
      >
        <form onSubmit={submitEditUser}>
          <div className="field">
            <label htmlFor="edit-user-name">Full name *</label>
            <input
              id="edit-user-name"
              value={editUserForm.fullName}
              onChange={(e) => setEditUserForm({ ...editUserForm, fullName: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="edit-user-email">Email</label>
            <input
              id="edit-user-email"
              type="email"
              value={editUserForm.email}
              onChange={(e) => setEditUserForm({ ...editUserForm, email: e.target.value })}
            />
          </div>
          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditingUser(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save User</button>
          </div>
        </form>
      </Modal>

      <PromptDialog
        open={Boolean(resettingUser)}
        title={resettingUser ? `Reset Password — ${resettingUser.username}` : 'Reset Password'}
        subtitle={resettingUser?.fullName}
        label="New password (minimum 8 characters) *"
        inputType="password"
        minLength={8}
        placeholder="Enter new password..."
        confirmLabel="Reset Password"
        onCancel={() => setResettingUser(null)}
        onConfirm={(pw) => void confirmResetPassword(pw)}
      />
    </div>
  );
}
