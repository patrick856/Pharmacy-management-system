import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/api';
import styles from './Layout.module.css';

interface NavItem {
  to: string;
  label: string;
  group: 'Overview' | 'Clinical & Sales' | 'Supply Chain' | 'Governance';
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', group: 'Overview', roles: ['Admin', 'Pharmacist'] },
  { to: '/products/search', label: 'Product Catalogue', group: 'Overview', roles: ['Admin', 'Pharmacist'] },
  { to: '/checkout', label: 'Checkout (POS)', group: 'Clinical & Sales', roles: ['Pharmacist'] },
  { to: '/sales', label: 'Sales & Returns', group: 'Clinical & Sales', roles: ['Admin', 'Pharmacist'] },
  { to: '/prescriptions', label: 'Prescription Queue', group: 'Clinical & Sales', roles: ['Admin', 'Pharmacist'] },
  { to: '/batches', label: 'Batches & Movements', group: 'Supply Chain', roles: ['Admin'] },
  { to: '/suppliers', label: 'Suppliers', group: 'Supply Chain', roles: ['Admin', 'Pharmacist'] },
  { to: '/purchase-orders', label: 'Purchase Orders', group: 'Supply Chain', roles: ['Admin', 'Pharmacist'] },
  { to: '/reports', label: 'Reports', group: 'Governance', roles: ['Admin'] },
  { to: '/users', label: 'Users & Roles', group: 'Governance', roles: ['Admin'] },
  { to: '/audit-logs', label: 'Audit Log', group: 'Governance', roles: ['Admin'] },
];

const GROUPS: Array<NavItem['group']> = ['Overview', 'Clinical & Sales', 'Supply Chain', 'Governance'];

export function Layout() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className={styles.shell}>
      <aside className={`${styles.sidebar} no-print`} aria-label="Primary navigation">
        <div className={styles.brandBlock}>
          <div className={styles.brandIcon} aria-hidden="true"><span className={styles.brandGlyph}>+</span></div>
          <div>
            <div className={styles.brand}>Pharmacy System</div>
            <div className={styles.brandSub}>Operations Portal</div>
          </div>
        </div>

        <div className={styles.roleCard}>
          <div className={styles.roleName}>{user.fullName}</div>
          <span className={styles.roleBadge}>{user.role}</span>
        </div>

        <nav className={styles.nav}>
          {GROUPS.map((group) => {
            const items = visibleItems.filter((item) => item.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className={styles.navGroup}>
                <div className={styles.navGroupLabel}>{group}</div>
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) => (isActive ? styles.active : '')}
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <button type="button" className={styles.signOutBtn} onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </aside>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
