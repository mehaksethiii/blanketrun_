'use strict';
/**
 * Shelter/NGO records (GiveLoop G3):
 * - distributions: what the NGO says it handed out (labelled NGO-reported); takes items off stock on hand
 * - documents: verification files for admins (PDF/JPEG/PNG, checked from the bytes)
 * - adjustStock: used by admin corrections of a confirmed direct donation
 */
const mongoose = require('mongoose');
const Shelter = require('./shelter.model');
const Distribution = require('./distribution.model');
const ShelterDocument = require('./document.model');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');
const { CATEGORIES } = require('../../shared/utils/constants');
const { paginate } = require('../../shared/utils/response');
const { withTransaction } = require('../../shared/utils/transaction');
const eventBus = require('../../shared/events/eventBus');
const s3 = require('../../lib/s3');

const { EVENTS } = eventBus;
const MAX_DOC_BYTES = 2 * 1024 * 1024;
const MAX_DOCS = 6;
const DOC_MAGIC = {
  'application/pdf': (b) => b.subarray(0, 5).toString('ascii') === '%PDF-',
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
};

const same = (a, b) => String(a?._id || a) === String(b?._id || b);

async function shelterFor(id, user, { write = false } = {}) {
  const shelter = await Shelter.findById(id).lean();
  if (!shelter) throw new ApiError(404, codes.NOT_FOUND, 'Shelter not found');
  const owner = user.role === 'SHELTER' && same(shelter.adminUserId, user.id);
  if (!(owner || (user.role === 'ADMIN' && !write))) throw new ApiError(403, codes.FORBIDDEN, 'Only this shelter can do that');
  return shelter;
}

// ---------------------------------------------------------------- stock correction
/** currentStock[category] += delta; a negative delta never takes stock below zero (clamped). */
async function adjustStock(shelterId, category, delta, { session } = {}) {
  if (!CATEGORIES.includes(category) || !Number.isInteger(delta) || delta === 0) return 0;
  if (delta > 0) {
    await Shelter.updateOne({ _id: shelterId }, { $inc: { [`currentStock.${category}`]: delta } }, { session });
    return delta;
  }
  const s = await Shelter.findById(shelterId).session(session || null).lean();
  const take = Math.min(-delta, s?.currentStock?.[category] || 0);
  if (take > 0) await Shelter.updateOne({ _id: shelterId, [`currentStock.${category}`]: { $gte: take } }, { $inc: { [`currentStock.${category}`]: -take } }, { session });
  return -take;
}

// ---------------------------------------------------------------- distributions
async function recordDistribution(id, body, user, now = new Date()) {
  const shelter = await shelterFor(id, user, { write: true });
  const on = new Date(body.distributedOn);
  if (on > now) throw new ApiError(400, codes.VALIDATION_ERROR, 'The distribution date cannot be in the future');
  if (now - on > 90 * 24 * 3600e3) throw new ApiError(400, codes.VALIDATION_ERROR, 'Report distributions within 90 days');
  const doc = await withTransaction(async (session) => {
    const res = await Shelter.updateOne(
      { _id: shelter._id, [`currentStock.${body.category}`]: { $gte: body.quantity } },
      { $inc: { [`currentStock.${body.category}`]: -body.quantity } },
      { session },
    );
    if (res.modifiedCount !== 1) {
      const have = shelter.currentStock?.[body.category] || 0;
      throw new ApiError(409, codes.INSUFFICIENT_STOCK, `Your stock on hand shows ${have}. Update your stock in the shelter profile if it is wrong.`, { onHand: have });
    }
    const [created] = await Distribution.create([{ ...body, distributedOn: on, shelterId: shelter._id, reportedBy: user.id }], { session });
    return created;
  });
  return doc.toObject();
}

