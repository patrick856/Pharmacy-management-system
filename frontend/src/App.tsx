import { ReportDetailPage } from './pages/ReportDetailPage';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CheckoutPage } from './pages/CheckoutPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ProductSearchPage } from './pages/ProductSearchPage';
import {
  AuditLogsPage,
  BatchesPage,
  PrescriptionsPage,
  PurchaseOrdersPage,
  ReportsPage,
  SalesPage,
  SuppliersPage,
  UsersPage,
} from './pages/RemainingPages';

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <div style={{ padding: 32 }}>Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout />;
}

function AdminRoutes() {
  const { user } = useAuth();
  return user?.role === 'Admin' ? <Outlet /> : <Navigate to="/" replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/products/search" element={<ProductSearchPage />} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/sales" element={<SalesPage />} />
            <Route path="/prescriptions" element={<PrescriptionsPage />} />
            <Route element={<AdminRoutes />}>
              <Route path="/batches" element={<BatchesPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/reports/:kind" element={<ReportDetailPage />} />
            </Route>
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/purchase-orders" element={<PurchaseOrdersPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
