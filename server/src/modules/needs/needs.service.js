'use strict';
const NeedRequest = require('./needRequest.model');
const shelters = require('../shelters');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');
const { NEED_ACTIVE_STATUS, CONDITIONS } = require('../../shared/utils/constants');
const { paginate } = require('../../shared/utils/response');
const eventBus = require('../../shared/events/eventBus');
const { parseNeedMessage: ruleBasedParse } = require('./parser');
const bedrock = require('../../lib/bedrock');

/**
 * parseNeedMessage — Bedrock Nova first, rule-based fallback.
 * The shelter always reviews the draft before saving, so AI errors are safe.
 */
async function parseNeedMessage(text) {
  if (bedrock.enabled()) {
    const aiResult = await bedrock.parseWithBedrock(text);
    // Use AI result only when confidence is acceptable and items were found.
    if (aiResult && aiResult.items.length > 0 && aiResult.confidence >= 0.6) {
      return aiResult;
    }
  }
  // Rule-based fallback (synchronous, deterministic).
  return { ...ruleBasedParse(text), source: 'rules' };
}

const OFFER_SETTING_KEYS = ['acceptingOffers', 'acceptedConditions', 'deadline', 'unit', 'minOfferQty', 'maxPickupKm', 'dropOffAllowed'];

function requireShelter(user) {
  if (!user.shelterId) throw new ApiError(404, codes.NOT_FOUND, 'Create your shelter profile first');
  return user.shelterId;
}

function emitUpdated(need, oldQty, actorId) {
  eventBus.emit(eventBus.EVENTS.NEED_UPDATED, {
    needId: String(need._id),
    shelterId: String(need.shelterId),
    category: need.category,
    oldQty,
    newQty: need.quantityNeeded,
    urgency: need.urgency,
    status: need.status,
    actorId: String(actorId),
  });
}