async function listDistributions(id, user, { page, limit }) {
  if (user) await shelterFor(id, user);
  const p = paginate({ page, limit });
  const filter = { shelterId: id };
  const [items, total] = await Promise.all([
    Distribution.find(filter).sort({ distributedOn: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(),
    Distribution.countDocuments(filter),
  ]);
  return { items, meta: p.meta(total) };
}

/** Public summary for the NGO profile: totals per category and the latest few. Always NGO-reported. */
async function distributionSummary(shelterId, { recent = 5 } = {}) {
  const sid = new mongoose.Types.ObjectId(String(shelterId));
  const [byCategory, latest] = await Promise.all([
    Distribution.aggregate([
      { $match: { shelterId: sid } },
      { $group: { _id: '$category', quantity: { $sum: '$quantity' }, records: { $sum: 1 }, beneficiaries: { $sum: { $ifNull: ['$beneficiaries', 0] } } } },
      { $project: { _id: 0, category: '$_id', quantity: 1, records: 1, beneficiaries: 1 } },
      { $sort: { category: 1 } },
    ]),
    recent > 0 ? Distribution.find({ shelterId: sid }).sort({ distributedOn: -1 }).limit(recent).select('category quantity distributedOn beneficiaries area note').lean() : [],
  ]);
  return { source: 'NGO_REPORTED', byCategory, latest };
}

// ---------------------------------------------------------------- documents
function decodeDoc(dataUrl) {
  const [, mime, b64] = /^data:(application\/pdf|image\/jpeg|image\/png);base64,(.+)$/.exec(dataUrl) || [];
  const data = mime ? Buffer.from(b64, 'base64') : null;
  if (!data || !data.length || data.length > MAX_DOC_BYTES || !DOC_MAGIC[mime](data)) {
    throw new ApiError(400, codes.FILE_INVALID, 'Upload a PDF, JPEG or PNG under 2 MB');
  }
  return { mime, data };
}

async function uploadDocument(id, { kind, filename, file }, user) {
  const shelter = await shelterFor(id, user, { write: true });
  if ((await ShelterDocument.countDocuments({ shelterId: shelter._id })) >= MAX_DOCS) {
    throw new ApiError(409, codes.LIMIT_REACHED, `At most ${MAX_DOCS} documents. Delete an old one first.`);
  }
  const { mime, data } = decodeDoc(file);

  // Build the MongoDB document first (without data/s3Key) to get a stable _id,
  // then attempt S3 upload and update the record accordingly.
  const doc = await ShelterDocument.create({
    shelterId: shelter._id,
    kind,
    filename,
    mime,
    bytes: data.length,
    // Store the buffer as fallback; overwritten to null if S3 upload succeeds.
    data,
    s3Key: null,
    uploadedBy: user.id,
  });

  // Attempt S3 upload after the MongoDB write so we have the real docId for the key.
  if (s3.enabled()) {
    const key = s3.shelterDocKey(String(shelter._id), String(doc._id), mime);
    const uploadedKey = await s3.upload(key, data, mime);
    if (uploadedKey) {
      // Clear the binary from MongoDB to keep the document collection lean.
      await ShelterDocument.updateOne({ _id: doc._id }, { s3Key: uploadedKey, data: null });
      doc.s3Key = uploadedKey;
      doc.data = null;
    }
    // If upload failed, MongoDB already has the buffer — no data is lost.
  }

  eventBus.emit(EVENTS.DOCUMENT_UPLOADED, { shelterId: String(shelter._id), shelterName: shelter.name, kind });
  const o = doc.toObject();
  delete o.data;
  delete o.s3Key; // never expose internal keys in API responses
  return o;
}

async function listDocuments(id, user) {
  await shelterFor(id, user);
  return ShelterDocument.find({ shelterId: id }).sort({ createdAt: -1 }).lean();
}

async function getDocumentFile(id, docId, user) {
  await shelterFor(id, user);
  const doc = await ShelterDocument.findOne({ _id: docId, shelterId: id }).select('+data +s3Key +mime +filename').lean();
  if (!doc) throw new ApiError(404, codes.NOT_FOUND, 'Document not found');

  // S3 path: return a pre-signed URL for the caller to redirect to.
  if (doc.s3Key) {
    const url = await s3.presign(doc.s3Key);
    if (url) return { redirect: url, filename: doc.filename, mime: doc.mime };
    // Fall through to MongoDB if presign fails.
  }

  // MongoDB fallback.
  if (!doc.data) throw new ApiError(404, codes.NOT_FOUND, 'Document data not available');
  return { mime: doc.mime, filename: doc.filename, data: doc.data.buffer ? Buffer.from(doc.data.buffer) : doc.data };
}

async function deleteDocument(id, docId, user) {
  await shelterFor(id, user, { write: true });
  // Fetch s3Key before deleting so we can remove the S3 object too.
  const existing = await ShelterDocument.findOne({ _id: docId, shelterId: id }).select('+s3Key status').lean();
  if (!existing) throw new ApiError(404, codes.NOT_FOUND, 'Document not found');
  if (!['PENDING', 'REJECTED'].includes(existing.status)) throw new ApiError(409, codes.CONFLICT, 'An accepted document cannot be deleted');

  const res = await ShelterDocument.deleteOne({ _id: docId, shelterId: id, status: { $in: ['PENDING', 'REJECTED'] } });
  if (res.deletedCount !== 1) throw new ApiError(409, codes.CONFLICT, 'An accepted document cannot be deleted');

  // Best-effort S3 cleanup after successful MongoDB delete.
  if (existing.s3Key) await s3.remove(existing.s3Key);

  return { deleted: true };
}

async function reviewDocument(id, docId, { status, note }, actor) {
  const doc = await ShelterDocument.findOneAndUpdate(
    { _id: docId, shelterId: id },
    { $set: { status, reviewNote: note, reviewedBy: actor.id, reviewedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!doc) throw new ApiError(404, codes.NOT_FOUND, 'Document not found');
  const shelter = await Shelter.findById(id).select('adminUserId').lean();
  eventBus.emit(EVENTS.DOCUMENT_REVIEWED, { shelterId: String(id), ngoUserId: String(shelter.adminUserId), kind: doc.kind, status, note });
  return doc;
}

/** { [shelterId]: { total, pending, accepted } } for the admin shelters list. */
async function documentCounts(shelterIds) {
  const rows = await ShelterDocument.aggregate([
    { $match: { shelterId: { $in: shelterIds.map((s) => new mongoose.Types.ObjectId(String(s))) } } },
    { $group: { _id: '$shelterId', total: { $sum: 1 }, pending: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } }, accepted: { $sum: { $cond: [{ $eq: ['$status', 'ACCEPTED'] }, 1, 0] } } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), { total: r.total, pending: r.pending, accepted: r.accepted }]));
}

module.exports = {
  adjustStock, recordDistribution, listDistributions, distributionSummary,
  uploadDocument, listDocuments, getDocumentFile, deleteDocument, reviewDocument, documentCounts,
};
