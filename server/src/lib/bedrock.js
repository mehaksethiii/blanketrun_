'use strict';
/**
 * Amazon Bedrock Nova integration for BlanketRun.
 *
 * Used for: AI-assisted need parsing (Hinglish/English free-text → structured need).
 * Model: amazon.nova-lite-v1:0  (fastest, cheapest Nova model; well within Free Tier limits)
 *
 * Fallback: if Bedrock is disabled or returns an error, the existing rule-based
 * parser in needs/parser.js is used. The shelter always reviews the draft before
 * saving, so AI errors are never silently accepted.
 *
 * Enabled only when BEDROCK_ENABLED=true. Never enabled in tests.
 */

const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');

const MODEL_ID = process.env.BEDROCK_MODEL_ID || 'amazon.nova-lite-v1:0';
const REGION   = process.env.BEDROCK_REGION || process.env.AWS_REGION || 'us-east-1';

const enabled = () => process.env.BEDROCK_ENABLED === 'true';

let _client = null;
function client() {
  if (!_client) _client = new BedrockRuntimeClient({ region: REGION });
  return _client;
}

const CATEGORIES = ['BLANKET', 'JACKET', 'SWEATER', 'CAP_GLOVES'];
const URGENCIES  = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

const SYSTEM_PROMPT = `You are a donation need parser for a winter clothing platform in India.
Extract clothing needs from a shelter admin's free-text message (English or Hinglish).
Return ONLY valid JSON matching this schema — no markdown, no explanation:
{
  "items": [
    { "category": "<BLANKET|JACKET|SWEATER|CAP_GLOVES>", "quantityNeeded": <integer>, "urgency": "<LOW|MEDIUM|HIGH|CRITICAL>" }
  ],
  "urgency": "<overall urgency>",
  "confidence": <0.0-1.0>,
  "unparsed": ["<tokens that could not be mapped>"]
}
Rules:
- Only use the four category values listed above.
- If quantity is unclear, omit the item or set quantityNeeded to null.
- confidence reflects how certain you are of the extraction (1.0 = fully explicit).
- unparsed contains fragments you could not map to a category or quantity.`;

/**
 * Parse a need message using Bedrock Nova.
 * Returns the same shape as the rule-based parser, or null on failure.
 *
 * @param {string} text
 * @returns {Promise<object|null>}
 */
async function parseWithBedrock(text) {
  if (!enabled()) return null;
  try {
    const body = {
      messages: [
        { role: 'user', content: [{ text: `Parse this need message: "${text}"` }] },
      ],
      system: [{ text: SYSTEM_PROMPT }],
      inferenceConfig: { maxNewTokens: 300, temperature: 0.1 },
    };

    const cmd = new InvokeModelCommand({
      modelId: MODEL_ID,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(body),
    });

    const response = await client().send(cmd);
    const raw = JSON.parse(Buffer.from(response.body).toString('utf-8'));

    // Nova response shape: output.message.content[0].text
    const text_out = raw?.output?.message?.content?.[0]?.text || '';
    // Strip any accidental markdown fences
    const jsonStr = text_out.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(jsonStr);

    // Validate and sanitise the response
    if (!Array.isArray(parsed.items)) return null;
    const items = parsed.items
      .filter((i) => CATEGORIES.includes(i.category) && Number.isInteger(i.quantityNeeded) && i.quantityNeeded > 0)
      .map((i) => ({
        category: i.category,
        quantityNeeded: Math.min(i.quantityNeeded, 10000),
        urgency: URGENCIES.includes(i.urgency) ? i.urgency : (parsed.urgency || 'MEDIUM'),
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.8,
      }));

    return {
      items,
      urgency: URGENCIES.includes(parsed.urgency) ? parsed.urgency : 'MEDIUM',
      confidence: typeof parsed.confidence === 'number' ? Math.min(1, Math.max(0, parsed.confidence)) : 0.8,
      unparsed: Array.isArray(parsed.unparsed) ? parsed.unparsed : [],
      source: 'bedrock',
    };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[bedrock] parseWithBedrock failed: %s', err.message);
    return null; // rule-based fallback applies
  }
}

module.exports = {
  enabled,
  parseWithBedrock,
  MODEL_ID: () => MODEL_ID,
  _setClient: (c) => { _client = c; },
};
