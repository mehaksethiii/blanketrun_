'use strict';
const { ok, created } = require('../../shared/utils/response');
const service = require('./offers.service');
const discovery = require('./discovery.service');
const fulfilment = require('./fulfilment.service');
const trust = require('./trust.service');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');

module.exports = {
  create: async (req, res) => created(res, await service.create(req.body, req.user)),
  list: async (req, res) => {
    const { items, meta } = await service.list(req.query, req.user);
    ok(res, items, meta);
  },
  get: async (req, res) => ok(res, await service.getById(req.params.id, req.user)),
  photo: async (req, res) => {
    const result = await service.getPhoto(req.params.id, req.params.photoId, req.user);
    // S3 path: redirect to a time-limited pre-signed URL.
    if (result.redirect) return res.redirect(302, result.redirect);
    // MongoDB fallback: stream the buffer directly.
    res.set('Cache-Control', 'private, max-age=3600').type(result.mime).send(result.data);
  },
  accept: async (req, res) => ok(res, await service.accept(req.params.id, req.body, req.user)),
  reject: async (req, res) => ok(res, await service.reject(req.params.id, req.body, req.user)),
  cancel: async (req, res) => ok(res, await service.cancel(req.params.id, req.body, req.user)),
  schedule: async (req, res) => ok(res, await fulfilment.schedule(req.params.id, req.body, req.user)),
  extend: async (req, res) => ok(res, await fulfilment.extend(req.params.id, req.user)),
  collectors: async (req, res) => ok(res, await fulfilment.collectorOptions()),
  assignCollector: async (req, res) => ok(res, await fulfilment.assignCollector(req.params.id, req.body, req.user)),
  reissueCode: async (req, res) => ok(res, await fulfilment.reissueCode(req.params.id, req.user)),
  collect: async (req, res) => ok(res, await fulfilment.collect(req.params.id, req.body, req.user)),
  confirm: async (req, res) => ok(res, await fulfilment.confirm(req.params.id, req.body, req.user)),
  decide: async (req, res) => ok(res, await fulfilment.decide(req.params.id, req.body, req.user)),
  messages: async (req, res) => ok(res, await fulfilment.messages(req.params.id, req.user)),
  postMessage: async (req, res) => created(res, await fulfilment.postMessage(req.params.id, req.body, req.user)),
  certificate: async (req, res) => ok(res, await fulfilment.certificate(req.params.no)),
  review: async (req, res) => created(res, await trust.createReview(req.params.id, req.body, req.user)),
  replyReview: async (req, res) => ok(res, await trust.replyReview(req.params.id, req.body, req.user)),
  reviews: async (req, res) => {
    const { items, meta } = await trust.listReviews(req.query);
    ok(res, items, meta);
  },
  hideReview: async (req, res) => ok(res, await trust.setReviewHidden(req.params.reviewId, true, req.body.reason, req.user)),
  unhideReview: async (req, res) => ok(res, await trust.setReviewHidden(req.params.reviewId, false, null, req.user)),
  openDispute: async (req, res) => created(res, await trust.openDispute(req.params.id, req.body, req.user)),
  disputes: async (req, res) => {
    const { items, meta } = await trust.listDisputes(req.query, req.user);
    ok(res, items, meta);
  },
  resolveDispute: async (req, res) => ok(res, await trust.resolveDispute(req.params.disputeId, req.body, req.user)),
  insights: async (req, res) => {
    const shelterId = req.user.role === 'ADMIN' ? req.query.shelterId : req.user.shelterId;
    if (!shelterId) throw new ApiError(req.user.role === 'ADMIN' ? 400 : 404, req.user.role === 'ADMIN' ? codes.VALIDATION_ERROR : codes.NOT_FOUND, req.user.role === 'ADMIN' ? 'Pass shelterId' : 'Set up your shelter first');
    ok(res, await trust.insights(shelterId));
  },
  cities: async (req, res) => ok(res, await discovery.cities()),
  discoverSettings: async (req, res) => ok(res, discovery.settings()),
  ngos: async (req, res) => {
    const { items, meta } = await discovery.ngos(req.query);
    ok(res, items, meta);
  },
  ngo: async (req, res) => {
    const origin = req.query.lat !== undefined && req.query.lng !== undefined ? { lat: Number(req.query.lat), lng: Number(req.query.lng) } : null;
    ok(res, await discovery.ngoProfile(req.params.id, origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng) ? origin : null));
  },
};
