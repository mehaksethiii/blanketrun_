'use strict';
const env = require('./config/env');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { sweepOfferWindows } = require('./modules/offers');
const logger = require('./lib/logger');

async function start() {
  try {
    await connectDB(env.MONGO_URI);
    logger.info({ msg: 'db:connected' });
  } catch (err) {
    logger.error({ msg: 'db:connection_failed', error: err.message });
    process.exit(1);
  }

  const server = app.listen(env.PORT, () => {
    logger.info({ msg: 'server:listening', port: env.PORT });
  });

  // Direct offers: move missed collection windows to "action required" and expire undecided ones.
  // Disabled when LAMBDA_TASK_ROOT is set — the Lambda sweepHandler takes over in that environment.
  let sweepTimer = null;
  if (env.OFFER_SWEEP_SECONDS > 0 && !process.env.LAMBDA_TASK_ROOT) {
    const runSweep = () =>
      sweepOfferWindows().catch((err) => {
        // eslint-disable-next-line no-console
        console.error('Offer window check failed:', err.message);
      });
    runSweep();
    sweepTimer = setInterval(runSweep, env.OFFER_SWEEP_SECONDS * 1000);
    sweepTimer.unref();
  }

  const shutdown = (signal) => {
    if (sweepTimer) clearInterval(sweepTimer);
    // eslint-disable-next-line no-console
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
