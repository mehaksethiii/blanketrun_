'use strict';
/**
 * Direct donations (GiveLoop flow): donor -> one shelter/NGO requirement.
 * Phase G1: create (with photos), list/view with privacy rules, NGO accept
 * (reserves requirement quantity) or reject with a reason, cancel by either side.
 * Hand-over after acceptance (G2) lives in fulfilment.service.js.
 */
const mongoose = require('mongoose');
const Offer = require('./offer.model');
const OfferPhoto = require('./offerPhoto.model');
const Review = require('./review.model');
const Dispute = require('./dispute.model');
const shelters = require('../shelters');
const needs = require('../needs');
const bundles = require('../bundles');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');
const { NEED_ACTIVE_STATUS, OFFER_OPEN_STATUS, OFFER_CANCELLABLE_STATUS } = require('../../shared/utils/constants');
const { paginate } = require('../../shared/utils/response');
const { withTransaction } = require('../../shared/utils/transaction');
const { latLng, distanceKm } = require('../../shared/utils/geo');
const eventBus = require('../../shared/events/eventBus');
const { deriveCode } = require('./handover');
const s3 = require('../../lib/s3');
const env = require('../../config/env');

const { EVENTS } = eventBus;
const WINDOW_DAYS = 3;
const DAY = 24 * 60 * 60 * 1000;
const MAX_PHOTO_BYTES = 800 * 1024;
const MAX_CODE_ATTEMPTS = 5;
const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
};

const same = (a, b) => a != null && b != null && String(a._id || a) === String(b._id || b);
const firstName = (name = '') => {
  const [, label = '', rest = name] = /^(\[Seed\]\s*)?(.*)$/.exec(name);
  return `${label}${rest.split(/\s+/)[0] || 'Donor'}`;
};

function decodePhotos(photos = []) {
  return photos.map((url, i) => {
    const [, mime, b64] = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(url) || [];
    const data = mime ? Buffer.from(b64, 'base64') : null;
    if (!data || !data.length || data.length > MAX_PHOTO_BYTES || !MAGIC[mime](data)) {
      throw new ApiError(400, codes.PHOTO_INVALID, `Photo ${i + 1} is not a valid image under 800 KB`);
    }
    return { mime, data, bytes: data.length };
  });
}

function emitNeedChanged(need) {
  eventBus.emit(EVENTS.NEED_UPDATED, {
    needId: String(need._id),
    shelterId: String(need.shelterId),
    category: need.category,
    oldQty: need.quantityNeeded,
    newQty: need.quantityNeeded,
    urgency: need.urgency,
    status: need.status,
    actorId: null,
  });
}

/** Who may see an offer, and which parts. */
function roleOf(offer, user) {
  if (user.role === 'ADMIN') return 'ADMIN';
  if (user.role === 'DONOR' && same(offer.donorId, user.id)) return 'DONOR';
  if (user.role === 'SHELTER' && same(offer.shelterId, user.shelterId)) return 'SHELTER';
  // The volunteer an NGO picked as collector, while the hand-over is theirs to do.
  if (user.role === 'VOLUNTEER' && offer.collector?.kind === 'VOLUNTEER' && same(offer.collector.userId, user.id) && ['COLLECTOR_ASSIGNED', 'COLLECTED', 'COMPLETED'].includes(offer.status)) return 'VOLUNTEER';
  return null;
}

function toView(offer, viewer) {
  const o = { ...offer };
  const donor = o.donorId && o.donorId._id ? o.donorId : null;
  // NGOs and collectors see a first name only, never the donor's phone or email.
  const partial = viewer === 'SHELTER' || viewer === 'VOLUNTEER';
  o.donor = donor ? { id: String(donor._id), name: partial ? firstName(donor.name) : donor.name } : { id: String(o.donorId) };
  delete o.donorId;
  let exactShared = true;
  if (viewer === 'SHELTER') exactShared = o.status !== 'PENDING' && o.shareAddressConsent && !['REJECTED', 'EXPIRED'].includes(o.status);
  if (viewer === 'VOLUNTEER') exactShared = o.status === 'COLLECTOR_ASSIGNED' && o.shareAddressConsent;
  if (!exactShared) {
    delete o.pickupAddress;
    delete o.pickupLocation;
  }
  o.pickupPoint = o.pickupLocation ? latLng(o.pickupLocation) : null;
  delete o.pickupLocation;
  o.photoCount = (o.photos || []).length;
  // Hand-over code: only the donor sees it, only while a collector is on the way.
  if (viewer === 'DONOR' && o.status === 'COLLECTOR_ASSIGNED' && o.codeIssuedAt && !o.codeLocked) o.handoverCode = deriveCode(o._id, o.codeIssuedAt);
  o.codeAttemptsLeft = o.codeIssuedAt ? Math.max(0, MAX_CODE_ATTEMPTS - (o.codeAttempts || 0)) : null;
  delete o.codeIssuedAt;
  delete o.codeAttempts;
  if (viewer === 'VOLUNTEER') {
    delete o.statusHistory;
    delete o.flags;
  }
  return o;
}

