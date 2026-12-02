import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateInferenceTinybars } from './inferenceCost.js';

test('estimates tinybars from tokens, prices and HBAR/USD', () => {
  // (400*0.15 + 200*0.60) / 1e6 = $0.00018 ; / $0.10 = 0.0018 HBAR = 180,000 tinybars
  const t = estimateInferenceTinybars({ promptTokens: 400, completionTokens: 200 }, {});
  assert.equal(t, 180000);
});

test('respects env overrides and never returns less than 1 tinybar', () => {
  const env = { GROQ_PRICE_IN_PER_M: '1', GROQ_PRICE_OUT_PER_M: '2', HBAR_USD: '0.5' };
  assert.equal(estimateInferenceTinybars({ promptTokens: 1_000_000, completionTokens: 0 }, env), 200_000_000);
  assert.equal(estimateInferenceTinybars({}, {}), 1);
  assert.throws(() => estimateInferenceTinybars({ promptTokens: 1 }, { HBAR_USD: '0' }), /HBAR_USD/);
});
