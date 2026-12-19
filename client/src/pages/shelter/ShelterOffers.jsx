// Shelter/NGO: review direct offers from donors. Accepting reserves the quantity against the requirement.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, CalendarClock, CalendarPlus, Check, ClipboardCheck, Inbox, KeyRound, MessageSquare, Reply, UserPlus, X, XCircle } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import Pager from '../../components/Pager';
import OfferCard from '../../components/offers/OfferCard';
import OfferTabs from '../../components/offers/OfferTabs';
import ReasonModal from '../../components/offers/ReasonModal';
import OfferMessages from '../../components/offers/OfferMessages';
import { CodeModal, CollectorModal, ConfirmModal, ScheduleModal } from '../../components/offers/HandoverModals';
import { DisputeModal, ReplyModal } from '../../components/offers/TrustModals';
import { Button, Card, EmptyState, Input, Modal, PageSpinner, useToast } from '../../components/ui';
import { offersApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';
import { CATEGORY_LABEL, OFFER_CANCELLABLE_STATUS } from '../../lib/constants';
import useMyShelter from './useMyShelter';
import useDiscoverSettings, { visibilityText } from '../../lib/useDiscoverSettings';

const TABS = [
  { key: 'pending', label: 'New offers', status: 'PENDING' },
  { key: 'accepted', label: 'In progress', status: 'ACCEPTED,PICKUP_SCHEDULED,COLLECTOR_ASSIGNED,COLLECTED,ACTION_REQUIRED' },
  { key: 'done', label: 'Completed', status: 'COMPLETED' },
  { key: 'closed', label: 'Declined / cancelled', status: 'REJECTED,CANCELLED,EXPIRED' },
];

function AcceptModal({ offer, onClose, onDone }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const need = offer.needRequestId || {};
  const left = Math.max(0, (need.quantityNeeded || 0) - (need.fulfilledQty || 0) - (need.reservedQty || 0));
  const submit = async () => {
    setBusy(true);
    try {
      const res = await offersApi.accept(offer._id, note.trim() || undefined);
      toast.success(`Accepted. ${res.reservedQty} reserved against your ${CATEGORY_LABEL[offer.category].toLowerCase()} requirement.`);
      onDone();
      onClose();
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Accept this offer?" footer={<><Button variant="ghost" onClick={onClose}>Back</Button><Button icon={Check} onClick={submit} loading={busy}>Accept</Button></>}>
      <div className="space-y-3 text-sm text-slate-700">
        <p>Accepting reserves up to <strong>{Math.min(offer.quantity, left)}</strong> of the {offer.quantity} offered against your requirement (about {left} not yet received or reserved; items already on the way in bundles are also counted when you accept). The donor then has 3 days to hand them over.</p>
        {!offer.dropOff && <p>You will see the donor's exact pickup address after accepting.</p>}
        <Input label="Note to the donor (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Our volunteer will call before coming" />
      </div>
    </Modal>
  );
}

export default function ShelterOffers() {
  const toast = useToast();
  const { data: shelter, loading: shelterLoading } = useMyShelter();
  const settings = useDiscoverSettings();
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [accepting, setAccepting] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind, offer }
  const status = TABS.find((t) => t.key === tab).status;
  const { data, error, loading, reload } = useAsync(() => offersApi.list({ page, limit: 10, status }), [tab, page]);

  if (shelterLoading && shelter === undefined) return <PageSpinner />;
  if (!shelter) return <Card><EmptyState icon={Inbox} title="Set up your shelter first" action={<Link to="/shelter/profile"><Button>Set up shelter</Button></Link>} /></Card>;

  const items = data?.data || [];
  const actionsFor = (o) => {
    if (o.status === 'PENDING') {
      return (
        <>
          <Button size="sm" variant="outline" icon={X} onClick={() => setRejecting(o)}>Decline</Button>
          <Button size="sm" icon={Check} onClick={() => setAccepting(o)}>Accept</Button>
        </>
      );
    }
    const b = [];
    const open = (kind) => () => setDialog({ kind, offer: o });
    if (o.review && !o.review.reply) b.push(<Button key="reply" size="sm" variant="outline" icon={Reply} onClick={open('reply')}>Reply to review</Button>);
    if (!['PENDING', 'REJECTED'].includes(o.status) && o.dispute?.status !== 'OPEN') b.push(<Button key="dispute" size="sm" variant="ghost" icon={AlertOctagon} onClick={open('dispute')}>Report a problem</Button>);
    if (!['REJECTED', 'CANCELLED', 'EXPIRED'].includes(o.status)) b.push(<Button key="chat" size="sm" variant="ghost" icon={MessageSquare} onClick={open('chat')}>Messages</Button>);
    if (OFFER_CANCELLABLE_STATUS.includes(o.status)) b.push(<Button key="cancel" size="sm" variant="ghost" icon={XCircle} onClick={() => setCancelling(o)}>Cancel</Button>);
    const inWindow = ['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTOR_ASSIGNED'].includes(o.status);
    if (inWindow && !o.extensionUsed) b.push(<Button key="ext" size="sm" variant="ghost" icon={CalendarPlus} onClick={async () => { try { await offersApi.extend(o._id); toast.success('Window extended by 2 days'); reload(); } catch (err) { toast.error(err); } }}>Extend 2 days</Button>);
    if (inWindow) b.push(<Button key="slot" size="sm" variant="outline" icon={CalendarClock} onClick={open('schedule')}>{o.pickupSlot ? 'Change slot' : o.dropOff ? 'Set drop-off time' : 'Schedule pickup'}</Button>);
    if (inWindow && !o.dropOff) b.push(<Button key="col" size="sm" variant={o.status === 'COLLECTOR_ASSIGNED' ? 'outline' : 'primary'} icon={UserPlus} onClick={open('collector')}>{o.collector ? 'Change collector' : 'Assign collector'}</Button>);
    if (o.status === 'COLLECTOR_ASSIGNED' && o.collector?.kind === 'STAFF') b.push(<Button key="code" size="sm" icon={KeyRound} onClick={open('code')}>Enter donor's code</Button>);
    if (o.status === 'COLLECTED' || (o.dropOff && ['ACCEPTED', 'PICKUP_SCHEDULED'].includes(o.status))) b.push(<Button key="conf" size="sm" icon={ClipboardCheck} onClick={open('confirm')}>Confirm received</Button>);
    return b.length ? b : null;
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Donation offers" subtitle="Donors offering items directly against your requirements." />
      {visibilityText(shelter, settings) && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{visibilityText(shelter, settings)}</p>}
      <OfferTabs tabs={TABS} value={tab} onChange={(k) => { setTab(k); setPage(1); }} />
      {error ? (
        <Card><ErrorState error={error} onRetry={reload} /></Card>
      ) : loading && !data ? (
        <PageSpinner />
      ) : items.length === 0 ? (
        <Card><EmptyState icon={Inbox} title="No offers here" message={tab === 'pending' ? 'Turn on “Open for direct offers” on a requirement so donors can offer items.' : undefined} action={tab === 'pending' ? <Link to="/shelter/needs"><Button variant="outline">Go to needs</Button></Link> : undefined} /></Card>
      ) : (
        <>
          <ul className="space-y-3">{items.map((o) => <OfferCard key={o._id} offer={o} viewer="SHELTER" actions={actionsFor(o)} />)}</ul>
          <Pager meta={data?.meta} onPage={setPage} />
        </>
      )}
      {dialog?.kind === 'chat' && <OfferMessages offer={dialog.offer} title={`Messages with ${dialog.offer.donor?.name || 'the donor'}`} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'reply' && <ReplyModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog?.kind === 'dispute' && <DisputeModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog?.kind === 'schedule' && <ScheduleModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog?.kind === 'collector' && <CollectorModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog?.kind === 'code' && <CodeModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog?.kind === 'confirm' && <ConfirmModal offer={dialog.offer} onClose={() => setDialog(null)} onDone={reload} />}
      {accepting && <AcceptModal offer={accepting} onClose={() => setAccepting(null)} onDone={reload} />}
      {rejecting && (
        <ReasonModal
          title="Decline this offer?"
          label="Reason (the donor will see this)"
          confirmLabel="Decline offer"
          presets={['Requirement already covered', 'Condition not suitable', 'Too far for us to collect', 'Quantity too small']}
          onClose={() => setRejecting(null)}
          onSubmit={async (reason) => {
            await offersApi.reject(rejecting._id, reason);
            toast.success('Offer declined');
            reload();
          }}
        />
      )}
      {cancelling && (
        <ReasonModal
          title="Cancel this accepted offer?"
          label="Reason (the donor will see this). The reserved quantity is released."
          confirmLabel="Cancel offer"
          presets={['Requirement already covered', 'We cannot collect in time']}
          onClose={() => setCancelling(null)}
          onSubmit={async (reason) => {
            await offersApi.cancel(cancelling._id, reason);
            toast.success('Offer cancelled');
            reload();
          }}
        />
      )}
    </div>
  );
}