const POPULATE = [
  { path: 'shelterId', select: 'name city address location donationAvailability' },
  { path: 'needRequestId', select: 'category quantityNeeded fulfilledQty reservedQty unit urgency deadline status' },
  { path: 'donorId', select: 'name' },
];

async function loadFor(id, user, { lean = true } = {}) {
  const offer = await Offer.findById(id).populate(POPULATE).lean(lean);
  const viewer = offer && roleOf(offer, user);
  if (!viewer) throw new ApiError(404, codes.NOT_FOUND, 'Offer not found');
  return { offer, viewer };
}

// ---------------------------------------------------------------- create
/** True if donors may send this shelter an offer (same rule as discovery). */
function canReceiveOffers(shelter) {
  if (!shelter) return false;
  if (shelter.verified) return true;
  return !env.NGO_VERIFICATION_REQUIRED && !shelter.verificationRejectedReason;
}

async function create(body, user) {
  const shelter = await shelters.getShelterById(body.shelterId).catch(() => null);
  if (!canReceiveOffers(shelter)) throw new ApiError(404, codes.NOT_FOUND, 'This NGO is not available');
  if (shelter.donationAvailability !== 'ACCEPTING') {
    throw new ApiError(409, codes.NGO_NOT_ACCEPTING, shelter.availabilityNote || 'This NGO is not accepting new donations right now');
  }
  const need = await needs.getNeedById(body.needRequestId);
  if (!need || !same(need.shelterId, shelter._id)) throw new ApiError(404, codes.NOT_FOUND, 'Requirement not found');
  if (!NEED_ACTIVE_STATUS.includes(need.status) || !need.acceptingOffers) throw new ApiError(409, codes.REQUIREMENT_CLOSED, 'This requirement is not open for offers');
  if (need.deadline && new Date(need.deadline) < new Date()) throw new ApiError(409, codes.REQUIREMENT_CLOSED, 'The deadline for this requirement has passed');
  if (!need.acceptedConditions.includes(body.condition)) {
    throw new ApiError(400, codes.CONDITION_NOT_ACCEPTED, `This NGO accepts only: ${need.acceptedConditions.join(', ').toLowerCase()}`);
  }
  if (body.dropOff && !need.dropOffAllowed) throw new ApiError(400, codes.VALIDATION_ERROR, 'This NGO does not accept drop-off for this requirement');
  if (await Offer.exists({ donorId: user.id, needRequestId: need._id, status: { $in: [...OFFER_OPEN_STATUS] } })) {
    throw new ApiError(409, codes.OFFER_EXISTS, 'You already have an open offer for this requirement');
  }

  const photos = decodePhotos(body.photos);
  const pickup = body.pickupLocation || null;
  const dist = pickup ? distanceKm(pickup, latLng(shelter.location)) : null;
  const doc = {
    donorId: user.id,
    shelterId: shelter._id,
    needRequestId: need._id,
    category: need.category,
    quantity: body.quantity,
    condition: body.condition,
    description: body.description,
    dropOff: Boolean(body.dropOff),
    pickupArea: body.pickupArea,
    pickupAddress: body.pickupAddress,
    pickupLocation: pickup ? { type: 'Point', coordinates: [pickup.lng, pickup.lat] } : undefined,
    shareAddressConsent: Boolean(body.shareAddressConsent),
    preferredSlots: body.preferredSlots || [],
    distanceKm: dist,
    flags: {
      belowMinimum: body.quantity < (need.minOfferQty || 1),
      outsideRadius: need.maxPickupKm != null && dist != null && !body.dropOff && dist > need.maxPickupKm,
    },
    status: 'PENDING',
    statusHistory: [{ status: 'PENDING', by: user.id, role: 'DONOR', note: 'Offer submitted' }],
  };

  const offer = await withTransaction(async (session) => {
    const [created] = await Offer.create([doc], { session }).catch((err) => {
      if (err.code === 11000) throw new ApiError(409, codes.OFFER_EXISTS, 'You already have an open offer for this requirement');
      throw err;
    });

    if (photos.length) {
      // Build photo documents. For S3-enabled environments we upload the bytes
      // to S3 first, store only the key in MongoDB, and discard the Buffer from
      // the document so MongoDB stays lean. For MongoDB-only environments (local
      // dev without S3_BUCKET set) the Buffer is stored as before.
      const photoRecords = photos.map((p) => ({
        offerId: created._id,
        mime: p.mime,
        bytes: p.bytes,
        // Buffer stays in memory for now; replaced by s3Key if upload succeeds.
        data: p.data,
        s3Key: null,
      }));

      if (s3.enabled()) {
        // Upload all photos in parallel. A failed upload falls back to MongoDB
        // buffer for that photo — partial S3 coverage is fine.
        await Promise.all(
          photoRecords.map(async (rec, i) => {
            // We need a stable key before the MongoDB document exists; use a
            // deterministic path: offerId + position index.
            const tmpKey = s3.offerPhotoKey(String(created._id), `${i}`, rec.mime);
            const uploadedKey = await s3.upload(tmpKey, photos[i].data, rec.mime);
            if (uploadedKey) {
              rec.s3Key = uploadedKey;
              rec.data = null; // discard buffer; Mongo stores only the key
            }
          }),
        );
      }

      const saved = await OfferPhoto.insertMany(photoRecords, { session });

      // If we used an index-based tmp key, rename to the real photoId-based key.
      // This is a background best-effort rename (copy + delete) so we never hold
      // the transaction open for a network round-trip. Any rename failure leaves
      // the tmp key accessible under the same pre-signed logic.
      if (s3.enabled()) {
        const renames = saved
          .map((p, i) => ({ saved: p, tmpKey: photoRecords[i].s3Key }))
          .filter(({ saved: p, tmpKey }) => tmpKey && !tmpKey.includes(String(p._id)));
        for (const { saved: p, tmpKey } of renames) {
          const finalKey = s3.offerPhotoKey(String(created._id), String(p._id), p.mime);
          // Best-effort: upload the same bytes under the final key then delete tmp.
          s3.upload(finalKey, photos[saved.indexOf(p)].data, p.mime)
            .then((k) => {
              if (k) {
                OfferPhoto.updateOne({ _id: p._id }, { s3Key: finalKey }).catch(() => {});
                s3.remove(tmpKey);
              }
            })
            .catch(() => {});
        }
      }

      created.photos = saved.map((p) => p._id);
      await created.save({ session });
    }
    return created;
  });

  eventBus.emit(EVENTS.OFFER_CREATED, {
    offerId: String(offer._id),
    donorId: String(user.id),
    shelterId: String(shelter._id),
    ngoUserId: String(shelter.adminUserId),
    category: need.category,
    quantity: offer.quantity,
  });
  return getById(offer._id, user);
}

