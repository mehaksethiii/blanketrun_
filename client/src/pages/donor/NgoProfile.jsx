// Donor: public profile of one NGO/shelter with its requirements.
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, ClipboardList, HandHeart, Info, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { PageHeader } from '../../components/PlannedPage';
import ErrorState from '../../components/ErrorState';
import { Badge, Button, Card, EmptyState, PageSpinner } from '../../components/ui';
import { discoverApi } from '../../api/offers';
import useAsync from '../../lib/useAsync';
import Stars from '../../components/offers/Stars';
import { AVAILABILITY_LABEL, CATEGORY_LABEL, CONDITION_LABEL, fmtDate } from '../../lib/constants';

function originFrom(params) {
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  return params.get('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function Requirement({ r, ngo, query }) {
  const why = !r.openForOffers
    ? r.remaining <= 0 ? 'Fully covered by deliveries on the way' : r.deadline && new Date(r.deadline) < new Date() ? 'Deadline passed' : 'Not open for direct offers'
    : null;
  const canOffer = r.openForOffers && ngo.donationAvailability === 'ACCEPTING';
  const pct = Math.min(100, Math.round(((r.received + r.onTheWay) / r.quantityNeeded) * 100));
  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-navy-900">{CATEGORY_LABEL[r.category]}</p>
          {r.description && <p className="mt-0.5 text-sm text-slate-600">{r.description}</p>}
        </div>
        <Badge status={r.urgency}>{r.urgency.toLowerCase()} urgency</Badge>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Covered so far">
        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-4">
        <div><dt className="inline">Needed: </dt><dd className="inline font-medium text-navy-900">{r.quantityNeeded} {r.unit}</dd></div>
        <div><dt className="inline">Received: </dt><dd className="inline font-medium text-navy-900">{r.received}</dd></div>
        <div><dt className="inline">On the way: </dt><dd className="inline font-medium text-navy-900">{r.onTheWay}</dd></div>
        <div><dt className="inline">Still needed: </dt><dd className="inline font-medium text-navy-900">{r.remaining}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span>Accepts: {r.acceptedConditions.map((c) => CONDITION_LABEL[c]).join(', ')}</span>
        {r.minOfferQty > 1 && <span>Minimum {r.minOfferQty} per offer</span>}
        {r.maxPickupKm && <span>Pickup within {r.maxPickupKm} km</span>}
        {r.dropOffAllowed && <span>Drop-off accepted</span>}
        {r.deadline && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" aria-hidden />Needed by {fmtDate(r.deadline)}</span>}
      </div>
      <div className="mt-3 flex items-center justify-end gap-3">
        {why && <span className="text-xs text-slate-500">{why}</span>}
        {canOffer && <Link to={`/donor/ngos/${ngo.id}/offer/${r.id}${query}`}><Button size="sm" icon={HandHeart}>Offer items</Button></Link>}
      </div>
    </li>
  );
}

export default function NgoProfile() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const origin = originFrom(params);
  const query = origin ? `?lat=${origin.lat}&lng=${origin.lng}` : '';
  const { data: ngo, error, loading, reload } = useAsync(() => discoverApi.ngo(id, origin), [id, params.toString()]);

  if (loading && !ngo) return <PageSpinner label="Loading NGO" />;
  if (error) return <Card><ErrorState error={error} onRetry={reload} /></Card>;

  return (
    <div className="max-w-4xl space-y-6">
      <Link to="/donor/ngos" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900"><ArrowLeft className="h-4 w-4" aria-hidden />Back to search</Link>
      <PageHeader
        title={ngo.name}
        subtitle={<span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{ngo.address}{ngo.city ? `, ${ngo.city}` : ''}{ngo.distanceKm != null ? ` · ${ngo.distanceKm} km away (straight line)` : ''}</span>}
        action={<Badge status={ngo.donationAvailability}>{AVAILABILITY_LABEL[ngo.donationAvailability]}</Badge>}
      />
      {ngo.donationAvailability !== 'ACCEPTING' && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {ngo.availabilityNote || 'This NGO is not taking new offers right now. You can still see what it needs.'}
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-3">
        <Card title="About" className="md:col-span-2">
          <p className="whitespace-pre-line text-sm text-slate-700">{ngo.description || 'This NGO has not added a description yet.'}</p>
          <p className="mt-3 text-sm text-slate-600">Serves about <strong>{ngo.peopleServed}</strong> people.</p>
        </Card>
        <Card title="Verification">
          {ngo.verified ? (
            <>
              <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700"><ShieldCheck className="h-4 w-4" aria-hidden />Verified{ngo.verifiedAt ? ` on ${fmtDate(ngo.verifiedAt)}` : ''}</p>
              {ngo.verificationScope && <p className="mt-2 text-xs text-slate-500">{ngo.verificationScope}</p>}
            </>
          ) : (
            <p className="text-sm text-slate-600">Not verified yet. A BlanketRun admin has not reviewed this organisation's documents. Check its record and reviews before you give.</p>
          )}
        </Card>
      </div>
      <Card title="Record on BlanketRun" subtitle="Counted by the platform from completed handovers, not reported by the NGO.">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div><dt className="text-xs text-slate-500">Direct donations completed</dt><dd className="text-2xl font-semibold text-navy-900">{ngo.record.directDonationsCompleted}</dd></div>
          <div><dt className="text-xs text-slate-500">Items received directly</dt><dd className="text-2xl font-semibold text-navy-900">{ngo.record.itemsReceivedDirect}</dd></div>
          <div><dt className="text-xs text-slate-500">Last delivery through BlanketRun</dt><dd className="flex items-center gap-1.5 text-sm font-medium text-navy-900"><Truck className="h-4 w-4 text-slate-400" aria-hidden />{ngo.record.lastDeliveryAt ? fmtDate(ngo.record.lastDeliveryAt) : 'None yet'}</dd></div>
        </dl>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Donor reviews" subtitle="From donors whose direct donations this NGO confirmed." action={<Stars value={ngo.reviews?.average} count={ngo.reviews?.count} />}>
          {!ngo.reviews?.latest?.length ? (
            <p className="text-sm text-slate-500">No reviews yet.</p>
          ) : (
            <ul className="space-y-3">
              {ngo.reviews.latest.map((r, i) => (
                <li key={i} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2"><Stars value={r.rating} size="h-3.5 w-3.5" /><span className="text-xs text-slate-500">{r.donor} · {fmtDate(r.at)}</span></div>
                  {r.comment && <p className="mt-1 text-sm text-slate-700">{r.comment}</p>}
                  {r.reply && <p className="mt-1 text-xs text-slate-600"><strong>NGO reply:</strong> {r.reply}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Distributions" subtitle="Reported by the NGO itself. BlanketRun did not witness these.">
          {!ngo.distributions?.byCategory?.length ? (
            <p className="text-sm text-slate-500">The NGO has not reported any distributions yet.</p>
          ) : (
            <div className="space-y-3">
              <ul className="flex flex-wrap gap-2">
                {ngo.distributions.byCategory.map((d) => (
                  <li key={d.category} className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700"><strong>{d.quantity}</strong> {CATEGORY_LABEL[d.category].toLowerCase()} in {d.records} report{d.records === 1 ? '' : 's'}{d.beneficiaries ? ` · ${d.beneficiaries} people` : ''}</li>
                ))}
              </ul>
              <ul className="space-y-1 text-xs text-slate-600">
                {ngo.distributions.latest.map((d) => (
                  <li key={d._id}>{fmtDate(d.distributedOn)}: {d.quantity} {CATEGORY_LABEL[d.category].toLowerCase()}{d.area ? ` at ${d.area}` : ''}{d.beneficiaries ? ` to ${d.beneficiaries} people` : ''}</li>
                ))}
              </ul>
              <p className="inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">NGO-reported</p>
            </div>
          )}
        </Card>
      </div>
      <Card title="Current requirements">
        {ngo.requirements.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No active requirements" />
        ) : (
          <ul className="space-y-3">{ngo.requirements.map((r) => <Requirement key={r.id} r={r} ngo={ngo} query={query} />)}</ul>
        )}
      </Card>
    </div>
  );
}
