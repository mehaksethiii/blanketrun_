'use strict';
/**
 * Plain-text email templates for BlanketRun transactional events.
 *
 * Rules
 * ──────
 * - Plain text only (no HTML needed for MVP / Sandbox demo).
 * - No OTPs, tokens or passwords ever appear in email bodies.
 * - Each function returns { subject, text }.
 * - Keep copy short and actionable.
 */

const APP = 'BlanketRun';
const BASE_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const link = (path) => `${BASE_URL}${path}`;
const when = (d) => {
  try {
    return new Date(d).toLocaleString('en-IN', {
      timeZone: process.env.ANALYTICS_TZ || 'Asia/Kolkata',
      day: 'numeric', month: 'short',
      hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return String(d);
  }
};

// ── 1. Offer accepted ────────────────────────────────────────────────────────
function offerAccepted({ shelterName, category, quantity }) {
  return {
    subject: `${APP}: Your offer was accepted by ${shelterName}`,
    text: `Hi,

${shelterName} has accepted your offer of ${quantity} ${category.toLowerCase()}(s).

They will arrange pickup within 3 days. You can track this in the app:
${link('/donor/offers')}

— The ${APP} team`,
  };
}

// ── 2. Offer rejected ────────────────────────────────────────────────────────
function offerRejected({ shelterName, category, reason }) {
  return {
    subject: `${APP}: Update on your donation offer`,
    text: `Hi,

${shelterName} was unable to accept your ${category.toLowerCase()} offer at this time.
Reason: ${reason || 'No reason provided.'}

You can offer these items to another nearby NGO:
${link('/donor/find-ngos')}

— The ${APP} team`,
  };
}

// ── 3. Collector assigned ────────────────────────────────────────────────────
function collectorAssigned({ shelterName, category, collectorName }) {
  return {
    subject: `${APP}: A collector has been assigned for your donation`,
    text: `Hi,

${shelterName} has assigned ${collectorName} to collect your ${category.toLowerCase()}(s).

Open the offer in the app to see your hand-over code. Share it only after physically handing over the items:
${link('/donor/offers')}

— The ${APP} team`,
  };
}

// ── 4. Pickup scheduled ──────────────────────────────────────────────────────
function pickupScheduled({ shelterName, category, from, to, dropOff }) {
  const type = dropOff ? 'drop-off' : 'pickup';
  return {
    subject: `${APP}: ${dropOff ? 'Drop-off' : 'Pickup'} scheduled for your ${category.toLowerCase()}`,
    text: `Hi,

${shelterName} has set a ${type} window for your ${category.toLowerCase()}(s):
${when(from)} – ${when(to)}

View details in the app:
${link('/donor/offers')}

— The ${APP} team`,
  };
}

// ── 5. Donation completed ────────────────────────────────────────────────────
function offerCompleted({ shelterName, category, receivedQty, quantity, certificateNo }) {
  const discrepancy = receivedQty < quantity
    ? `\nNote: ${receivedQty} of ${quantity} item(s) were confirmed received.`
    : '';
  const certLine = certificateNo
    ? `\nYour donation certificate (${certificateNo}) is ready to download:\n${link('/donor/offers')}`
    : '';
  return {
    subject: `${APP}: Donation confirmed — thank you!`,
    text: `Hi,

${shelterName} has confirmed receiving your ${category.toLowerCase()}(s).${discrepancy}${certLine}

Thank you for your contribution.${certificateNo ? ' You can download and share your certificate from the app.' : ''}

— The ${APP} team`,
  };
}

// ── 6. Action required (missed window) ──────────────────────────────────────
function offerActionRequired({ shelterName, category, decisionDueAt }) {
  return {
    subject: `${APP}: Action needed on your donation offer`,
    text: `Hi,

The collection window for your ${category.toLowerCase()}(s) to ${shelterName} ended without a handover.

Please log in and choose what to do by ${when(decisionDueAt)}. If no decision is made, the offer will expire automatically:
${link('/donor/offers')}

— The ${APP} team`,
  };
}

// ── 7. Document reviewed ─────────────────────────────────────────────────────
function documentReviewed({ kind, status, note }) {
  const kindLabel = kind.toLowerCase().replace(/_/g, ' ');
  const statusLabel = status.toLowerCase();
  return {
    subject: `${APP}: Your ${kindLabel} document was ${statusLabel}`,
    text: `Hi,

A ${APP} admin has reviewed your ${kindLabel} document: ${statusLabel.toUpperCase()}.${note ? `\nNote: ${note}` : ''}

View your shelter profile:
${link('/shelter/profile')}

— The ${APP} team`,
  };
}

// ── 8. New message on an offer ───────────────────────────────────────────────
function offerMessage({ fromLabel }) {
  return {
    subject: `${APP}: New message on your donation offer`,
    text: `Hi,

${fromLabel} sent a message about a donation offer.

Reply in the app:
${link('/donor/offers')}

— The ${APP} team`,
  };
}

module.exports = {
  offerAccepted,
  offerRejected,
  collectorAssigned,
  pickupScheduled,
  offerCompleted,
  offerActionRequired,
  documentReviewed,
  offerMessage,
};
