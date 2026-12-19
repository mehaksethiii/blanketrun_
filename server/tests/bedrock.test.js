'use strict';
/**
 * Phase 5 — Bedrock Nova parser tests (mocked).
 */
const bedrock = require('../src/lib/bedrock');

// Bedrock is disabled in tests via setupEnv.js (BEDROCK_ENABLED='false')
function mockBedrockClient(responseBody) {
  const encoded = Buffer.from(JSON.stringify(responseBody));
  return { send: jest.fn(async () => ({ body: encoded })) };
}

describe('bedrock module', () => {
  describe('when BEDROCK_ENABLED is false', () => {
    test('enabled() returns false', () => {
      expect(bedrock.enabled()).toBe(false);
    });

    test('parseWithBedrock returns null without calling AWS', async () => {
      const mc = mockBedrockClient({});
      bedrock._setClient(mc);
      const result = await bedrock.parseWithBedrock('need 50 blankets urgent');
      expect(result).toBeNull();
      expect(mc.send).not.toHaveBeenCalled();
    });
  });

  describe('when BEDROCK_ENABLED is true', () => {
    beforeEach(() => { process.env.BEDROCK_ENABLED = 'true'; });
    afterEach(() => { process.env.BEDROCK_ENABLED = 'false'; bedrock._setClient(null); });

    test('enabled() returns true', () => {
      expect(bedrock.enabled()).toBe(true);
    });

    test('parseWithBedrock parses a valid Nova response', async () => {
      const novaResponse = {
        output: {
          message: {
            content: [{
              text: JSON.stringify({
                items: [{ category: 'BLANKET', quantityNeeded: 40, urgency: 'HIGH' }],
                urgency: 'HIGH',
                confidence: 0.95,
                unparsed: [],
              }),
            }],
          },
        },
      };
      bedrock._setClient(mockBedrockClient(novaResponse));
      const result = await bedrock.parseWithBedrock('humein 40 kambal chahiye urgent');
      expect(result).not.toBeNull();
      expect(result.items).toHaveLength(1);
      expect(result.items[0].category).toBe('BLANKET');
      expect(result.items[0].quantityNeeded).toBe(40);
      expect(result.confidence).toBe(0.95);
      expect(result.source).toBe('bedrock');
    });

    test('filters out invalid categories from Nova response', async () => {
      const novaResponse = {
        output: {
          message: {
            content: [{
              text: JSON.stringify({
                items: [
                  { category: 'BLANKET', quantityNeeded: 10, urgency: 'MEDIUM' },
                  { category: 'SHOES', quantityNeeded: 5, urgency: 'LOW' }, // invalid
                ],
                urgency: 'MEDIUM', confidence: 0.8, unparsed: [],
              }),
            }],
          },
        },
      };
      bedrock._setClient(mockBedrockClient(novaResponse));
      const result = await bedrock.parseWithBedrock('10 blankets and 5 shoes');
      expect(result.items).toHaveLength(1);
      expect(result.items[0].category).toBe('BLANKET');
    });

    test('returns null on AWS error (rule-based fallback applies)', async () => {
      bedrock._setClient({ send: jest.fn(async () => { throw new Error('ThrottlingException'); }) });
      const result = await bedrock.parseWithBedrock('50 jackets');
      expect(result).toBeNull();
    });

    test('returns null on malformed JSON in response', async () => {
      const badResponse = {
        output: { message: { content: [{ text: 'not json at all' }] } },
      };
      bedrock._setClient(mockBedrockClient(badResponse));
      const result = await bedrock.parseWithBedrock('50 jackets');
      expect(result).toBeNull();
    });

    test('caps quantityNeeded at 10000', async () => {
      const novaResponse = {
        output: {
          message: {
            content: [{
              text: JSON.stringify({
                items: [{ category: 'JACKET', quantityNeeded: 999999, urgency: 'MEDIUM' }],
                urgency: 'MEDIUM', confidence: 0.9, unparsed: [],
              }),
            }],
          },
        },
      };
      bedrock._setClient(mockBedrockClient(novaResponse));
      const result = await bedrock.parseWithBedrock('a million jackets');
      expect(result.items[0].quantityNeeded).toBe(10000);
    });
  });
});

// Integration: parseNeedMessage falls back to rule-based when Bedrock is off
describe('needs.service parseNeedMessage fallback', () => {
  test('returns rule-based result with source=rules when Bedrock disabled', async () => {
    // Reset module to pick up BEDROCK_ENABLED=false from setupEnv
    jest.resetModules();
    const { parseNeedMessage } = require('../src/modules/needs/needs.service');
    const result = await parseNeedMessage('humein 40 kambal chahiye urgent');
    expect(result.source).toBe('rules');
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items[0].category).toBe('BLANKET');
  });
});
