'use strict';
/**
 * Phase 4 — logger + SNS alert tests (mocked).
 */
const logger = require('../src/lib/logger');

// SNS is disabled in tests via setupEnv.js (SNS_ALERT_TOPIC_ARN='')
describe('logger', () => {
  test('info/warn/error do not throw', () => {
    expect(() => logger.info({ msg: 'test_info', key: 'val' })).not.toThrow();
    expect(() => logger.warn({ msg: 'test_warn' })).not.toThrow();
    expect(() => logger.error({ msg: 'test_error', error: 'boom' })).not.toThrow();
  });

  test('error does not throw even with SNS mock returning error', async () => {
    const mc = { send: jest.fn(async () => { throw new Error('SNS down'); }) };
    logger._setSNSClient(mc);
    // Temporarily enable SNS
    const prev = process.env.SNS_ALERT_TOPIC_ARN;
    process.env.SNS_ALERT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123:test';
    expect(() => logger.error({ msg: 'test', error: 'oops' })).not.toThrow();
    // Give the async publishAlert a tick to complete
    await new Promise((r) => setTimeout(r, 20));
    process.env.SNS_ALERT_TOPIC_ARN = prev;
    logger._setSNSClient(null);
  });

  test('SNS PublishCommand contains subject and message when enabled', async () => {
    const mc = { send: jest.fn(async () => ({})) };
    logger._setSNSClient(mc);
    const prev = process.env.SNS_ALERT_TOPIC_ARN;
    process.env.SNS_ALERT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123:test';
    logger.error({ msg: 'db_error', error: 'connection refused' });
    await new Promise((r) => setTimeout(r, 20));
    expect(mc.send).toHaveBeenCalledTimes(1);
    const cmd = mc.send.mock.calls[0][0];
    expect(cmd.constructor.name).toBe('PublishCommand');
    expect(cmd.input.Subject).toContain('ERROR');
    expect(cmd.input.Message).toContain('db_error');
    // Sensitive keys must be redacted
    expect(cmd.input.Message).not.toContain('password');
    process.env.SNS_ALERT_TOPIC_ARN = prev;
    logger._setSNSClient(null);
  });

  test('sensitive fields are excluded from SNS message', async () => {
    const mc = { send: jest.fn(async () => ({})) };
    logger._setSNSClient(mc);
    const prev = process.env.SNS_ALERT_TOPIC_ARN;
    process.env.SNS_ALERT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123:test';
    logger.error({ msg: 'auth_fail', password: 'secret123', token: 'jwt.xxx', error: 'bad' });
    await new Promise((r) => setTimeout(r, 20));
    const body = JSON.parse(mc.send.mock.calls[0][0].input.Message);
    // Sensitive keys must be absent or redacted — never the raw value
    expect(body.password).not.toBe('secret123');
    expect(body.token).not.toBe('jwt.xxx');
    // Non-sensitive field must be present
    expect(body.error).toBe('bad');
    process.env.SNS_ALERT_TOPIC_ARN = prev;
    logger._setSNSClient(null);
  });
});
