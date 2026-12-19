'use strict';
// Test-only configuration, set before any app module loads.
// MONGO_URI is a placeholder: tests/helpers/db.js connects to an in-memory replica set.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://placeholder-set-by-tests';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789abcdefghijklmnop';
process.env.QR_SECRET = 'test-qr-secret-0123456789abcdefghijklmnopq';
process.env.WEATHER_MODE = 'off';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.SEED_DEFAULT_PASSWORD = 'Seed-test-password-123';

// Most suites check the strict rule; offers-open.test.js overrides this to 'false' (the current default).
process.env.NGO_VERIFICATION_REQUIRED = 'true';

// S3 is disabled in the test suite — the s3.test.js file covers S3 behaviour
// with mocked AWS clients. All other tests use MongoDB storage so they remain
// deterministic and require no AWS credentials.
// Set to empty string (not delete) so dotenv cannot re-inject it from .env.
process.env.S3_BUCKET = '';
process.env.S3_REGION = '';

// SES is disabled in the test suite — ses.test.js covers it with mocked clients.
process.env.SES_FROM_EMAIL = '';
process.env.SES_REGION = '';

// SNS alerts disabled in tests.
process.env.SNS_ALERT_TOPIC_ARN = '';

// Bedrock disabled in tests — bedrock.test.js covers it with mocked clients.
process.env.BEDROCK_ENABLED = 'false';
