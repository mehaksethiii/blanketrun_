'use strict';
const service = require('./shelters.service');
const records = require('./records.service');
const { ok, created } = require('../../shared/utils/response');

async function create(req, res) {
  created(res, await service.create(req.body, req.user));
}

async function get(req, res) {
  ok(res, await service.getForUser(req.params.id, req.user));
}

async function update(req, res) {
  ok(res, await service.update(req.params.id, req.body, req.user));
}

async function verify(req, res) {
  ok(res, await service.verify(req.params.id, req.user.id));
}

async function reject(req, res) {
  ok(res, await service.reject(req.params.id, req.body, req.user.id));
}

async function list(req, res) {
  const { items, meta } = await service.list(req.query, req.user);
  if (req.user.role === 'ADMIN' && items.length) {
    const counts = await records.documentCounts(items.map((s) => s._id));
    for (const s of items) s.documents = counts[String(s._id)] || { total: 0, pending: 0, accepted: 0 };
  }
  ok(res, items, meta);
}

const g3 = {
  addDistribution: async (req, res) => created(res, await records.recordDistribution(req.params.id, req.body, req.user)),
  distributions: async (req, res) => {
    const { items, meta } = await records.listDistributions(req.params.id, req.user, req.query);
    ok(res, items, meta);
  },
  documents: async (req, res) => ok(res, await records.listDocuments(req.params.id, req.user)),
  uploadDocument: async (req, res) => created(res, await records.uploadDocument(req.params.id, req.body, req.user)),
  documentFile: async (req, res) => {
    const f = await records.getDocumentFile(req.params.id, req.params.docId, req.user);
    // S3 path: redirect to a time-limited pre-signed URL.
    if (f.redirect) return res.redirect(302, f.redirect);
    // MongoDB fallback.
    res.set('Cache-Control', 'private, no-store').set('Content-Disposition', `inline; filename="${f.filename.replace(/[^\w.\- ]/g, '_')}"`).type(f.mime).send(f.data);
  },
  deleteDocument: async (req, res) => ok(res, await records.deleteDocument(req.params.id, req.params.docId, req.user)),
  reviewDocument: async (req, res) => ok(res, await records.reviewDocument(req.params.id, req.params.docId, req.body, req.user)),
};

module.exports = { create, list, get, update, verify, reject, ...g3 };