async function create(body, user) {
  const shelterId = requireShelter(user);
  const existing = await NeedRequest.findOne({ shelterId, category: body.category, status: { $in: NEED_ACTIVE_STATUS } }).lean();
  if (existing) {
    throw new ApiError(409, codes.NEED_EXISTS, `You already have an open ${body.category} need. Update it instead.`, { needId: existing._id });
  }
  let need;
  try {
    need = await NeedRequest.create({
      ...body,
      shelterId,
      source: body.source || 'FORM',
      status: 'OPEN',
      statusHistory: [{ status: 'OPEN', by: user.id, newQty: body.quantityNeeded, urgency: body.urgency, note: 'Need posted' }],
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, codes.NEED_EXISTS, `You already have an open ${body.category} need. Update it instead.`);
    throw err;
  }
  emitUpdated(need, 0, user.id);
  return need;
}

async function update(id, body, user) {
  const shelterId = requireShelter(user);
  const need = await NeedRequest.findOne({ _id: id, shelterId });
  if (!need) throw new ApiError(404, codes.NOT_FOUND, 'Need not found');
  if (!NEED_ACTIVE_STATUS.includes(need.status)) throw new ApiError(409, codes.NEED_CLOSED, `This need is already ${need.status}`);

  const oldQty = need.quantityNeeded;
  const set = {};
  for (const k of ['quantityNeeded', 'urgency', 'note', 'source', 'rawMessage', ...OFFER_SETTING_KEYS]) if (body[k] !== undefined) set[k] = body[k];

  let status = need.status;
  let note = 'Need updated';
  if (body.status === 'CANCELLED') {
    status = 'CANCELLED';
    note = 'Need cancelled by shelter';
  } else if (set.quantityNeeded !== undefined) {
    if (set.quantityNeeded <= need.fulfilledQty) {
      status = 'FULFILLED';
      note = 'Need reduced to what has already been delivered';
    } else {
      status = need.fulfilledQty > 0 ? 'PARTIALLY_FULFILLED' : 'OPEN';
    }
  }
  set.status = status;

  // Conditional on the version we read, so a concurrent delivery update is not overwritten.
  const updated = await NeedRequest.findOneAndUpdate(
    { _id: id, shelterId, status: need.status, fulfilledQty: need.fulfilledQty },
    {
      $set: set,
      $push: {
        statusHistory: { status, by: user.id, oldQty, newQty: set.quantityNeeded ?? oldQty, urgency: set.urgency ?? need.urgency, note },
      },
    },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw new ApiError(409, codes.CONCURRENT_MODIFICATION, 'This need changed while you were editing. Refresh and try again.');
  emitUpdated(updated, oldQty, user.id);
  return updated;
}

async function list({ status, category, shelterId, page, limit }, user) {
  const filter = {};
  if (user.role === 'SHELTER') filter.shelterId = requireShelter(user);
  else if (shelterId) filter.shelterId = shelterId;
  if (status === 'ACTIVE') filter.status = { $in: NEED_ACTIVE_STATUS };
  else if (status) filter.status = status;
  if (category) filter.category = category;
  const p = paginate({ page, limit });
  const query = NeedRequest.find(filter).sort({ status: 1, updatedAt: -1 }).skip(p.skip).limit(p.limit);
  if (user.role === 'ADMIN') query.populate('shelterId', 'name verified peopleServed');
  const [items, total] = await Promise.all([query.lean(), NeedRequest.countDocuments(filter)]);
  return { items, meta: p.meta(total) };
}

// ---- integration ----

/** Active needs of verified shelters for a category, with the shelter data the engine needs. */
async function listActiveNeeds(category, { session } = {}) {
  const needs = await NeedRequest.find({ category, status: { $in: NEED_ACTIVE_STATUS } }).session(session || null).lean();
  if (!needs.length) return [];
  const shelterRows = await shelters.listShelters({ verifiedOnly: true, ids: needs.map((n) => n.shelterId) });
  const byId = new Map(shelterRows.map((s) => [String(s._id), s]));
  return needs
    .filter((n) => byId.has(String(n.shelterId)))
    .map((n) => ({
      needId: n._id,
      shelterId: n.shelterId,
      category: n.category,
      quantityNeeded: n.quantityNeeded,
      fulfilledQty: n.fulfilledQty,
      reservedQty: n.reservedQty || 0,
      urgency: n.urgency,
      shelter: byId.get(String(n.shelterId)),
    }));
}

/** Delivery confirmed: fulfilledQty += qty and status follows. */
async function applyNeedFulfillment(needRequestId, qty, { session, actorId } = {}) {
  if (!Number.isInteger(qty) || qty <= 0) throw new ApiError(400, codes.VALIDATION_ERROR, 'Invalid fulfilment quantity');
  const need = await NeedRequest.findById(needRequestId).session(session || null);
  if (!need) throw new ApiError(404, codes.NOT_FOUND, 'Need not found');
  const fulfilledQty = need.fulfilledQty + qty;
  let status = need.status;
  if (NEED_ACTIVE_STATUS.includes(need.status)) status = fulfilledQty >= need.quantityNeeded ? 'FULFILLED' : 'PARTIALLY_FULFILLED';
  const res = await NeedRequest.updateOne(
    { _id: needRequestId, fulfilledQty: need.fulfilledQty },
    {
      $set: { fulfilledQty, status },
      $push: { statusHistory: { status, by: actorId || null, note: `${qty} delivered`, newQty: need.quantityNeeded } },
    },
    { session },
  );
  if (res.modifiedCount !== 1) throw new ApiError(409, codes.CONCURRENT_MODIFICATION, 'Need changed concurrently');
  return { needId: need._id, category: need.category, fulfilledQty, status };
}

/** Active needs summed per shelter: [{ shelterId, needed, fulfilled, count }] */
function summarizeActiveByShelter() {
  return NeedRequest.aggregate([
    { $match: { status: { $in: [...NEED_ACTIVE_STATUS] } } },
    { $group: { _id: '$shelterId', needed: { $sum: '$quantityNeeded' }, fulfilled: { $sum: '$fulfilledQty' }, count: { $sum: 1 } } },
    { $project: { _id: 0, shelterId: '$_id', needed: 1, fulfilled: 1, count: 1 } },
  ]);
}

/**
 * Lean reads skip schema defaults, and needs created before direct offers
 * existed lack these fields. Fill them with the schema defaults.
 */
function withOfferDefaults(n) {
  if (!n) return n;
  return {
    ...n,
    acceptingOffers: n.acceptingOffers ?? true,
    acceptedConditions: n.acceptedConditions?.length ? n.acceptedConditions : [...CONDITIONS],
    deadline: n.deadline ?? null,
    unit: n.unit || 'pieces',
    minOfferQty: n.minOfferQty || 1,
    maxPickupKm: n.maxPickupKm ?? null,
    dropOffAllowed: Boolean(n.dropOffAllowed),
    reservedQty: n.reservedQty || 0,
  };
}

/** Active needs of these shelters (lean), for the donor discovery and NGO profile. */
async function listActiveForShelters(shelterIds) {
  if (!shelterIds.length) return [];
  const rows = await NeedRequest.find({ shelterId: { $in: shelterIds }, status: { $in: [...NEED_ACTIVE_STATUS] } })
    .select('-statusHistory -rawMessage')
    .sort({ urgency: 1, updatedAt: -1 })
    .lean();
  return rows.map(withOfferDefaults);
}

async function getNeedById(id, { session } = {}) {
  return withOfferDefaults(await NeedRequest.findById(id).session(session || null).lean());
}

/**
 * Direct offers: reservedQty += delta. Conditional on the values read by the
 * caller (expect), so two NGO actions racing on one need cannot both win.
 * Positive delta needs an active need; negative delta never goes below zero.
 */
async function adjustReserved(needId, delta, { session, expect } = {}) {
  if (!Number.isInteger(delta) || delta === 0) return;
  const filter = { _id: needId };
  if (delta > 0) {
    filter.status = { $in: [...NEED_ACTIVE_STATUS] };
    // A need saved before direct offers existed has no reservedQty field yet: 0 matches "missing" too.
    if (expect) Object.assign(filter, { reservedQty: expect.reservedQty ? expect.reservedQty : { $in: [0, null] }, fulfilledQty: expect.fulfilledQty });
  } else {
    filter.reservedQty = { $gte: -delta };
  }
  const res = await NeedRequest.updateOne(filter, { $inc: { reservedQty: delta } }, { session });
  if (res.modifiedCount !== 1) throw new ApiError(409, codes.CONCURRENT_MODIFICATION, 'This requirement changed at the same time. Try again.');
}

/**
 * Admin correction of a confirmed quantity (dispute outcome): fulfilledQty += delta (delta may be negative).
 * Lowering can reopen a fulfilled need, unless the shelter already has another active need for that item.
 */
async function adjustFulfilled(needRequestId, delta, { session, actorId, note } = {}) {
  if (!Number.isInteger(delta) || delta === 0) return null;
  const need = await NeedRequest.findById(needRequestId).session(session || null);
  if (!need) throw new ApiError(404, codes.NOT_FOUND, 'Need not found');
  const fulfilledQty = Math.max(0, need.fulfilledQty + delta);
  let status = need.status;
  if (status !== 'CANCELLED') {
    status = fulfilledQty >= need.quantityNeeded ? 'FULFILLED' : fulfilledQty > 0 ? 'PARTIALLY_FULFILLED' : 'OPEN';
    if (need.status === 'FULFILLED' && status !== 'FULFILLED') {
      const other = await NeedRequest.exists({ _id: { $ne: need._id }, shelterId: need.shelterId, category: need.category, status: { $in: [...NEED_ACTIVE_STATUS] } }).session(session || null);
      if (other) status = 'FULFILLED';
    }
  }
  const res = await NeedRequest.updateOne(
    { _id: needRequestId, fulfilledQty: need.fulfilledQty },
    { $set: { fulfilledQty, status }, $push: { statusHistory: { status, by: actorId || null, note: note || `Correction: ${delta > 0 ? '+' : ''}${delta}`, newQty: need.quantityNeeded } } },
    { session },
  );
  if (res.modifiedCount !== 1) throw new ApiError(409, codes.CONCURRENT_MODIFICATION, 'Need changed concurrently');
  return { needId: need._id, fulfilledQty, status };
}

module.exports = { adjustFulfilled, create, update, list, listActiveNeeds, applyNeedFulfillment, parseNeedMessage, summarizeActiveByShelter, listActiveForShelters, getNeedById, adjustReserved };
