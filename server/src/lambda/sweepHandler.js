'use strict';
/**
 * Lambda handler: offer window sweep + pickup reminders.
 *
 * Triggered by EventBridge Scheduler every 5 minutes.
 * Can also be invoked locally: node src/lambda/sweepHandler.js
 *
 * Idempotency
 * ───────────
 * EventBridge Scheduler guarantees at-least-once delivery, so two
 * invocations can overlap within the same 5-minute window. Each
 * individual sweep operation already uses conditional MongoDB updates
 * (findOneAndUpdate with status checks), so double-processing an offer
 * is safe — the second run finds nothing to change and returns counts
 * of 0. No additional locking is required.
 *
 * Local fallback
 * ──────────────
 * server.js still runs setInterval when OFFER_SWEEP_SECONDS > 0 and
 * LAMBDA_TASK_ROOT is not set. Both paths call the same sweep() function.
 */

const { connectDB, disconnectDB } = require('../config/db');
const { sweepOfferWindows } = require('../modules/offers');
const logger = require('../lib/logger');

let dbConnected = false;

async function ensureDB() {
  if (dbConnected) return;
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is not set');
  await connectDB(uri);
  dbConnected = true;
}

/**
 * Lambda entry point.
 * EventBridge Scheduler passes a scheduled-event payload which we ignore —
 * the sweep is stateless and time-independent.
 */
exports.handler = async (event) => {
  const start = Date.now();
  logger.info({ msg: 'sweep:start', source: event?.source || 'unknown' });

  try {
    await ensureDB();
    const result = await sweepOfferWindows();
    const duration = Date.now() - start;
    logger.info({ msg: 'sweep:complete', ...result, durationMs: duration });
    return { statusCode: 200, body: JSON.stringify({ ...result, durationMs: duration }) };
  } catch (err) {
    logger.error({ msg: 'sweep:error', error: err.message });
    // Re-throw so Lambda marks the invocation as failed and EventBridge
    // Scheduler can retry according to its retry policy.
    throw err;
  }
};

// ── Local execution ─────────────────────────────────────────────────────────
if (require.main === module) {
  require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
  exports.handler({}).then((r) => {
    console.log('Result:', r);
    disconnectDB().then(() => process.exit(0));
  }).catch((err) => {
    console.error('Error:', err.message);
    disconnectDB().then(() => process.exit(1));
  });
}
