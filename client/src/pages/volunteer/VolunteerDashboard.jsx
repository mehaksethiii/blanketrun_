// Owner: M4. Availability toggle is live (PATCH /api/users/me/availability).
// Task counts come from the bundles API.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, History, PackageCheck, Power, Truck } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import { Button, Card, StatCard, cn, useToast } from '../../components/ui';
import { bundlesApi } from '../../api/bundles';
import { offersApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';
import { useAuth } from '../../context/AuthContext';
import { usersApi } from '../../api/users';
import SharingControl from '../../components/tracking/SharingControl';
import LiveTrackingPanel from '../../components/tracking/LiveTrackingPanel';
import { useTrackingFeed } from '../../lib/useTracking';
import { stopIfIdle, useLocationSharing } from '../../lib/locationSharing';

export default function VolunteerDashboard() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const available = Boolean(user.isAvailable);
  const counts = useAsync(async () => {
    const [open, mine, done, pickups] = await Promise.all([
      bundlesApi.list({ open: true, limit: 1 }),
      bundlesApi.list({ status: 'ASSIGNED,PICKED_UP', limit: 1 }),
      bundlesApi.list({ status: 'CONFIRMED', limit: 1 }),
      // Direct-offer pickups an NGO assigned to me that still need the donor's code.
      offersApi.list({ status: 'COLLECTOR_ASSIGNED', limit: 1 }),
    ]);
    return { open: open.meta.total, mine: mine.meta.total, done: done.meta.total, pickups: pickups.meta.total };
  }, []);

  const feed = useTrackingFeed();
  const sharing = useLocationSharing();
  // Delivery confirmed or cancelled and nothing else in hand: stop sharing at once.
  useEffect(() => {
    if (feed.loaded && feed.views.length === 0) stopIfIdle();
  }, [feed.loaded, feed.views.length]);

  const toggle = async () => {
    setSaving(true);
    try {
      const updated = await usersApi.setAvailability(!available);
      setUser(updated);
      toast.success(updated.isAvailable ? 'You are available for deliveries' : 'You are now offline');
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={`Hi, ${user.name.replace(/^\[Seed\]\s*/, '')}`} subtitle="Thank you for helping deliver warmth." />
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className={cn('flex h-12 w-12 items-center justify-center rounded-full', available ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400')}>
              <Power className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <p className="font-semibold text-navy-900">{available ? 'Available for deliveries' : 'Offline'}</p>
              <p className="text-sm text-slate-500">
                {available ? 'You can claim open delivery tasks.' : 'Go available to claim delivery tasks.'}
              </p>
            </div>
          </div>
          <Button variant={available ? 'outline' : 'primary'} onClick={toggle} loading={saving} size="lg" aria-pressed={available}>
            {available ? 'Go offline' : 'Go available'}
          </Button>
        </div>
      </Card>
      <Link to="/volunteer/pickups" className="block">
        <Card className={counts.data?.pickups ? 'ring-2 ring-ember-300' : ''}>
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ember-50 text-ember-600"><PackageCheck className="h-6 w-6" aria-hidden /></span>
            <div className="flex-1">
              <p className="font-semibold text-navy-900">
                NGO pickups assigned to you: {counts.loading ? '…' : counts.data?.pickups ?? '-'}
              </p>
              <p className="text-sm text-slate-500">
                {counts.data?.pickups
                  ? 'Open it to see the donor address, then collect the items and enter the code the donor gives you.'
                  : 'When an NGO assigns you to collect a donor\'s items, the pickup appears here.'}
              </p>
            </div>
            <span className="text-sm font-medium text-ember-600">Open</span>
          </div>
        </Card>
      </Link>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Warehouse bundles</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Link to="/volunteer/tasks"><StatCard label="Open tasks" value={counts.data?.open ?? '-'} icon={ClipboardCheck} tone="ember" loading={counts.loading} /></Link>
        <Link to="/volunteer/my-tasks"><StatCard label="My active deliveries" value={counts.data?.mine ?? '-'} icon={Truck} loading={counts.loading} /></Link>
        <Link to="/volunteer/history"><StatCard label="Delivered" value={counts.data?.done ?? '-'} icon={History} tone="ice" loading={counts.loading} /></Link>
      </div>
      <SharingControl activeCount={feed.loaded ? feed.views.length : undefined} />
      <LiveTrackingPanel
        role="VOLUNTEER"
        feed={feed}
        title="My delivery map"
        subtitle="Pickup point, the shelter, and you. Only your own tasks are shown."
        emptyTitle="No delivery in progress"
        emptyMessage="Claim an open task. Its pickup point and shelter will appear here."
        self={sharing.sharing ? sharing.lastFix : null}
      />
    </div>
  );
}
