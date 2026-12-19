// Volunteer: pickups an NGO assigned to you from a donor's home (direct offers).
import { useState } from 'react';
import { KeyRound, MessageSquare, PackageOpen } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import OfferCard from '../../components/offers/OfferCard';
import OfferTabs from '../../components/offers/OfferTabs';
import OfferMessages from '../../components/offers/OfferMessages';
import { CodeModal } from '../../components/offers/HandoverModals';
import { Button, Card, EmptyState, PageSpinner } from '../../components/ui';
import { offersApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';

const TABS = [
  { key: 'todo', label: 'To collect', status: 'COLLECTOR_ASSIGNED' },
  { key: 'done', label: 'Collected', status: 'COLLECTED,COMPLETED' },
];

export default function OfferPickups() {
  const [tab, setTab] = useState('todo');
  const [dialog, setDialog] = useState(null);
  const status = TABS.find((t) => t.key === tab).status;
  const { data, error, loading, reload } = useAsync(() => offersApi.list({ limit: 50, status }), [tab]);
  const items = data?.data || [];

  const actionsFor = (o) => {
    if (o.status !== 'COLLECTOR_ASSIGNED') return null;
    return (
      <>
        <Button size="sm" variant="ghost" icon={MessageSquare} onClick={() => setDialog({ kind: 'chat', offer: o })}>Messages</Button>
        <Button size="sm" icon={KeyRound} onClick={() => setDialog({ kind: 'code', offer: o })}>Enter donor's code</Button>
      </>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader title="NGO pickups" subtitle="Items an NGO asked you to collect straight from a donor. The donor's address is visible only until you collect." />
      <OfferTabs tabs={TABS} value={tab} onChange={setTab} />
      {error ? <Card><ErrorState error={error} onRetry={reload} /></Card> : loading && !data ? <PageSpinner /> : items.length === 0 ? (
        <Card><EmptyState icon={PackageOpen} title={tab === 'todo' ? 'No pickups assigned to you' : 'Nothing collected yet'} message={tab === 'todo' ? 'When an NGO picks you as the collector for a donor’s offer, it shows up here.' : undefined} /></Card>
      ) : (
        <ul className="space-y-3">{items.map((o) => <OfferCard key={o._id} offer={o} viewer="VOLUNTEER" actions={actionsFor(o)} />)}</ul>
      )}
      {dialog?.kind === 'chat' && <OfferMessages offer={dialog.offer} title="Messages with the donor and NGO" onClose={() => setDialog(null)} />}
      {dialog?.kind === 'code' && <CodeModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
    </div>
  );
}
