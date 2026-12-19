'use strict';
/**
 * Donor-side NGO discovery: shelters/NGOs near a point (or in a city). Verified
 * only when NGO_VERIFICATION_REQUIRED; otherwise unverified NGOs are listed and
 * marked as such (never shown as verified), and admin-declined ones stay hidden.
 * Each comes
 * with its requirements that are open for direct offers. NGOs whose open
 * requirements match the donor's item rank first; distance alone never makes
 * an NGO a "match".
 */
const shelters = require('../shelters');
const needs = require('../needs');
const bundles = require('../bundles');
const ApiError = require('../../shared/utils/ApiError');
const codes = require('../../shared/utils/codes');
const { latLng, distanceKm } = require('../../shared/utils/geo');
const { completedTotals } = require('./offers.service');
const trust = require('./trust.service');
const env = require('../../config/env');

/** Which shelters donors may discover and offer to. */
const scope = () => (env.NGO_VERIFICATION_REQUIRED ? { verifiedOnly: true } : { excludeDeclined: true });

const URGENCY_RANK = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const AVAILABILITY_RANK = { ACCEPTING: 0, PAUSED: 1, NOT_ACCEPTING: 2 };
const norm = (s) => (s || '').trim().toLowerCase();

async function requirementsFor(shelterIds, now = new Date()) {
  const rows = await needs.listActiveForShelters(shelterIds);
  const categories = [...new Set(rows.map((r) => r.category))];
  const pending = {};
  for (const c of categories) pending[c] = await bundles.getPendingQtyByShelter(c);
  const byShelter = new Map();
  for (const r of rows) {
    const onTheWay = (pending[r.category]?.[String(r.shelterId)] || 0) + (r.reservedQty || 0);
    const remaining = Math.max(0, r.quantityNeeded - r.fulfilledQty - onTheWay);
    const pastDeadline = Boolean(r.deadline && new Date(r.deadline) < now);
    const item = {
      id: String(r._id),
      category: r.category,
      quantityNeeded: r.quantityNeeded,
      received: r.fulfilledQty,
      onTheWay,
      remaining,
      unit: r.unit || 'pieces',
      urgency: r.urgency,
      acceptedConditions: r.acceptedConditions,
      deadline: r.deadline,
      description: r.note || null,
      minOfferQty: r.minOfferQty || 1,
      maxPickupKm: r.maxPickupKm ?? null,
      dropOffAllowed: Boolean(r.dropOffAllowed),
      openForOffers: Boolean(r.acceptingOffers) && !pastDeadline && remaining > 0,
    };
    if (!byShelter.has(String(r.shelterId))) byShelter.set(String(r.shelterId), []);
    byShelter.get(String(r.shelterId)).push(item);
  }
  return byShelter;
}

function card(s, reqs, origin, { category, condition }) {
  const loc = latLng(s.location);
  const open = reqs.filter((r) => r.openForOffers);
  const matches = open.filter((r) => (!category || r.category === category) && (!condition || r.acceptedConditions.includes(condition)));
  return {
    id: String(s._id),
    name: s.name,
    city: s.city || null,
    address: s.address,
    description: s.description || null,
    location: loc,
    distanceKm: origin ? distanceKm(origin, loc) : null,
    verified: Boolean(s.verified),
    verificationScope: s.verified ? s.verificationScope || null : null,
    donationAvailability: s.donationAvailability || 'ACCEPTING',
    availabilityNote: s.availabilityNote || null,
    requirements: reqs,
    openRequirements: open.length,
    matchingRequirements: matches.length,
    topUrgency: open.reduce((m, r) => Math.max(m, URGENCY_RANK[r.urgency] || 0), 0),
  };
}

async function cities() {
  const list = await shelters.listShelters(scope());
  return [...new Set(list.map((s) => s.city).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

async function ngos({ lat, lng, radiusKm, city, category, condition }) {
  const origin = lat !== undefined ? { lat, lng } : null;
  const all = await shelters.listShelters(scope());
  const withDist = all.map((s) => ({ s, d: origin ? distanceKm(origin, latLng(s.location)) : null }));
  const inScope = withDist.filter(({ s, d }) => {
    if (city) return norm(s.city) === norm(city);
    if (origin && radiusKm) return d !== null && d <= radiusKm;
    return true;
  });
  const reqs = await requirementsFor(inScope.map(({ s }) => s._id));
  const items = inScope
    .map(({ s }) => card(s, reqs.get(String(s._id)) || [], origin, { category, condition }))
    .sort(
      (a, b) =>
        (category || condition ? (b.matchingRequirements > 0) - (a.matchingRequirements > 0) : 0) ||
        AVAILABILITY_RANK[a.donationAvailability] - AVAILABILITY_RANK[b.donationAvailability] ||
        (b.openRequirements > 0) - (a.openRequirements > 0) ||
        b.topUrgency - a.topUrgency ||
        (a.distanceKm ?? 0) - (b.distanceKm ?? 0),
    );
  const ratings = await trust.ratingsFor(items.map((i) => i.id));
  for (const i of items) i.rating = ratings[i.id] || { average: null, count: 0 };
  return { items, meta: { total: items.length, outsideScope: all.length - inScope.length } };
}

async function ngoProfile(id, origin) {
  const [s] = await shelters.listShelters({ ...scope(), ids: [id] });
  if (!s) throw new ApiError(404, codes.NOT_FOUND, 'NGO not found');
  const reqs = await requirementsFor([s._id]);
  const profile = card(s, reqs.get(String(s._id)) || [], origin, {});
  profile.verifiedAt = s.verifiedAt || null;
  profile.peopleServed = s.peopleServed;
  // Platform-recorded only. Reviews arrive in a later phase.
  const totals = await completedTotals(s._id);
  profile.record = { directDonationsCompleted: totals.donations, itemsReceivedDirect: totals.items, lastDeliveryAt: s.lastDeliveryAt || null };
  // Donor ratings (hidden ones excluded) and what the NGO itself reports handing out.
  profile.reviews = await trust.reviewSummary(s._id, { recent: 5 });
  profile.distributions = await shelters.distributionSummary(s._id, { recent: 5 });
  return profile;
}

/** What the UI needs to explain who donors can find. */
function settings() {
  return { ngoVerificationRequired: env.NGO_VERIFICATION_REQUIRED };
}

module.exports = { cities, ngos, ngoProfile, settings };
