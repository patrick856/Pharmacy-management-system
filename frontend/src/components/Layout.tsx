import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/api';
import styles from './Layout.module.css';

interface NavItem {
  to: string;
  label: string;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', roles: ['Admin', 'Pharmacist', 'Inventory'] },
  { to: '/products/search', label: 'Product Search & Catalogue', roles: ['Admin', 'Pharmacist', 'Inventory'] },
  { to: '/checkout', label: 'Checkout (POS)', roles: ['Pharmacist'] },
  { to: '/sales', label: 'Sales & Returns', roles: ['Admin', 'Pharmacist'] },
  { to: '/prescriptions', label: 'Prescription Queue', roles: ['Admin', 'Pharmacist'] },
  { to: '/batches', label: 'Batches & Movements', roles: ['Admin', 'Pharmacist', 'Inventory'] },
  { to: '/stock-adjustments', label: 'Stock Count / Adjustment', roles: ['Inventory'] },
  { to: '/suppliers', label: 'Suppliers', roles: ['Admin', 'Inventory'] },
  { to: '/purchase-orders', label: 'Purchase Orders & Receiving', roles: ['Admin', 'Inventory'] },
  { to: '/reports', label: 'Reports', roles: ['Admin', 'Pharmacist', 'Inventory'] },
  { to: '/users', label: 'Users & Roles', roles: ['Admin'] },
  { to: '/audit-logs', label: 'Audit Log', roles: ['Admin'] },
];

export function Layout() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className={styles.shell}>
      <aside className={`${styles.sidebar} no-print`} aria-label="Primary navigation">
        <div className={styles.brand}>Pharmacy System</div>
        <div className={styles.rolePill}>
          {user.fullName} — {user.role}
        </div>
        <nav className={styles.nav}>
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => (isActive ? styles.active : '')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button type="button" className="btn" onClick={() => void logout()}>
          Sign out
        </button>
      </aside>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
