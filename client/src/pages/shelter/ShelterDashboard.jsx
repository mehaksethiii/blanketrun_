// Owner: M2. Needs, stock and bundles on the way (bundles API).
import { Link } from 'react-router-dom';
import { ClipboardList, Home, ShieldAlert, ShieldCheck, Truck, Users } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import { Badge, Button, Card, EmptyState, PageSpinner, StatCard, Table } from '../../components/ui';
import { needsApi } from '../../api/needs';
import { bundlesApi } from '../../api/bundles';
import useAsync from '../../lib/useAsync';
import { CATEGORIES, CATEGORY_LABEL, fmtDate } from '../../lib/constants';
import useMyShelter from './useMyShelter';
import LiveTrackingPanel from '../../components/tracking/LiveTrackingPanel';
import useDiscoverSettings, { visibilityText } from '../../lib/useDiscoverSettings';

export default function ShelterDashboard() {
  const { data: shelter, loading, error, reload } = useMyShelter();
  const settings = useDiscoverSettings();
  const needs = useAsync(() => (shelter ? needsApi.list({ status: 'ACTIVE', limit: 50 }) : Promise.resolve(null)), [shelter?._id]);
  const incoming = useAsync(() => (shelter ? bundlesApi.list({ status: 'RESERVED,ASSIGNED,PICKED_UP', limit: 50 }) : Promise.resolve(null)), [shelter?._id]);

  if (loading && shelter === undefined) return <PageSpinner label="Loading your shelter" />;
  if (error) return <Card><ErrorState error={error} onRetry={reload} /></Card>;

  if (!shelter) {
    return (
      <Card>
        <EmptyState
          icon={Home}
          title="Set up your shelter first"
          message="Add your location and how many people you serve. Then you can request blankets and warm clothes."
          action={<Link to="/shelter/profile"><Button>Set up shelter</Button></Link>}
        />
      </Card>
    );
  }

  const active = needs.data?.data || [];
  const onTheWay = incoming.data?.data || [];
  const arriving = onTheWay.filter((b) => b.status === 'PICKED_UP').length;
  const outstanding = active.reduce((s, n) => s + Math.max(0, n.quantityNeeded - n.fulfilledQty), 0);
  const columns = [
    { key: 'category', header: 'Item', render: (n) => CATEGORY_LABEL[n.category] },
    { key: 'qty', header: 'Needed', render: (n) => n.quantityNeeded },
    { key: 'got', header: 'Received', render: (n) => n.fulfilledQty },
    { key: 'urgency', header: 'Urgency', render: (n) => <Badge status={n.urgency} /> },
    { key: 'updated', header: 'Updated', render: (n) => fmtDate(n.updatedAt) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={shelter.name} subtitle={shelter.address} action={<Link to="/shelter/needs"><Button icon={ClipboardList}>Update needs</Button></Link>} />
      <div className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm ${shelter.verified ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
        {shelter.verified ? <ShieldCheck className="h-5 w-5" aria-hidden /> : <ShieldAlert className="h-5 w-5" aria-hidden />}
        {shelter.verified ? 'Verified shelter: donors see your badge and your needs are part of allocation.' : visibilityText(shelter, settings) || 'Checking your visibility to donors…'}
      </div>
      {arriving > 0 && (
        <Link to="/shelter/bundles" className="flex items-center gap-3 rounded-lg bg-ember-50 px-4 py-3 text-sm font-medium text-ember-700 hover:bg-ember-100">
          <Truck className="h-5 w-5" aria-hidden /> {arriving} bundle{arriving === 1 ? ' is' : 's are'} on the way. Open it when the volunteer arrives to show the delivery code.
        </Link>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="People served" value={shelter.peopleServed} icon={Users} />
        <Link to="/shelter/bundles"><StatCard label="Items on the way" value={onTheWay.reduce((s, b) => s + b.quantity, 0)} icon={Truck} tone="green" loading={incoming.loading} /></Link>
        <StatCard label="Items still needed" value={outstanding} icon={ClipboardList} tone="ember" loading={needs.loading} />
        <StatCard label="Last delivery" value={shelter.lastDeliveryAt ? fmtDate(shelter.lastDeliveryAt) : 'None yet'} icon={Home} tone="ice" />
      </div>
      <LiveTrackingPanel
        role="SHELTER"
        title="Volunteers coming to you"
        subtitle="Live position of volunteers carrying bundles to your shelter, until you confirm delivery."
        emptyTitle="No volunteer on the way"
        emptyMessage="Once a volunteer claims a bundle for your shelter, you can follow them here."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card title="Open needs" bodyClassName="p-0">
          {needs.error ? <ErrorState error={needs.error} onRetry={needs.reload} /> : (
            <Table columns={columns} rows={active} loading={needs.loading} empty={<EmptyState icon={ClipboardList} title="No open needs" message="Tell us what you need, even as a simple message." action={<Link to="/shelter/needs"><Button size="sm">Post a need</Button></Link>} />} />
          )}
        </Card>
        <Card title="Current stock">
          <ul className="space-y-2 text-sm">
            {CATEGORIES.map((c) => (
              <li key={c} className="flex justify-between"><span className="text-slate-600">{CATEGORY_LABEL[c]}</span><span className="font-medium text-navy-900">{shelter.currentStock?.[c] ?? 0}</span></li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
