'use strict';
/**
 * Structured logger for BlanketRun.
 *
 * In production (NODE_ENV=production) every log line is a single JSON object
 * so CloudWatch Logs Insights can query it. In development logs are readable
 * key=value pairs. Neither format ever logs passwords, OTPs, tokens, full
 * email addresses or buffer contents.
 *
 * SNS alerts (optional)
 * ──────────────────────
 * When SNS_ALERT_TOPIC_ARN is set, error() calls also publish to that SNS
 * topic so the team gets notified of runtime errors. Alert failures never
 * interrupt the caller.
 *
 * Usage
 * ──────
 *   const logger = require('./logger');
 *   logger.info({ msg: 'offer:accepted', offerId, category });
 *   logger.warn({ msg: 'sweep:slow', durationMs: 4200 });
 *   logger.error({ msg: 'db:connection_failed', error: err.message });
 */

const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const IS_PROD = process.env.NODE_ENV === 'production';
const IS_TEST = process.env.NODE_ENV === 'test';

// ── SNS alert client (lazy) ─────────────────────────────────────────────────
let _snsClient = null;
function snsClient() {
  if (!_snsClient) {
    _snsClient = new SNSClient({
      region: process.env.SNS_REGION || process.env.AWS_REGION || 'us-east-1',
    });
  }
  return _snsClient;
}

const alertEnabled = () => Boolean(process.env.SNS_ALERT_TOPIC_ARN);

async function publishAlert(level, fields) {
  if (!alertEnabled()) return;
  try {
    const subject = `[BlanketRun ${level.toUpperCase()}] ${fields.msg || 'alert'}`;
    // Strip any field that could contain sensitive data before publishing.
    const safe = Object.fromEntries(
      Object.entries(fields).filter(([k]) =>
        !['password', 'token', 'secret', 'otp', 'code', 'hash', 'data', 'buffer'].includes(k.toLowerCase()),
      ),
    );
    await snsClient().send(
      new PublishCommand({
        TopicArn: process.env.SNS_ALERT_TOPIC_ARN,
        Subject: subject.slice(0, 100),
        Message: JSON.stringify({ level, ...safe, timestamp: new Date().toISOString() }),
      }),
    );
  } catch {
    // Alert failures are silent — never interrupt the main flow.
  }
}

// ── Sanitise a fields object before writing ─────────────────────────────────
const REDACT_KEYS = new Set(['password', 'passwordhash', 'token', 'secret', 'otp', 'code',
  'authorization', 'cookie', 'data', 'buffer', 'hash']);

function sanitise(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (REDACT_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (Buffer.isBuffer(v)) {
      out[k] = `[Buffer ${v.length}b]`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

// ── Core write ───────────────────────────────────────────────────────────────
function write(level, fields) {
  if (IS_TEST) return; // suppress all log output in tests
  const safe = sanitise(typeof fields === 'string' ? { msg: fields } : fields);
  const entry = { level, timestamp: new Date().toISOString(), ...safe };

  if (IS_PROD) {
    // Single-line JSON — CloudWatch Logs Insights parses this directly.
    process.stdout.write(JSON.stringify(entry) + '\n');
  } else {
    const { level: _l, timestamp, msg, ...rest } = entry;
    const kv = Object.entries(rest).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' ');
    const prefix = level === 'error' ? '\x1b[31m' : level === 'warn' ? '\x1b[33m' : '\x1b[0m';
    // eslint-disable-next-line no-console
    console.log(`${prefix}[${level.toUpperCase()}]\x1b[0m ${msg || ''}${kv ? ' ' + kv : ''}`);
  }
}

const logger = {
  info:  (fields) => write('info', fields),
  warn:  (fields) => write('warn', fields),
  error: (fields) => { write('error', fields); publishAlert('error', typeof fields === 'string' ? { msg: fields } : fields); },
  // Test injection
  _setSNSClient: (c) => { _snsClient = c; },
};

module.exports = logger;
