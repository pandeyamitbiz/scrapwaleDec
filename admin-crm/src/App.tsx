import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { AlertBell } from './components/AlertBell';
import { ChangePassword } from './components/ChangePassword';
import { useAuth } from './auth';
import { repo } from './data/repo';
import type { Permission } from './data/types';
import { Login } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { OrderDetailPage, OrdersPage } from './pages/Orders';
import { VendorDetailPage, VendorsPage } from './pages/Vendors';
import { BusinessKycPage } from './pages/BusinessKyc';
import { AuditPage, CustomersPage, DeletionsPage, LeadsPage, PaymentsPage } from './pages/Lists';
import { FeePlansPage } from './pages/Pricing';
import { PriceCitiesPage, PriceZonesPage, ZonePricesPage } from './pages/PriceExplorer';
import { RateCitiesPage, RateZonePage, RateZonesPage } from './pages/VendorRates';
import { SubscriptionsPage } from './pages/Subscriptions';
import { CatalogPage } from './pages/Catalog';
import { CitiesPage, LibraryPage } from './pages/Library';
import { PincodesPage } from './pages/Pincodes';
import { CouponsPage } from './pages/Coupons';
import { RolesPage } from './pages/Roles';
import { StaffPage } from './pages/Staff';
import { RatingsPage } from './pages/Ratings';
import { ItemRequestsPage } from './pages/ItemRequests';
import { TemplatesPage } from './pages/Templates';
import { HealthPage, SettingsPage } from './pages/System';

interface NavItem { to: string; label: string; perm: Permission; group: string; badge?: 'kyc' | 'bizkyc' | 'disputes' | 'reports' }
const NAV: NavItem[] = [
  { to: '/orders', label: 'Orders', perm: 'orders.view', group: 'Operations', badge: 'disputes' },
  { to: '/vendors', label: 'Vendors', perm: 'vendors.view', group: 'Operations', badge: 'kyc' },
  { to: '/business-kyc', label: 'Business KYC', perm: 'vendors.kyc', group: 'Operations', badge: 'bizkyc' },
  { to: '/ratings', label: 'Ratings', perm: 'ratings.moderate', group: 'Operations', badge: 'reports' },
  { to: '/customers', label: 'Customers', perm: 'customers.view', group: 'Operations' },
  { to: '/catalog', label: 'Scrap catalog', perm: 'catalog.edit', group: 'Catalog' },
  { to: '/item-requests', label: 'Vendor item requests', perm: 'catalog.edit', group: 'Catalog' },
  { to: '/pincodes', label: 'Pincodes and zones', perm: 'pricing.edit', group: 'Catalog' },
  { to: '/prices', label: 'Price matrix', perm: 'pricing.edit', group: 'Catalog' },
  { to: '/vendor-rates', label: 'Vendor rates', perm: 'pricing.edit', group: 'Catalog' },
  { to: '/cities', label: 'Cities', perm: 'catalog.edit', group: 'Catalog' },
  { to: '/library', label: 'Pincode library', perm: 'pricing.edit', group: 'Catalog' },
  { to: '/plans', label: 'Vendor fee plans', perm: 'plans.edit', group: 'Money' },
  { to: '/subscriptions', label: 'Vendor subscriptions', perm: 'plans.edit', group: 'Money' },
  { to: '/coupons', label: 'Vendor coupons', perm: 'coupons.manage', group: 'Money' },
  { to: '/payments', label: 'Payments', perm: 'payments.view', group: 'Money' },
  { to: '/templates', label: 'Notification templates', perm: 'templates.edit', group: 'Inbox' },
  { to: '/leads', label: 'Website leads', perm: 'leads.view', group: 'Inbox' },
  { to: '/deletions', label: 'Deletion requests', perm: 'deletions.manage', group: 'Inbox' },
  { to: '/health', label: 'System health', perm: 'health.view', group: 'System' },
  { to: '/audit', label: 'Audit log', perm: 'audit.view', group: 'System' },
  { to: '/staff', label: 'Staff', perm: 'roles.edit', group: 'System' },
  { to: '/roles', label: 'Roles', perm: 'roles.edit', group: 'System' },
  { to: '/settings', label: 'Settings', perm: 'settings.edit', group: 'System' },
];

function Guard({ perm, children }: { perm?: Permission; children: ReactNode }) {
  const { staff, can } = useAuth();
  const loc = useLocation();
  if (!staff) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (perm && !can(perm)) {
    return <div className="banner err">Your role ({staff.role}) cannot open this page. Ask a Super Admin if you need access.</div>;
  }
  return <>{children}</>;
}