// ---------------------------------------------------------------- read
async function list({ status, page, limit }, user) {
  const filter = {};
  if (user.role === 'DONOR') filter.donorId = user.id;
  else if (user.role === 'SHELTER') {
    if (!user.shelterId) return { items: [], meta: paginate({ page, limit }).meta(0) };
    filter.shelterId = user.shelterId;
  } else if (user.role === 'VOLUNTEER') {
    filter['collector.userId'] = user.id;
    filter.status = { $in: ['COLLECTOR_ASSIGNED', 'COLLECTED', 'COMPLETED'] };
  }
  if (status?.length) filter.status = filter.status ? { $in: status.filter((x) => filter.status.$in.includes(x)) } : { $in: status };
  const p = paginate({ page, limit });
  const [items, total] = await Promise.all([
    Offer.find(filter).sort({ createdAt: -1, _id: -1 }).skip(p.skip).limit(p.limit).populate(POPULATE).lean(),
    Offer.countDocuments(filter),
  ]);
  const viewer = user.role === 'ADMIN' ? 'ADMIN' : user.role;
  return { items: await decorate(items.map((o) => toView(o, viewer)), viewer), meta: p.meta(total) };
}

/** Adds the donor's review and the latest problem report (G3) to offer views. */
async function decorate(views, viewer) {
  if (!views.length || viewer === 'VOLUNTEER') return views;
  const ids = views.map((v) => v._id);
  const [reviews, disputes] = await Promise.all([
    Review.find({ offerId: { $in: ids } }).lean(),
    Dispute.find({ offerId: { $in: ids } }).sort({ createdAt: -1 }).lean(),
  ]);
  const rev = new Map(reviews.map((r) => [String(r.offerId), r]));
  const dis = new Map();
  for (const d of disputes) if (!dis.has(String(d.offerId))) dis.set(String(d.offerId), d);
  for (const v of views) {
    const r = rev.get(String(v._id));
    v.review = r ? { rating: r.rating, comment: r.comment || null, reply: r.reply || null, hidden: r.hidden, createdAt: r.createdAt } : null;
    const d = dis.get(String(v._id));
    v.dispute = d ? { id: String(d._id), status: d.status, reason: d.reason, raisedByRole: d.raisedByRole, resolutionNote: d.resolutionNote || null, createdAt: d.createdAt } : null;
  }
  return views;
}

