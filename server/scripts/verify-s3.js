'use strict';
/**
 * Live S3 verification script.
 * Runs outside Jest — uses real AWS credentials via kiro-project profile.
 * Tests: upload → presign → HTTP fetch → delete → confirm gone.
 * Run: node scripts/verify-s3.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const https = require('https');
const http = require('http');
const s3 = require('../src/lib/s3');

// Minimal 1×1 red pixel JPEG (valid magic bytes, real JFIF structure)
const DUMMY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U' +
  'HRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgN' +
  'DRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy' +
  'MjL/wAARCAABAAEDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAABgUE/8QAIRAAAg' +
  'IBBQEAAAAAAAAAAAAAAQIDBAUSITFBUf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEA' +
  'AAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwABpQAUUAH//Z',
  'base64',
);

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

async function run() {
  const PASS = '✅';
  const FAIL = '❌';

  console.log('\n── BlanketRun S3 Live Verification ──────────────────────');
  console.log(`Bucket : ${s3.BUCKET()}`);
  console.log(`Region : ${s3.REGION()}`);
  console.log(`Enabled: ${s3.enabled()}`);

  if (!s3.enabled()) {
    console.error(`\n${FAIL}  S3_BUCKET is not set. Check .env.`);
    process.exit(1);
  }

  const KEY = `verify/dummy-${Date.now()}.jpg`;
  let passed = 0;
  let failed = 0;

  // ── 1. Upload ────────────────────────────────────────────────────────────
  process.stdout.write('\n[1] Upload dummy JPEG ... ');
  const uploadedKey = await s3.upload(KEY, DUMMY_JPEG, 'image/jpeg');
  if (uploadedKey === KEY) {
    console.log(`${PASS}  key: ${KEY}`);
    passed++;
  } else {
    console.log(`${FAIL}  upload returned: ${uploadedKey}`);
    failed++;
    process.exit(1); // no point continuing without an object
  }

  // ── 2. exists() ──────────────────────────────────────────────────────────
  process.stdout.write('[2] HeadObject (exists) ... ');
  const found = await s3.exists(KEY);
  if (found) {
    console.log(`${PASS}  object confirmed in S3`);
    passed++;
  } else {
    console.log(`${FAIL}  HeadObject returned false`);
    failed++;
  }

  // ── 3. Pre-signed URL ────────────────────────────────────────────────────
  process.stdout.write('[3] Generate pre-signed GET URL ... ');
  const url = await s3.presign(KEY);
  if (url && url.startsWith('https://')) {
    console.log(`${PASS}  URL generated (${url.length} chars)`);
    passed++;
  } else {
    console.log(`${FAIL}  presign returned: ${url}`);
    failed++;
  }

  // ── 4. Fetch via pre-signed URL ──────────────────────────────────────────
  if (url) {
    process.stdout.write('[4] Fetch object via pre-signed URL ... ');
    try {
      const { status, body } = await fetchUrl(url);
      if (status === 200 && body.length > 0) {
        // Verify JPEG magic bytes in what we got back
        const isJpeg = body[0] === 0xff && body[1] === 0xd8;
        console.log(`${isJpeg ? PASS : FAIL}  HTTP ${status}, ${body.length} bytes, JPEG magic: ${isJpeg}`);
        isJpeg ? passed++ : failed++;
      } else {
        console.log(`${FAIL}  HTTP ${status}`);
        failed++;
      }
    } catch (err) {
      console.log(`${FAIL}  fetch error: ${err.message}`);
      failed++;
    }
  }

  // ── 5. Delete ────────────────────────────────────────────────────────────
  process.stdout.write('[5] Delete object ... ');
  await s3.remove(KEY);
  const stillExists = await s3.exists(KEY);
  if (!stillExists) {
    console.log(`${PASS}  object deleted and confirmed gone`);
    passed++;
  } else {
    console.log(`${FAIL}  object still present after delete`);
    failed++;
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────');
  console.log(`Result: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log('✅  S3 integration is fully operational.\n');
  } else {
    console.log('❌  One or more checks failed — see above.\n');
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('\n❌  Unexpected error:', err.message);
  process.exit(1);
});