function Shell({ children }: { children: ReactNode }) {
  const { staff, can, signOut } = useAuth();
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => repo.dashboard(), enabled: can('orders.view') || can('vendors.view') });
  const badge = (b?: NavItem['badge']) => (b === 'kyc' ? data?.kycPending : b === 'bizkyc' ? data?.bizKycPending : b === 'reports' ? data?.ratingReports : b === 'disputes' ? (data?.disputes ?? 0) + (data?.needsAdmin ?? 0) : 0);
  let last = '';
  const [pw, setPw] = useState(false);
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><i /><span>Scrapwale Admin</span></div>
        <nav aria-label="Main">
          <NavLink to="/" end><span className="lbl">Dashboard</span></NavLink>
          {NAV.filter((n) => can(n.perm)).map((n) => {
            const head = n.group !== last ? <div className="group" key={n.group}>{n.group}</div> : null;
            last = n.group;
            const c = badge(n.badge);
            return (
              <span key={n.to}>{head}
                <NavLink to={n.to}><span className="lbl">{n.label}</span>{c ? <span className="count" title="Needs attention">{c}</span> : null}</NavLink>
              </span>
            );
          })}
        </nav>
      </aside>
      <div className="main">
        <header className="top">
          <span className="muted small">admin.scrapwale.tech</span>
          <span className="row small">{can('orders.view') && <AlertBell />}{staff?.name} <span className="muted">({staff?.role})</span>
            <button className="btn sm" onClick={() => setPw(true)}>Change my password</button>
            <button className="btn sm" onClick={() => void signOut()}>Sign out</button></span>
        </header>
        <main className="content">{children}</main>
        <footer className="credit">Designed and Developed by <a href="https://ameetpandey.com" target="_blank" rel="noopener">Amit Pandey</a></footer>
        {pw && <ChangePassword onClose={() => setPw(false)} />}
      </div>
    </div>
  );
}

export function App() {
  const { staff, loading } = useAuth();
  if (loading) return <div className="empty">Checking your sign-in...</div>;
  return (
    <Routes>
      <Route path="/login" element={staff ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/*" element={
        <Guard>
          <Shell>
            <Routes>
              <Route index element={<DashboardPage />} />
              <Route path="orders" element={<Guard perm="orders.view"><OrdersPage /></Guard>} />
              <Route path="orders/:id" element={<Guard perm="orders.view"><OrderDetailPage /></Guard>} />
              <Route path="ratings" element={<Guard perm="ratings.moderate"><RatingsPage /></Guard>} />
              <Route path="vendors" element={<Guard perm="vendors.view"><VendorsPage /></Guard>} />
              <Route path="vendors/:id" element={<Guard perm="vendors.view"><VendorDetailPage /></Guard>} />
              <Route path="business-kyc" element={<Guard perm="vendors.kyc"><BusinessKycPage /></Guard>} />
              <Route path="customers" element={<Guard perm="customers.view"><CustomersPage /></Guard>} />
              <Route path="catalog" element={<Guard perm="catalog.edit"><CatalogPage /></Guard>} />
              <Route path="item-requests" element={<Guard perm="catalog.edit"><ItemRequestsPage /></Guard>} />
              <Route path="cities" element={<Guard perm="catalog.edit"><CitiesPage /></Guard>} />
              <Route path="library" element={<Guard perm="pricing.edit"><LibraryPage /></Guard>} />
              <Route path="templates" element={<Guard perm="templates.edit"><TemplatesPage /></Guard>} />
              <Route path="staff" element={<Guard perm="roles.edit"><StaffPage /></Guard>} />
              <Route path="roles" element={<Guard perm="roles.edit"><RolesPage /></Guard>} />
              <Route path="pincodes" element={<Guard perm="pricing.edit"><PincodesPage /></Guard>} />
              <Route path="coupons" element={<Guard perm="coupons.manage"><CouponsPage /></Guard>} />
              <Route path="prices" element={<Guard perm="pricing.edit"><PriceCitiesPage /></Guard>} />
              <Route path="prices/:city" element={<Guard perm="pricing.edit"><PriceZonesPage /></Guard>} />
              <Route path="prices/:city/:zoneId" element={<Guard perm="pricing.edit"><ZonePricesPage /></Guard>} />
              <Route path="vendor-rates" element={<Guard perm="pricing.edit"><RateCitiesPage /></Guard>} />
              <Route path="vendor-rates/:city" element={<Guard perm="pricing.edit"><RateZonesPage /></Guard>} />
              <Route path="vendor-rates/:city/:zoneId" element={<Guard perm="pricing.edit"><RateZonePage /></Guard>} />
              <Route path="plans" element={<Guard perm="plans.edit"><FeePlansPage /></Guard>} />
              <Route path="subscriptions" element={<Guard perm="plans.edit"><SubscriptionsPage /></Guard>} />
              <Route path="payments" element={<Guard perm="payments.view"><PaymentsPage /></Guard>} />
              <Route path="leads" element={<Guard perm="leads.view"><LeadsPage /></Guard>} />
              <Route path="deletions" element={<Guard perm="deletions.manage"><DeletionsPage /></Guard>} />
              <Route path="health" element={<Guard perm="health.view"><HealthPage /></Guard>} />
              <Route path="audit" element={<Guard perm="audit.view"><AuditPage /></Guard>} />
              <Route path="settings" element={<Guard perm="settings.edit"><SettingsPage /></Guard>} />
              <Route path="settings/:section" element={<Guard perm="settings.edit"><SettingsPage /></Guard>} />
              <Route path="*" element={<div className="empty">This page does not exist.</div>} />
            </Routes>
          </Shell>
        </Guard>
      } />
    </Routes>
  );
}