async function getById(id, user) {
  const { offer, viewer } = await loadFor(id, user);
  const [view] = await decorate([toView(offer, viewer)], viewer);
  return view;
}

async function getPhoto(id, photoId, user) {
  const { offer } = await loadFor(id, user);
  if (!offer.photos.some((p) => same(p, photoId))) throw new ApiError(404, codes.NOT_FOUND, 'Photo not found');
  const photo = await OfferPhoto.findById(photoId).select('+data +s3Key +mime').lean();
  if (!photo) throw new ApiError(404, codes.NOT_FOUND, 'Photo not found');

  // S3 path: generate a pre-signed URL and redirect the browser to it.
  // This keeps the Express process out of the data path for large files.
  if (photo.s3Key) {
    const url = await s3.presign(photo.s3Key);
    if (url) return { redirect: url };
    // S3 presign failed (misconfigured, key missing) → fall through to MongoDB.
  }

  // MongoDB fallback for legacy records and when S3 is disabled.
  if (!photo.data) throw new ApiError(404, codes.NOT_FOUND, 'Photo data not available');
  return { mime: photo.mime, data: photo.data.buffer ? Buffer.from(photo.data.buffer) : photo.data };
}

// ---------------------------------------------------------------- NGO decision
function ownShelterId(user) {
  if (!user.shelterId) throw new ApiError(404, codes.NOT_FOUND, 'Offer not found');
  return user.shelterId;
}

async function stateError(id, expected) {
  const o = await Offer.findById(id).lean();
  if (!o) return new ApiError(404, codes.NOT_FOUND, 'Offer not found');
  return new ApiError(409, codes.INVALID_OFFER_STATE, `This offer is ${o.status.toLowerCase().replace(/_/g, ' ')}${expected ? `, not ${expected}` : ''}`, { status: o.status });
}

/** PENDING -> ACCEPTED. Reserves what the requirement can still take; starts the 3-day collection window. */
async function accept(id, body, user, now = new Date()) {
  const shelterId = ownShelterId(user);
  const result = await withTransaction(async (session) => {
    const offer = await Offer.findOne({ _id: id, shelterId }).session(session).lean();
    if (!offer) throw new ApiError(404, codes.NOT_FOUND, 'Offer not found');
    if (offer.status !== 'PENDING') throw await stateError(id, 'pending');
    const need = await needs.getNeedById(offer.needRequestId, { session });
    if (!need || !NEED_ACTIVE_STATUS.includes(need.status)) throw new ApiError(409, codes.REQUIREMENT_CLOSED, 'The requirement for this offer is closed. Reject the offer instead.');
    const pendingBundles = (await bundles.getPendingQtyByShelter(need.category, { session }))[String(shelterId)] || 0;
    const remaining = need.quantityNeeded - need.fulfilledQty - (need.reservedQty || 0) - pendingBundles;
    const reserve = Math.max(0, Math.min(offer.quantity, remaining));
    if (reserve > 0) await needs.adjustReserved(need._id, reserve, { session, expect: need });
    const updated = await Offer.findOneAndUpdate(
      { _id: id, status: 'PENDING' },
      {
        $set: { status: 'ACCEPTED', reservedQty: reserve, acceptedAt: now, windowEndsAt: new Date(now.getTime() + WINDOW_DAYS * DAY), decisionReason: body.note },
        $push: { statusHistory: { status: 'ACCEPTED', by: user.id, role: 'SHELTER', note: body.note || `Accepted. ${reserve} reserved against the requirement.` } },
      },
      { session, returnDocument: 'after' },
    );
    if (!updated) throw await stateError(id, 'pending');
    return { offer: updated, need, reserve };
  });
  const shelter = await shelters.getShelterById(shelterId);
  eventBus.emit(EVENTS.OFFER_ACCEPTED, {
    offerId: String(id),
    donorId: String(result.offer.donorId),
    shelterId: String(shelterId),
    shelterName: shelter.name,
    category: result.offer.category,
    quantity: result.offer.quantity,
    reservedQty: result.reserve,
  });
  if (result.reserve > 0) emitNeedChanged(result.need);
  return getById(id, user);
}

