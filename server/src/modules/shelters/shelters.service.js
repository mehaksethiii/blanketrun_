'use strict';
const Shelter = require('./shelter.model');
const users = require('../users');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');
const { paginate } = require('../../shared/utils/response');
const { withTransaction } = require('../../shared/utils/transaction');
const { CATEGORIES } = require('../../shared/utils/constants');

const toPoint = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });

/** Public (non-admin) view: no admin user, stock or verification details. */
const PUBLIC_FIELDS = '_id name address location urgency peopleServed city description donationAvailability';
const PROFILE_KEYS = ['city', 'description', 'donationAvailability', 'availabilityNote'];
const VERIFICATION_SCOPE = 'A BlanketRun admin reviewed the registration details and the representative. This is not an audit of every distribution.';

function isOwner(shelter, user) {
  return String(shelter.adminUserId) === String(user.id);
}

async function create(body, user) {
  if (user.shelterId) throw new ApiError(409, codes.SHELTER_EXISTS, 'You already have a shelter profile');
  return withTransaction(async (session) => {
    const [shelter] = await Shelter.create(
      [{
        name: body.name,
        address: body.address,
        location: toPoint(body.location),
        peopleServed: body.peopleServed,
        urgency: body.urgency || 'MEDIUM',
        currentStock: body.currentStock || {},
        adminUserId: user.id,
        verified: false,
        ...Object.fromEntries(PROFILE_KEYS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]])),
        ...(body.organization ? { organization: body.organization } : {}),
      }],
      { session },
    ).catch((err) => {
      if (err.code === 11000) throw new ApiError(409, codes.SHELTER_EXISTS, 'You already have a shelter profile');
      throw err;
    });
    const linked = await users.linkShelter(user.id, shelter._id, { session });
    if (!linked) throw new ApiError(409, codes.SHELTER_EXISTS, 'You already have a shelter profile');
    return shelter;
  });
}

async function list({ verified, page, limit }, user) {
  const p = paginate({ page, limit });
  if (user.role === 'ADMIN') {
    const filter = verified === undefined ? {} : { verified: verified === 'true' };
    const [items, total] = await Promise.all([
      Shelter.find(filter).sort({ verified: 1, createdAt: -1 }).skip(p.skip).limit(p.limit).populate('adminUserId', 'name email phone').lean(),
      Shelter.countDocuments(filter),
    ]);
    return { items, meta: p.meta(total) };
  }
  const filter = { verified: true };
  const [items, total] = await Promise.all([
    Shelter.find(filter).select(PUBLIC_FIELDS).sort({ name: 1 }).skip(p.skip).limit(p.limit).lean(),
    Shelter.countDocuments(filter),
  ]);
  return { items, meta: p.meta(total) };
}

async function getById(id) {
  const shelter = await Shelter.findById(id);
  if (!shelter) throw new ApiError(404, codes.NOT_FOUND, 'Shelter not found');
  return shelter;
}

async function getForUser(id, user) {
  const shelter = await getById(id);
  if (user.role !== 'ADMIN' && !isOwner(shelter, user)) {
    throw new ApiError(403, codes.FORBIDDEN, 'You can only view your own shelter');
  }
  return shelter;
}

async function update(id, body, user) {
  const shelter = await getById(id);
  if (user.role !== 'ADMIN' && !isOwner(shelter, user)) {
    throw new ApiError(403, codes.FORBIDDEN, 'You can only edit your own shelter');
  }
  const set = {};
  for (const key of ['name', 'address', 'peopleServed', 'urgency', ...PROFILE_KEYS]) if (body[key] !== undefined) set[key] = body[key];
  if (body.organization) for (const [k, v] of Object.entries(body.organization)) set[`organization.${k}`] = v;
  if (body.location) set.location = toPoint(body.location);
  if (body.currentStock) for (const c of CATEGORIES) if (body.currentStock[c] !== undefined) set[`currentStock.${c}`] = body.currentStock[c];
  return Shelter.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after', runValidators: true });
}

async function verify(id, actorId) {
  const shelter = await Shelter.findOneAndUpdate(
    { _id: id },
    { $set: { verified: true, verifiedBy: actorId, verifiedAt: new Date(), verificationScope: VERIFICATION_SCOPE, verificationRejectedReason: null } },
    { returnDocument: 'after' },
  );
  if (!shelter) throw new ApiError(404, codes.NOT_FOUND, 'Shelter not found');
  return shelter;
}

/** Admin declines (or withdraws) verification, with a reason the shelter can see. */
async function reject(id, { reason }, actorId) {
  const shelter = await Shelter.findOneAndUpdate(
    { _id: id },
    { $set: { verified: false, verifiedBy: actorId, verifiedAt: null, verificationScope: null, verificationRejectedReason: reason } },
    { returnDocument: 'after' },
  );
  if (!shelter) throw new ApiError(404, codes.NOT_FOUND, 'Shelter not found');
  return shelter;
}

// ---- integration functions ----

/** Lean shelters for allocation/maps. ids optional. */
function listShelters({ verifiedOnly = false, excludeDeclined = false, ids } = {}) {
  const filter = {};
  if (verifiedOnly) filter.verified = true;
  // An NGO whose verification an admin declined (and that is not verified since).
  if (excludeDeclined) filter.$or = [{ verified: true }, { verificationRejectedReason: { $in: [null, ''] } }];
  if (ids) filter._id = { $in: ids };
  return Shelter.find(filter).select('name address location peopleServed lastDeliveryAt urgency verified verifiedAt verificationScope currentStock adminUserId city description donationAvailability availabilityNote').lean();
}

/** Delivery confirmed: add to the shelter's stock and stamp lastDeliveryAt. */
async function recordShelterDelivery(shelterId, category, qty, { session, at = new Date() } = {}) {
  if (!CATEGORIES.includes(category) || !Number.isInteger(qty) || qty <= 0) {
    throw new ApiError(400, codes.VALIDATION_ERROR, 'Invalid delivery quantity');
  }
  const res = await Shelter.updateOne(
    { _id: shelterId },
    { $inc: { [`currentStock.${category}`]: qty }, $set: { lastDeliveryAt: at } },
    { session },
  );
  if (res.matchedCount === 0) throw new ApiError(404, codes.NOT_FOUND, 'Shelter not found');
}

/** { verified, pending } shelter counts. */
async function countByVerified() {
  const [verified, pending] = await Promise.all([Shelter.countDocuments({ verified: true }), Shelter.countDocuments({ verified: false })]);
  return { verified, pending };
}

module.exports = { create, list, getById, getForUser, update, verify, reject, listShelters, recordShelterDelivery, isOwner, countByVerified };
