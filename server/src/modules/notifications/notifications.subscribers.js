'use strict';
/**
 * Turns domain events into in-app notifications. Other modules never write
 * notifications; they emit events (after commit) and this file decides who hears about it.
 */
const eventBus = require('../../shared/events/eventBus');
const users = require('../users');
const shelters = require('../shelters');
const { notify } = require('./notifications.service');
const ses = require('../../lib/ses');
const tpl = require('../../lib/emailTemplates');

const { EVENTS } = eventBus;
const LABEL = { BLANKET: 'blankets', JACKET: 'jackets', SWEATER: 'sweaters', CAP_GLOVES: 'caps & gloves' };

/**
 * Fetch email addresses for a list of user ids.
 * Returns a map of { userId -> email }. Missing users are skipped silently.
 */
async function emailsFor(userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
  if (!ids.length || !ses.enabled()) return {};
  const result = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const u = await users.getUserById(id);
        if (u?.email) result[id] = u.email;
      } catch { /* skip */ }
    }),
  );
  return result;
}

/**
 * Send an email to a single user id.
 * Never throws — SES errors are caught inside ses.send().
 */
async function emailUser(userId, template) {
  if (!ses.enabled() || !userId) return;
  try {
    const u = await users.getUserById(String(userId));
    if (u?.email) await ses.send({ to: u.email, ...template });
  } catch { /* skip */ }
}

async function shelterInfo(shelterId) {
  try {
    const s = await shelters.getShelterById(shelterId);
    return { name: s.name, userId: s.adminUserId };
  } catch {
    return { name: 'a shelter', userId: null };
  }
}

