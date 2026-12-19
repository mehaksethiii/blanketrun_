'use strict';
const express = require('express');
const auth = require('../../shared/middleware/auth');
const requireRole = require('../../shared/middleware/requireRole');
const { validate, idParams } = require('../../shared/middleware/validate');
const asyncHandler = require('../../shared/utils/asyncHandler');
const c = require('./offers.controller');
const v = require('./offers.validation');
const { verifyLimiter, apiLimiter } = require('../../shared/middleware/rateLimit');

// /api/offers
const router = express.Router();
router.use(auth);
const id = validate({ params: idParams });
router.post('/', requireRole('DONOR'), validate({ body: v.createBody }), asyncHandler(c.create));
const parties = requireRole('DONOR', 'SHELTER', 'VOLUNTEER', 'ADMIN');
const idBody = (body) => validate({ params: idParams, body });
router.get('/', parties, validate({ query: v.listQuery }), asyncHandler(c.list));
router.get('/collectors', requireRole('SHELTER'), asyncHandler(c.collectors));
// G3: trust (static paths before /:id)
router.get('/insights', requireRole('SHELTER', 'ADMIN'), validate({ query: v.insightsQuery }), asyncHandler(c.insights));
router.get('/reviews', requireRole('ADMIN'), validate({ query: v.reviewListQuery }), asyncHandler(c.reviews));
router.post('/reviews/:reviewId/hide', requireRole('ADMIN'), validate({ params: v.reviewParams, body: v.reasonBodyOnly }), asyncHandler(c.hideReview));
router.post('/reviews/:reviewId/unhide', requireRole('ADMIN'), validate({ params: v.reviewParams, body: v.emptyBody }), asyncHandler(c.unhideReview));
router.get('/disputes', requireRole('DONOR', 'SHELTER', 'ADMIN'), validate({ query: v.disputeListQuery }), asyncHandler(c.disputes));
router.post('/disputes/:disputeId/resolve', requireRole('ADMIN'), validate({ params: v.disputeParams, body: v.resolveBody }), asyncHandler(c.resolveDispute));
router.get('/:id', parties, id, asyncHandler(c.get));
router.get('/:id/photos/:photoId', parties, validate({ params: v.photoParams }), asyncHandler(c.photo));
router.post('/:id/accept', requireRole('SHELTER'), validate({ params: idParams, body: v.acceptBody }), asyncHandler(c.accept));
router.post('/:id/reject', requireRole('SHELTER'), validate({ params: idParams, body: v.reasonBody }), asyncHandler(c.reject));
// G2: hand-over
router.post('/:id/schedule', requireRole('SHELTER'), idBody(v.slotBody), asyncHandler(c.schedule));
router.post('/:id/extend', requireRole('DONOR', 'SHELTER'), idBody(v.emptyBody), asyncHandler(c.extend));
router.post('/:id/collector', requireRole('SHELTER'), idBody(v.collectorBody), asyncHandler(c.assignCollector));
router.post('/:id/code', requireRole('DONOR'), idBody(v.emptyBody), asyncHandler(c.reissueCode));
router.post('/:id/collect', requireRole('SHELTER', 'VOLUNTEER'), verifyLimiter, idBody(v.codeBody), asyncHandler(c.collect));
router.post('/:id/confirm', requireRole('SHELTER'), idBody(v.confirmBody), asyncHandler(c.confirm));
router.post('/:id/decision', requireRole('DONOR'), idBody(v.decisionBody), asyncHandler(c.decide));
router.get('/:id/messages', parties, id, asyncHandler(c.messages));
router.post('/:id/messages', requireRole('DONOR', 'SHELTER', 'VOLUNTEER'), idBody(v.messageBody), asyncHandler(c.postMessage));
router.post('/:id/review', requireRole('DONOR'), idBody(v.reviewBody), asyncHandler(c.review));
router.post('/:id/review/reply', requireRole('SHELTER'), idBody(v.replyBody), asyncHandler(c.replyReview));
router.post('/:id/disputes', requireRole('DONOR', 'SHELTER'), idBody(v.disputeBody), asyncHandler(c.openDispute));
router.post('/:id/cancel', requireRole('DONOR', 'SHELTER', 'ADMIN'), validate({ params: idParams, body: v.reasonBody }), asyncHandler(c.cancel));

// /api/discover
const discoverRouter = express.Router();
discoverRouter.use(auth);
discoverRouter.get('/settings', asyncHandler(c.discoverSettings));
discoverRouter.get('/cities', asyncHandler(c.cities));
discoverRouter.get('/ngos', validate({ query: v.discoverQuery }), asyncHandler(c.ngos));
discoverRouter.get('/ngos/:id', id, asyncHandler(c.ngo));

// /api/public/certificates (no login: anyone can check a certificate number)
const certificateRouter = express.Router();
certificateRouter.get('/:no', apiLimiter, validate({ params: v.certificateParams }), asyncHandler(c.certificate));

module.exports = { router, discoverRouter, certificateRouter };
