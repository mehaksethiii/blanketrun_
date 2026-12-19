'use strict';
/**
 * SES email layer for BlanketRun.
 *
 * Enabled only when SES_FROM_EMAIL is set. When disabled every call is a
 * silent no-op — local dev and teammates without AWS credentials are unaffected.
 *
 * Rules
 * ──────
 * - Email failures NEVER throw or interrupt the calling workflow.
 * - We never log email body content, OTPs, tokens or personal data.
 * - In Sandbox mode both sender and recipient must be SES-verified addresses.
 * - Credentials come from the AWS_PROFILE / instance role — never hardcoded.
 */

const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');

const REGION = process.env.SES_REGION || process.env.AWS_REGION || 'us-east-1';

const enabled = () => Boolean(process.env.SES_FROM_EMAIL);

let _client = null;
function client() {
  if (!_client) _client = new SESClient({ region: REGION });
  return _client;
}

/**
 * Send a transactional email.
 * Returns true on success, false on any failure.
 *
 * @param {object} opts
 * @param {string|string[]} opts.to        Recipient(s)
 * @param {string}          opts.subject
 * @param {string}          opts.text      Plain-text body (required)
 * @param {string}          [opts.html]    HTML body (optional)
 */
async function send({ to, subject, text, html }) {
  if (!enabled()) return false;

  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return false;

  try {
    await client().send(
      new SendEmailCommand({
        Source: process.env.SES_FROM_EMAIL,
        Destination: { ToAddresses: recipients },
        Message: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: text, Charset: 'UTF-8' },
            ...(html ? { Html: { Data: html, Charset: 'UTF-8' } } : {}),
          },
        },
      }),
    );
    return true;
  } catch (err) {
    // Log the error type and code only — never log email addresses or body content.
    // eslint-disable-next-line no-console
    console.error('[ses] send failed (%s): %s', err.name, err.message);
    return false;
  }
}

module.exports = {
  enabled,
  send,
  REGION: () => REGION,
  // Test injection
  _setClient: (c) => { _client = c; },
};
