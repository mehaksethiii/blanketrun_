// One direct offer, as the donor or the NGO sees it. Actions are passed in by the page.
import { Link } from 'react-router-dom';
import { AlertTriangle, Award, CalendarClock, ChevronDown, Clock, KeyRound, Lock, MapPin, Package, UserCheck } from 'lucide-react';
import { Badge } from '../ui';
import OfferPhotos from './OfferPhotos';
import Stars from './Stars';
import { CATEGORY_LABEL, CONDITION_LABEL, DISPUTE_REASON_LABEL, OFFER_STATUS_LABEL, fmtDate, fmtDateTime } from '../../lib/constants';

export default function OfferCard({ offer, viewer, actions }) {
  const need = offer.needRequestId || {};
  const shelter = offer.shelterId || {};
  const unit = need.unit || 'pieces';
  const reason = offer.status === 'REJECTED' ? offer.decisionReason : offer.status === 'CANCELLED' ? offer.cancelReason : null;
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-navy-900">
            {offer.quantity} {unit} of {CATEGORY_LABEL[offer.category].toLowerCase()} · {CONDITION_LABEL[offer.condition].toLowerCase()}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {viewer === 'SHELTER' ? `From ${offer.donor?.name || 'a donor'}` : `To ${shelter.name || 'NGO'}`} · sent {fmtDate(offer.createdAt)}
          </p>
        </div>
        <Badge status={offer.status}>{OFFER_STATUS_LABEL[offer.status]}</Badge>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {offer.dropOff ? (
          <span className="inline-flex items-center gap-1"><Package className="h-3.5 w-3.5" aria-hidden />Donor will drop off</span>
        ) : (
          <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />Pickup: {offer.pickupArea}{offer.distanceKm != null && ` · ${offer.distanceKm} km from the NGO`}</span>
        )}
        {offer.reservedQty > 0 && viewer !== 'VOLUNTEER' && <span>Reserved against the requirement: <strong>{offer.reservedQty}</strong></span>}
        {offer.windowEndsAt && ['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTOR_ASSIGNED'].includes(offer.status) && (
          <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" aria-hidden />Hand over by {fmtDateTime(offer.windowEndsAt)}{offer.extensionUsed ? ' (extended)' : ''}</span>
        )}
        {offer.pickupSlot && !['COMPLETED', 'CANCELLED', 'EXPIRED'].includes(offer.status) && (
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{offer.dropOff ? 'Drop-off' : 'Pickup'}: {fmtDateTime(offer.pickupSlot.from)} – {fmtDateTime(offer.pickupSlot.to)}</span>
        )}
        {offer.collector && ['COLLECTOR_ASSIGNED', 'COLLECTED'].includes(offer.status) && (
          <span className="inline-flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" aria-hidden />Collector: {offer.collector.name}{offer.collector.kind === 'STAFF' ? ' (NGO staff)' : ' (volunteer)'}{viewer === 'DONOR' && offer.collector.phone ? ` · ${offer.collector.phone}` : ''}</span>
        )}
      </div>

      {offer.handoverCode && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 px-4 py-3">
          <KeyRound className="h-5 w-5 text-emerald-700" aria-hidden />
          <div>
            <p className="text-xs text-emerald-800">Hand-over code. Tell it to the collector only when you give them the items.</p>
            <p className="font-mono text-2xl font-bold tracking-[0.3em] text-emerald-900" aria-label={`Hand-over code ${offer.handoverCode.split('').join(' ')}`}>{offer.handoverCode}</p>
          </div>
        </div>
      )}
      {offer.status === 'COLLECTOR_ASSIGNED' && offer.codeLocked && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">The code was entered wrongly 5 times and is locked. {viewer === 'DONOR' ? 'Get a new code below.' : 'Ask the donor to open the offer and get a new code.'}</p>
      )}
      {offer.status === 'ACTION_REQUIRED' && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          The collection window ended before hand-over. {viewer === 'DONOR' ? `Choose what to do by ${fmtDateTime(offer.decisionDueAt)}; otherwise the offer expires.` : 'The donor decides what happens next. Nothing moves to another NGO automatically.'}
        </p>
      )}
      {offer.status === 'COMPLETED' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <span><strong>{offer.receivedQty}</strong> of {offer.quantity} received by the NGO{offer.receivedNote ? ` · ${offer.receivedNote}` : ''}</span>
          {offer.certificateNo && <Link to={`/certificates/${offer.certificateNo}`} className="inline-flex items-center gap-1 font-medium text-emerald-900 hover:underline"><Award className="h-3.5 w-3.5" aria-hidden />Certificate {offer.certificateNo}</Link>}
        </div>
      )}

      {viewer === 'VOLUNTEER' && (
        <dl className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
          {offer.status === 'COLLECTOR_ASSIGNED' && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">Pick up from (donor)</dt>
              <dd className="mt-0.5 text-navy-900">{offer.pickupAddress || offer.pickupArea || 'Address not shared'}</dd>
            </div>
          )}
          {shelter.address && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">Deliver to (NGO)</dt>
              <dd className="mt-0.5 text-navy-900"><strong>{shelter.name}</strong>, {shelter.address}</dd>
            </div>
          )}
        </dl>
      )}
      {viewer === 'SHELTER' && (offer.flags?.belowMinimum || offer.flags?.outsideRadius) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {offer.flags.belowMinimum && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" aria-hidden />Below your minimum</span>}
          {offer.flags.outsideRadius && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" aria-hidden />Outside your pickup distance</span>}
        </div>
      )}

      {offer.review && (
        <div className="mt-3 rounded-lg bg-amber-50/60 px-3 py-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-2"><Stars value={offer.review.rating} size="h-3.5 w-3.5" />{offer.review.hidden && <span className="text-red-600">Hidden by an admin</span>}</div>
          {offer.review.comment && <p className="mt-1">“{offer.review.comment}”</p>}
          {offer.review.reply && <p className="mt-1 text-slate-600"><strong>NGO reply:</strong> {offer.review.reply}</p>}
        </div>
      )}
      {offer.dispute && (
        <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${offer.dispute.status === 'OPEN' ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-700'}`}>
          <strong>Problem report ({offer.dispute.status.toLowerCase()}):</strong> {DISPUTE_REASON_LABEL[offer.dispute.reason]}, raised by the {offer.dispute.raisedByRole === 'DONOR' ? 'donor' : 'NGO'}.
          {offer.dispute.resolutionNote && ` Admin: ${offer.dispute.resolutionNote}`}
        </p>
      )}
      {reason && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700"><strong>Reason:</strong> {reason}</p>}

      <details className="group mt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-ember-600">
          Details <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3 space-y-3 text-sm">
          {offer.description && <p className="whitespace-pre-line text-slate-700">{offer.description}</p>}
          <OfferPhotos offer={offer} />
          {!offer.dropOff && (
            offer.pickupAddress ? (
              <p className="text-slate-700"><strong>Pickup address:</strong> {offer.pickupAddress}{offer.pickupPoint && <span className="text-xs text-slate-500"> ({offer.pickupPoint.lat}, {offer.pickupPoint.lng})</span>}</p>
            ) : viewer === 'SHELTER' ? (
              <p className="flex items-center gap-1 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" aria-hidden />Exact address is shared after you accept.</p>
            ) : null
          )}
          {offer.preferredSlots?.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-600">Donor's preferred times</p>
              <ul className="mt-1 text-xs text-slate-600">{offer.preferredSlots.map((s) => <li key={s.from}>{fmtDateTime(s.from)} – {fmtDateTime(s.to)}</li>)}</ul>
            </div>
          )}
          {offer.statusHistory?.length > 0 && (
            <ol className="space-y-1 border-l-2 border-slate-100 pl-3 text-xs text-slate-600">
              {offer.statusHistory.map((h, i) => (
                <li key={i}><span className="font-medium text-navy-900">{OFFER_STATUS_LABEL[h.status]}</span> · {fmtDateTime(h.at)}{h.note ? ` · ${h.note}` : ''}</li>
              ))}
            </ol>
          )}
        </div>
      </details>

      {actions && <div className="mt-3 flex flex-wrap justify-end gap-2">{actions}</div>}
    </li>
  );
}