async function reject(id, { reason }, user) {
  const shelterId = ownShelterId(user);
  const offer = await Offer.findOneAndUpdate(
    { _id: id, shelterId, status: 'PENDING' },
    { $set: { status: 'REJECTED', decisionReason: reason }, $push: { statusHistory: { status: 'REJECTED', by: user.id, role: 'SHELTER', note: reason } } },
    { returnDocument: 'after' },
  );
  if (!offer) {
    if (!(await Offer.exists({ _id: id, shelterId }))) throw new ApiError(404, codes.NOT_FOUND, 'Offer not found');
    throw await stateError(id, 'pending');
  }
  const shelter = await shelters.getShelterById(shelterId);
  eventBus.emit(EVENTS.OFFER_REJECTED, { offerId: String(id), donorId: String(offer.donorId), shelterName: shelter.name, category: offer.category, reason });
  return getById(id, user);
}

/** Donor (own offer), NGO (own, after it was accepted; use reject before) or admin. Releases any reservation. */
async function cancel(id, { reason }, user) {
  const existing = await Offer.findById(id).lean();
  const viewer = existing && roleOf(existing, user);
  if (!viewer) throw new ApiError(404, codes.NOT_FOUND, 'Offer not found');
  if (viewer === 'SHELTER' && existing.status === 'PENDING') {
    throw new ApiError(409, codes.INVALID_OFFER_STATE, 'Reject a pending offer instead of cancelling it');
  }
  if (!OFFER_CANCELLABLE_STATUS.includes(existing.status)) {
    const after = ['COLLECTED', 'COMPLETED'].includes(existing.status);
    throw new ApiError(409, codes.INVALID_OFFER_STATE, after ? 'Items were already handed over. This needs a correction by an admin, not a cancellation.' : `This offer is already ${existing.status.toLowerCase()}`, { status: existing.status });
  }
  const result = await withTransaction(async (session) => {
    const offer = await Offer.findOneAndUpdate(
      { _id: id, status: { $in: [...OFFER_CANCELLABLE_STATUS] } },
      {
        $set: { status: 'CANCELLED', cancelReason: reason, cancelledBy: viewer, reservedQty: 0 },
        $push: { statusHistory: { status: 'CANCELLED', by: user.id, role: viewer, note: reason } },
      },
      { session, returnDocument: 'before' },
    );
    if (!offer) throw await stateError(id);
    let need = null;
    if (offer.reservedQty > 0) {
      await needs.adjustReserved(offer.needRequestId, -offer.reservedQty, { session });
      need = await needs.getNeedById(offer.needRequestId, { session });
    }
    return { offer, need };
  });
  const shelter = await shelters.getShelterById(existing.shelterId);
  eventBus.emit(EVENTS.OFFER_CANCELLED, {
    offerId: String(id),
    donorId: String(existing.donorId),
    ngoUserId: String(shelter.adminUserId),
    shelterName: shelter.name,
    category: existing.category,
    by: viewer,
    reason,
  });
  if (result.need) emitNeedChanged(result.need);
  return getById(id, user);
}

/** Completed direct donations for an NGO profile: { donations, items }. */
async function completedTotals(shelterId) {
  const [row] = await Offer.aggregate([
    { $match: { shelterId: new mongoose.Types.ObjectId(String(shelterId)), status: 'COMPLETED' } },
    // What the NGO confirmed it received, not what was offered.
    { $group: { _id: null, donations: { $sum: 1 }, items: { $sum: { $ifNull: ['$receivedQty', '$quantity'] } } } },
  ]);
  return { donations: row?.donations || 0, items: row?.items || 0 };
}

module.exports = {
  create, list, getById, getPhoto, accept, reject, cancel, completedTotals, WINDOW_DAYS,
  // shared with fulfilment.service.js
  internals: { roleOf, loadFor, stateError, emitNeedChanged, firstName, same, ownShelterId, MAX_CODE_ATTEMPTS, DAY },
};