let registered = false;
function registerSubscribers() {
  if (registered) return;
  registered = true;

  eventBus.on(EVENTS.DONATION_VERIFIED, async (p) => {
    const total = p.acceptedItems.reduce((s, i) => s + i.quantity, 0);
    await notify([p.donorId], {
      type: EVENTS.DONATION_VERIFIED,
      title: total > 0 ? 'Donation verified' : 'Donation checked',
      message: total > 0 ? `${total} item${total === 1 ? '' : 's'} accepted into stock. We will tell you where they go.` : 'None of the items could be accepted this time.',
      link: `/donor/donations/${p.donationId}`,
    });
  });

  eventBus.on(EVENTS.ALLOCATION_APPROVED, async (p) => {
    const label = LABEL[p.category];
    for (const b of p.bundles) {
      const s = await shelterInfo(b.shelterId);
      await notify([s.userId], {
        type: EVENTS.ALLOCATION_APPROVED,
        title: 'Supplies reserved for you',
        message: `${b.quantity} ${label} are reserved for ${s.name}. A volunteer will bring them.`,
        link: '/shelter/bundles',
      });
    }
    await notify(await users.getVolunteerIds({ availableOnly: true }), {
      type: EVENTS.ALLOCATION_APPROVED,
      title: 'New delivery tasks',
      message: `${p.bundles.length} new ${label} bundle${p.bundles.length === 1 ? '' : 's'} need a volunteer.`,
      link: '/volunteer/tasks',
    });
    await notify(p.donorIds, {
      type: EVENTS.ALLOCATION_APPROVED,
      title: 'Your donation is on its way',
      message: `Your ${label} have been reserved for shelters in need.`,
      link: '/donor/donations',
    });
  });

  eventBus.on(EVENTS.BUNDLE_CLAIMED, async (p) => {
    const s = await shelterInfo(p.shelterId);
    const volunteer = await users.getUserById(p.volunteerId).catch(() => null);
    await notify([s.userId], {
      type: EVENTS.BUNDLE_CLAIMED,
      title: 'Volunteer assigned',
      message: `${volunteer?.name || 'A volunteer'} will deliver your bundle.`,
      link: '/shelter/bundles',
    });
    if (p.byAdmin) {
      await notify([p.volunteerId], {
        type: EVENTS.BUNDLE_CLAIMED,
        title: 'Delivery assigned to you',
        message: `An admin assigned you a delivery to ${s.name}.`,
        link: '/volunteer/my-tasks',
      });
    }
  });

  eventBus.on(EVENTS.BUNDLE_PICKED_UP, async (p) => {
    const s = await shelterInfo(p.shelterId);
    await notify([s.userId], {
      type: EVENTS.BUNDLE_PICKED_UP,
      title: 'Delivery on the way',
      message: 'Your bundle was picked up. Open it when the volunteer arrives and share the delivery code.',
      link: '/shelter/bundles',
    });
  });

  eventBus.on(EVENTS.BUNDLE_CONFIRMED, async (p) => {
    const s = await shelterInfo(p.shelterId);
    await notify(p.donorIds, {
      type: EVENTS.BUNDLE_CONFIRMED,
      title: 'Your donation was delivered',
      message: `${s.name} confirmed receiving ${p.quantity} ${LABEL[p.category]}. Thank you!`,
      link: '/donor/donations',
    });
    await notify(await users.getAdminIds(), {
      type: EVENTS.BUNDLE_CONFIRMED,
      title: 'Delivery confirmed',
      message: `${s.name} confirmed ${p.quantity} ${LABEL[p.category]}.`,
      link: '/admin/bundles',
    });
  });

  eventBus.on(EVENTS.BUNDLE_CANCELLED, async (p) => {
    const s = await shelterInfo(p.shelterId);
    const msg = {
      type: EVENTS.BUNDLE_CANCELLED,
      title: 'Delivery cancelled',
      message: `A bundle of ${p.quantity} ${LABEL[p.category]} for ${s.name} was cancelled: ${p.reason}`,
    };
    await notify([s.userId], { ...msg, link: '/shelter/bundles' });
    await notify([p.volunteerId], { ...msg, link: '/volunteer/my-tasks' });
  });

  // Direct donations (donor -> NGO)
  eventBus.on(EVENTS.OFFER_CREATED, async (p) => {
    await notify([p.ngoUserId], {
      type: EVENTS.OFFER_CREATED,
      title: 'New donation offer',
      message: `A donor offers ${p.quantity} ${LABEL[p.category]}. Review it and accept or decline.`,
      link: '/shelter/offers',
    });
  });
  eventBus.on(EVENTS.OFFER_ACCEPTED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_ACCEPTED,
      title: 'Your offer was accepted',
      message: `${p.shelterName} accepted your ${p.quantity} ${LABEL[p.category]}. Pickup will be arranged within 3 days.`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.offerAccepted({ shelterName: p.shelterName, category: p.category, quantity: p.quantity }));
  });
  eventBus.on(EVENTS.OFFER_REJECTED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_REJECTED,
      title: 'Offer not accepted',
      message: `${p.shelterName} could not accept your ${LABEL[p.category]}: ${p.reason}`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.offerRejected({ shelterName: p.shelterName, category: p.category, reason: p.reason }));
  });
  eventBus.on(EVENTS.OFFER_CANCELLED, async (p) => {
    const toDonor = p.by !== 'DONOR';
    await notify([toDonor ? p.donorId : p.ngoUserId], {
      type: EVENTS.OFFER_CANCELLED,
      title: 'Donation offer cancelled',
      message: toDonor ? `${p.shelterName} cancelled your ${LABEL[p.category]} offer: ${p.reason}` : `A donor cancelled their ${LABEL[p.category]} offer: ${p.reason}`,
      link: toDonor ? '/donor/offers' : '/shelter/offers',
    });
  });
  const when = (d) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  eventBus.on(EVENTS.OFFER_SCHEDULED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_SCHEDULED,
      title: p.dropOff ? 'Drop-off time set' : 'Pickup time set',
      message: `${p.shelterName} set ${p.dropOff ? 'the drop-off' : 'the pickup'} for ${when(p.from)} – ${when(p.to)} (${LABEL[p.category]}).`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.pickupScheduled({ shelterName: p.shelterName, category: p.category, from: p.from, to: p.to, dropOff: p.dropOff }));
  });
  eventBus.on(EVENTS.OFFER_COLLECTOR_ASSIGNED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_COLLECTOR_ASSIGNED,
      title: 'Collector assigned',
      message: `${p.collectorName} will collect your ${LABEL[p.category]} for ${p.shelterName}. Open the offer to see your hand-over code.`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.collectorAssigned({ shelterName: p.shelterName, category: p.category, collectorName: p.collectorName }));
    if (p.volunteerId) {
      await notify([p.volunteerId], {
        type: EVENTS.OFFER_COLLECTOR_ASSIGNED,
        title: 'New pickup for an NGO',
        message: `${p.shelterName} asked you to collect ${LABEL[p.category]} from a donor.`,
        link: '/volunteer/pickups',
      });
    }
  });
  eventBus.on(EVENTS.OFFER_COLLECTED, async (p) => {
    await notify([p.donorId, p.ngoUserId], {
      type: EVENTS.OFFER_COLLECTED,
      title: 'Items collected',
      message: `The ${LABEL[p.category]} were collected from the donor for ${p.shelterName}.`,
      link: '/donor/offers',
    });
  });
  eventBus.on(EVENTS.OFFER_COMPLETED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_COMPLETED,
      title: 'Donation received',
      message: `${p.shelterName} confirmed receiving ${p.receivedQty} of your ${p.quantity} ${LABEL[p.category]}.${p.certificateNo ? ' Your certificate is ready.' : ''}`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.offerCompleted({ shelterName: p.shelterName, category: p.category, receivedQty: p.receivedQty, quantity: p.quantity, certificateNo: p.certificateNo }));
  });
  eventBus.on(EVENTS.OFFER_EXTENDED, async (p) => {
    await notify([p.by === 'DONOR' ? p.ngoUserId : p.donorId], {
      type: EVENTS.OFFER_EXTENDED,
      title: 'Collection window extended',
      message: `The collection window now ends ${when(p.windowEndsAt)}.`,
      link: p.by === 'DONOR' ? '/shelter/offers' : '/donor/offers',
    });
  });
  eventBus.on(EVENTS.OFFER_ACTION_REQUIRED, async (p) => {
    await notify([p.donorId], {
      type: EVENTS.OFFER_ACTION_REQUIRED,
      title: 'Your offer needs a decision',
      message: `The collection window for your ${LABEL[p.category]} to ${p.shelterName} ended. Choose what to do by ${when(p.decisionDueAt)}.`,
      link: '/donor/offers',
    });
    emailUser(p.donorId, tpl.offerActionRequired({ shelterName: p.shelterName, category: p.category, decisionDueAt: p.decisionDueAt }));
    await notify([p.ngoUserId], {
      type: EVENTS.OFFER_ACTION_REQUIRED,
      title: 'Collection window ended',
      message: `The ${LABEL[p.category]} offer was not handed over in time. The donor will decide what to do.`,
      link: '/shelter/offers',
    });
  });
  eventBus.on(EVENTS.OFFER_EXPIRED, async (p) => {
    await notify([p.donorId, p.ngoUserId], {
      type: EVENTS.OFFER_EXPIRED,
      title: 'Offer expired',
      message: `The ${LABEL[p.category]} offer to ${p.shelterName} expired without a decision. The reservation was released.`,
      link: '/donor/offers',
    });
  });
  // G3: trust
  eventBus.on(EVENTS.REVIEW_CREATED, async (p) => {
    await notify([p.ngoUserId], { type: EVENTS.REVIEW_CREATED, title: 'New review', message: `A donor rated your organisation ${p.rating} out of 5. You can reply once.`, link: '/shelter/offers' });
  });
  eventBus.on(EVENTS.DISPUTE_OPENED, async (p) => {
    await notify(await users.getAdminIds(), { type: EVENTS.DISPUTE_OPENED, title: 'Problem reported', message: `The ${p.role === 'DONOR' ? 'donor' : 'NGO'} reported a problem on a direct donation (${p.reason.toLowerCase().replace(/_/g, ' ')}).`, link: '/admin/trust' });
    await notify([p.otherUserId], { type: EVENTS.DISPUTE_OPENED, title: 'Problem reported on an offer', message: `The ${p.role === 'DONOR' ? 'donor' : 'NGO'} reported a problem. A BlanketRun admin will review it.`, link: p.role === 'DONOR' ? '/shelter/offers' : '/donor/offers' });
  });
  eventBus.on(EVENTS.DISPUTE_RESOLVED, async (p) => {
    await notify([p.donorId], { type: EVENTS.DISPUTE_RESOLVED, title: 'Report closed', message: `An admin closed the report (${p.outcome.toLowerCase()}): ${p.note}`, link: '/donor/offers' });
    await notify([p.ngoUserId], { type: EVENTS.DISPUTE_RESOLVED, title: 'Report closed', message: `An admin closed the report (${p.outcome.toLowerCase()}): ${p.note}`, link: '/shelter/offers' });
  });
  eventBus.on(EVENTS.DOCUMENT_UPLOADED, async (p) => {
    await notify(await users.getAdminIds(), { type: EVENTS.DOCUMENT_UPLOADED, title: 'Document to review', message: `${p.shelterName} uploaded a ${p.kind.toLowerCase().replace(/_/g, ' ')} document.`, link: '/admin/shelters' });
  });
  eventBus.on(EVENTS.DOCUMENT_REVIEWED, async (p) => {
    await notify([p.ngoUserId], { type: EVENTS.DOCUMENT_REVIEWED, title: `Document ${p.status.toLowerCase()}`, message: `Your ${p.kind.toLowerCase().replace(/_/g, ' ')} document was ${p.status.toLowerCase()}${p.note ? `: ${p.note}` : ''}.`, link: '/shelter/profile' });
    emailUser(p.ngoUserId, tpl.documentReviewed({ kind: p.kind, status: p.status, note: p.note }));
  });
  eventBus.on(EVENTS.OFFER_MESSAGE, async (p) => {
    for (const r of p.recipients) {
      await notify([r.userId], { type: EVENTS.OFFER_MESSAGE, title: 'New message', message: `${p.fromLabel} sent a message about a donation offer.`, link: r.link });
      emailUser(r.userId, tpl.offerMessage({ fromLabel: p.fromLabel }));
    }
  });
}

module.exports = { registerSubscribers };
