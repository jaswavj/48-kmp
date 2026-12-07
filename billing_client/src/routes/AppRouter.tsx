import { lazy, Suspense, type ReactElement } from 'react';
import { HashRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import Login from '../login/Login';

const MainLayout = lazy(() => import('../main-layout/MainLayout'));
const AuthGuard = lazy(() => import('../auth-guard/AuthGuard'));
const SidebarProvider = lazy(() =>
  import('../context/SidebarContext').then((m) => ({ default: m.SidebarProvider }))
);
const BillingLayout = lazy(() => import('../billing/BillingLayout'));
const ModuleAccessGuard = lazy(() => import('../billing/components/ModuleAccessGuard'));
const DefaultAppRedirect = lazy(() =>
  import('../billing/components/ModuleAccessGuard').then((m) => ({ default: m.DefaultAppRedirect }))
);
const DashboardPage = lazy(() => import('../billing/pages/dashboard/DashboardPage'));
const CreateInvoicePage = lazy(() => import('../billing/pages/invoice/CreateInvoicePage'));
const InvoiceListPage = lazy(() => import('../billing/pages/invoice/InvoiceListPage'));
const CustomerBalancePage = lazy(() => import('../billing/pages/credit/CustomerBalancePage'));
const CreateUserPage = lazy(() => import('../billing/pages/users/CreateUserPage'));
const ModulePermissionPage = lazy(() => import('../billing/pages/users/PermissionPage'));
const ChangePasswordPage = lazy(() => import('../billing/pages/users/ChangePasswordPage'));
const CompanyDetailsPage = lazy(() => import('../billing/pages/admin/CompanyDetailsPage'));
const ExpenseTypePage = lazy(() => import('../billing/pages/expense/ExpenseTypePage'));
const ExpenseEntryPage = lazy(() => import('../billing/pages/expense/ExpenseEntryPage'));
const ExpenseReportPage = lazy(() => import('../billing/pages/expense/ExpenseReportPage'));

const guard = (element: ReactElement) => <AuthGuard component={element} />;

const AppRouter = () => {
  return (
    <Router>
      <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Loading…</div>}>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route
            element={guard(
              <SidebarProvider>
                <MainLayout />
              </SidebarProvider>
            )}
          >
            <Route path="/app" element={<BillingLayout />}>
              <Route path="users/change-password" element={<ChangePasswordPage />} />
              <Route element={<ModuleAccessGuard />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="create-invoice" element={<CreateInvoicePage />} />
              <Route path="invoice-list" element={<InvoiceListPage />} />
              <Route path="credit/customer-balance" element={<CustomerBalancePage />} />
              <Route path="users/create" element={<CreateUserPage />} />
              <Route path="users/permission" element={<ModulePermissionPage />} />
              <Route path="admin/company-details" element={<CompanyDetailsPage />} />
              <Route path="expense/type" element={<ExpenseTypePage />} />
              <Route path="expense/entry" element={<ExpenseEntryPage />} />
              <Route path="expense/report" element={<ExpenseReportPage />} />
              </Route>
              <Route index element={<DefaultAppRedirect />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
};

export default AppRouter;
