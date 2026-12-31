import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { repo } from '../data/repo';
import { ago, rupees } from '../format';
import { ErrorBox, OrderBadge, PageHead, Skeleton } from '../components/ui';

export function DashboardPage() {
  const nav = useNavigate();
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: () => repo.dashboard() });
  if (error) return <ErrorBox error={error} retry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton n={6} />;
  const max = Math.max(...data.weekOrders.map((d) => d.orders));
  const stat = (n: number, l: string, to: string, cls = '') => (
    <Link to={to} className={`card stat ${cls}`} style={{ color: 'inherit', textDecoration: 'none' }}>
      <div className="l">{l}</div><div className="n">{n}</div>
    </Link>
  );
  return (
    <>
      <PageHead title="Dashboard" sub="What needs attention right now" />
      <div className="grid g4">
        {stat(data.today.orders, 'Orders in the last 24 h', '/orders')}
        {stat(data.today.searching, 'Searching for a vendor', '/orders', data.today.searching ? 'warn' : '')}
        {stat(data.today.noVendor, 'No vendor found', '/orders', data.today.noVendor ? 'bad' : '')}
        {stat(data.needsAdmin, 'Orders waiting for an admin', '/orders', data.needsAdmin ? 'bad' : '')}
        {stat(data.disputes, 'Orders under review', '/orders', data.disputes ? 'bad' : '')}
        {stat(data.kycPending, 'Vendor KYC waiting', '/vendors', data.kycPending ? 'warn' : '')}
        {stat(data.bizKycPending, 'Business KYC waiting', '/business-kyc', data.bizKycPending ? 'warn' : '')}
        {stat(data.onlineVendors, 'Vendors online', '/vendors')}
        {stat(data.expiringSubs, 'Fee plans in grace or expired', '/vendors', data.expiringSubs ? 'warn' : '')}
        {stat(data.today.completed, 'Completed in 24 h', '/orders')}
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Orders, last 7 days</h2>
          <div className="bars" role="img" aria-label="Orders per day, with completed shown darker">
            {data.weekOrders.map((d) => (
              <div className="b" key={d.day}>
                <span className="small">{d.orders}</span>
                <div className="col" style={{ height: `${(d.orders / max) * 80}%` }}><i style={{ height: `${(d.completed / d.orders) * 100}%` }} /></div>
                <span className="muted small">{d.day}</span>
              </div>
            ))}
          </div>
          <div className="hint" style={{ marginTop: 8 }}>Dark part = completed.</div>
        </div>
        <div className="card">
          <h2>Latest orders</h2>
          <table>
            <tbody>
              {data.recent.map((o) => (
                <tr key={o.id} className="click" onClick={() => nav(`/orders/${o.id}`)}>
                  <td><span className="mono">{o.id}</span></td><td>{o.customer}</td>
                  <td><OrderBadge s={o.status} /></td><td className="right muted small">{ago(o.createdAt)}</td>
                  <td className="right">{rupees(o.totalPaise ?? o.estimatePaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
