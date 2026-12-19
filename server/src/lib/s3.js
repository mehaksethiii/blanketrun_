'use strict';
/**
 * S3 storage layer for BlanketRun.
 *
 * Enabled only when S3_BUCKET is set in the environment. When disabled every
 * function is a safe no-op so local development (no AWS credentials) works
 * without any changes to calling code.
 *
 * Design decisions
 * ─────────────────
 * - Block Public Access stays on. Files are served via pre-signed GET URLs
 *   (default TTL 1 hour, configurable via S3_URL_TTL_SECONDS).
 * - Keys are namespaced: `offers/photos/<offerId>/<photoId>.<ext>`
 *   and `shelters/documents/<shelterId>/<docId>.<ext>` so IAM resource
 *   conditions can lock each path to the right role if needed later.
 * - On upload failure we log the error and return null so the caller can
 *   fall back to MongoDB storage — no request is ever broken by S3.
 * - We never store credentials in code. The SDK picks up the `kiro-project`
 *   AWS CLI profile (AWS_PROFILE env var or the default credential chain).
 */

const { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { GetObjectCommand } = require('@aws-sdk/client-s3');

// ── configuration ──────────────────────────────────────────────────────────
const REGION = process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1';
const URL_TTL = parseInt(process.env.S3_URL_TTL_SECONDS || '3600', 10);

/** True when S3 is configured and should be used. Reads env at call-time so
 *  tests can inject S3_BUCKET without reloading the module. */
const enabled = () => Boolean(process.env.S3_BUCKET);

// ── client (lazy – not instantiated unless S3 is enabled) ─────────────────
let _client = null;
function client() {
  if (!_client) {
    _client = new S3Client({ region: REGION });
  }
  return _client;
}

// ── MIME → extension map ───────────────────────────────────────────────────
const EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function extFor(mime) {
  return EXT[mime] || 'bin';
}

// ── key builders ───────────────────────────────────────────────────────────
/**
 * Key for an offer photo.
 * @param {string} offerId   Mongoose ObjectId string
 * @param {string} photoId   Mongoose ObjectId string
 * @param {string} mime      MIME type
 */
function offerPhotoKey(offerId, photoId, mime) {
  return `offers/photos/${offerId}/${photoId}.${extFor(mime)}`;
}

/**
 * Key for a shelter verification document.
 * @param {string} shelterId Mongoose ObjectId string
 * @param {string} docId     Mongoose ObjectId string
 * @param {string} mime      MIME type
 */
function shelterDocKey(shelterId, docId, mime) {
  return `shelters/documents/${shelterId}/${docId}.${extFor(mime)}`;
}

// ── core operations ────────────────────────────────────────────────────────

/**
 * Upload a Buffer to S3.
 * Returns the S3 key on success, null on failure (caller falls back to MongoDB).
 *
 * @param {string} key    Full S3 object key
 * @param {Buffer} body   File bytes
 * @param {string} mime   Content-Type
 * @returns {Promise<string|null>}
 */
async function upload(key, body, mime) {
  if (!enabled()) return null;
  try {
    await client().send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: mime,
      }),
    );
    return key;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[s3] upload failed for key %s: %s', key, err.message);
    return null;
  }
}

/**
 * Generate a time-limited pre-signed GET URL.
 * Returns null when S3 is disabled or the key is absent.
 *
 * @param {string|null} key
 * @returns {Promise<string|null>}
 */
async function presign(key) {
  if (!enabled() || !key) return null;
  try {
    return await getSignedUrl(
      client(),
      new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }),
      { expiresIn: URL_TTL },
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[s3] presign failed for key %s: %s', key, err.message);
    return null;
  }
}

/**
 * Delete an object from S3 (best-effort; never throws).
 * Used to clean up orphaned objects when a MongoDB save fails after upload.
 *
 * @param {string|null} key
 */
async function remove(key) {
  if (!enabled() || !key) return;
  try {
    await client().send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[s3] delete failed for key %s: %s', key, err.message);
  }
}

async function exists(key) {
  if (!enabled() || !key) return false;
  try {
    await client().send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  enabled,
  upload,
  presign,
  remove,
  exists,
  offerPhotoKey,
  shelterDocKey,
  BUCKET: () => process.env.S3_BUCKET || '',
  REGION: () => REGION,
  // Exposed for unit tests to inject a mock client
  _setClient: (c) => { _client = c; },
};
