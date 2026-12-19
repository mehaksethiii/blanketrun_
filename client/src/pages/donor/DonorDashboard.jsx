// Owner: M2. Donor home for the direct-to-NGO flow: every number comes from the
// donor's own offers (GET /api/offers). Older warehouse donations stay under
// "Past donations".
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, HandHeart, Search, Truck } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import { Badge, Button, Card, EmptyState, StatCard, Table } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { offersApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';
import { CATEGORY_LABEL, OFFER_OPEN_STATUS, OFFER_STATUS_LABEL, fmtDate } from '../../lib/constants';
import LiveTrackingPanel from '../../components/tracking/LiveTrackingPanel';

export default function DonorDashboard() {
  const { user } = useAuth();
  // The 100 most recent offers are plenty for a personal dashboard.
  const { data, error, loading, reload } = useAsync(() => offersApi.list({ limit: 100 }), []);
  const rows = data?.data || [];
  const total = data?.meta?.total ?? 0;
  const active = rows.filter((o) => OFFER_OPEN_STATUS.includes(o.status)).length;
  const completed = rows.filter((o) => o.status === 'COMPLETED');
  const received = completed.reduce((s, o) => s + (o.receivedQty || 0), 0);
  const certificates = completed.filter((o) => o.certificateNo).length;

  const columns = [
    { key: 'createdAt', header: 'Sent', render: (o) => fmtDate(o.createdAt) },
    { key: 'ngo', header: 'NGO', render: (o) => <span className="whitespace-normal">{o.shelterId?.name || 'NGO'}</span> },
    { key: 'items', header: 'Items', render: (o) => `${o.quantity} ${CATEGORY_LABEL[o.category]?.toLowerCase() || o.category}` },
    { key: 'status', header: 'Status', render: (o) => <Badge status={o.status}>{OFFER_STATUS_LABEL[o.status]}</Badge> },
    {
      key: 'go',
      header: '',
      render: (o) =>
        o.certificateNo ? (
          <Link to={`/certificates/${o.certificateNo}`} className="text-sm font-medium text-ember-600 hover:text-ember-700">Certificate</Link>
        ) : (
          <Link to="/donor/offers" className="text-sm font-medium text-ember-600 hover:text-ember-700">Open</Link>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user.name.replace(/^\[Seed\]\s*/, '')}`}
        subtitle="Find an NGO near you, offer what it needs, and get a certificate once it confirms what arrived."
        action={<Link to="/donor/ngos"><Button icon={Search}>Donate now</Button></Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Offers sent" value={total} icon={HandHeart} loading={loading} />
        <StatCard label="In progress" value={active} icon={Truck} tone="ember" loading={loading} hint="Waiting for the NGO, pickup or confirmation" />
        <StatCard label="Items received by NGOs" value={received} icon={CheckCircle2} tone="green" loading={loading} hint="Quantities the NGOs confirmed" />
        <StatCard label="Certificates" value={certificates} icon={Award} tone="ice" loading={loading} />
      </div>
      <Card title="Recent offers" bodyClassName="p-0" action={<Link to="/donor/offers" className="text-sm font-medium text-ember-600">View all</Link>}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <Table
            columns={columns}
            rows={rows.slice(0, 5)}
            loading={loading}
            empty={<EmptyState icon={HandHeart} title="No offers yet" message="Find an NGO near you and offer what it actually needs." action={<Link to="/donor/ngos"><Button size="sm">Find NGOs</Button></Link>} />}
          />
        )}
      </Card>
      <LiveTrackingPanel
        role="DONOR"
        title="Past donations on the way"
        subtitle="Items from an earlier warehouse donation that a volunteer is carrying right now."
        emptyTitle="Nothing on the road right now"
        emptyMessage="When a volunteer is carrying a bundle that includes your items, you can follow it here live."
      />
    </div>
  );
}
