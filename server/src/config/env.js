'use strict';
// Loads and validates environment variables. The app refuses to start if
// required secrets are missing or too weak.
require('dotenv').config({ quiet: true });
const { z } = require('zod');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  CLIENT_URL: z.string().min(1).default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  QR_SECRET: z.string().min(32, 'QR_SECRET must be at least 32 characters'),
  QR_TOKEN_TTL_HOURS: z.coerce.number().positive().default(24),
  DELIVERY_OTP_TTL_MINUTES: z.coerce.number().int().positive().default(120),
  WEATHER_MODE: z.enum(['live', 'off']).default('live'),
  // IANA time zone used to group analytics by day.
  // A shared location older than this is shown as "last seen", never as live.
  TRACKING_STALE_SECONDS: z.coerce.number().int().min(20).max(3600).default(90),
  // How often the API checks direct-offer collection windows (0 = never; tests call the sweep directly).
  OFFER_SWEEP_SECONDS: z.coerce.number().int().min(0).max(86400).default(300),
  // true: donors only see and offer to NGOs an admin verified. false (default for now):
  // every NGO that registered is listed, unverified ones clearly marked; admin-declined NGOs stay hidden.
  NGO_VERIFICATION_REQUIRED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  ANALYTICS_TZ: z.string().min(1).default('Asia/Kolkata'),
  SEED_DEFAULT_PASSWORD: z.string().optional(),
  COLLECTION_CENTRE_NAME: z.string().default('BlanketRun Collection Centre'),
  COLLECTION_CENTRE_LAT: z.coerce.number().min(-90).max(90).default(28.6139),
  COLLECTION_CENTRE_LNG: z.coerce.number().min(-180).max(180).default(77.209),
  // ── AWS S3 (optional) ──────────────────────────────────────────────────
  // When S3_BUCKET is set, offer photos and shelter documents are stored in S3.
  // When absent, files fall back to MongoDB binary storage (default for local dev).
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  // How long (seconds) a pre-signed GET URL is valid. Default 1 hour.
  S3_URL_TTL_SECONDS: z.coerce.number().int().positive().optional(),
  // ── AWS SES (optional) ─────────────────────────────────────────────────
  // Transactional emails for key donation events.
  // Must be a SES-verified sender address. Leave blank for local dev.
  SES_FROM_EMAIL: z.string().email().optional().or(z.literal('')),
  SES_REGION: z.string().optional(),
  // ── AWS SNS alerts (optional) ───────────────────────────────────────────
  // When set, unhandled server errors are published to this SNS topic.
  SNS_ALERT_TOPIC_ARN: z.string().optional(),
  SNS_REGION: z.string().optional(),
  // ── Amazon Bedrock (optional) ───────────────────────────────────────────
  // Set BEDROCK_ENABLED=true to use Nova Lite for need parsing.
  // Falls back to rule-based parser automatically on any error.
  BEDROCK_ENABLED: z.enum(['true', 'false']).default('false'),
  BEDROCK_MODEL_ID: z.string().optional(),
  BEDROCK_REGION: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${lines.join('\n')}\nSee server/.env.example`);
  process.exit(1);
}

if (parsed.data.JWT_SECRET === parsed.data.QR_SECRET) {
  // eslint-disable-next-line no-console
  console.error('JWT_SECRET and QR_SECRET must be different values.');
  process.exit(1);
}

module.exports = Object.freeze(parsed.data);
