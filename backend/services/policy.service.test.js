import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { PolicyEngine, policyConfigFromEnv } from './policy.service.js';

mock.method(console, 'log', () => {});

const HBAR = 100_000_000;
const NOW = Date.parse('2026-12-03T12:00:00Z');
const config = { ...policyConfigFromEnv({}), floorTinybars: 5 * HBAR, lowTinybars: 20 * HBAR };

function engine({ balance = 100 * HBAR, entries = [], cfg = {}, published = [] } = {}) {
  const state = { balance };
  const e = new PolicyEngine({
    ledger: { entries },
    getBalance: async () => {
      if (state.balance instanceof Error) throw state.balance;
      return state.balance;
    },
    config: { ...config, ...cfg },
    publish: async (p) => { published.push(p); },
    now: () => NOW
  });
  return { e, state, published };
}

const call = (i, evidence, inference) => [
  { type: 'revenue', category: 'x402_claim', amountTinybars: 1_000_000, ts: new Date(NOW - 1000 * (i + 1)).toISOString() },
  { type: 'cost', category: 'evidence', amountTinybars: evidence, ts: new Date(NOW - 1000 * (i + 1)).toISOString() },
  { type: 'cost', category: 'inference_estimate', amountTinybars: inference, ts: new Date(NOW - 1000 * (i + 1)).toISOString() }
];
const calls = (n, evidence, inference) => Array.from({ length: n }, (_, i) => call(i, evidence, inference)).flat();

test('healthy balance and default costs keep the starting price', async () => {
  const { e } = engine();
  const d = await e.evaluate();
  assert.equal(d.mode, 'normal');
  assert.equal(d.priceTinybars, 1_000_000);
  assert.equal(d.changed, false);
  assert.equal(e.shouldBuyEvidence(), true);
});

test('rising costs raise the price, limited to one step', async () => {
  // unit cost 1.2M at 60% margin targets 3M, but one step is capped at +25%
  const { e, published } = engine({ entries: calls(5, 600_000, 600_000) });
  const d = await e.evaluate();
  assert.equal(d.priceTinybars, 1_250_000);
  assert.equal(d.changed, true);
  assert.equal(published[0].kind, 'policy');
  assert.equal(published[0].previousPriceTinybars, 1_000_000);

  const d2 = await e.evaluate();
  assert.equal(d2.priceTinybars, 1_560_000); // 1.25M * 1.25 rounded to 10k
});

test('falling costs lower the price but never below the minimum', async () => {
  const { e } = engine({ entries: calls(5, 20_000, 20_000), cfg: { initialPriceTinybars: 1_000_000 } });
  let d;
  for (let i = 0; i < 6; i++) d = await e.evaluate();
  assert.equal(d.priceTinybars, 500_000);
});

test('low balance goes frugal: no paid evidence, and cost basis drops', async () => {
  const { e } = engine({ balance: 10 * HBAR, entries: calls(5, 400_000, 100_000) });
  const d = await e.evaluate();
  assert.equal(d.mode, 'frugal');
  assert.equal(e.shouldBuyEvidence(), false);
  assert.equal(e.isPaused(), false);
  assert.equal(d.unitCostTinybars, 100_000); // evidence excluded
  assert.match(d.reason, /skipping paid evidence/);
});

test('balance below the floor pauses, and recovery resumes', async () => {
  const { e, state, published } = engine({ balance: 2 * HBAR });
  assert.equal((await e.evaluate()).mode, 'paused');
  assert.equal(e.isPaused(), true);

  state.balance = 50 * HBAR;
  const d = await e.evaluate();
  assert.equal(d.mode, 'normal');
  assert.match(d.reason, /recovered/);
  assert.deepEqual(published.map((p) => p.mode), ['paused', 'normal']);
});

test('a failed balance lookup keeps the previous mode', async () => {
  const { e, state } = engine({ balance: 2 * HBAR });
  await e.evaluate();
  state.balance = new Error('mirror down');
  const d = await e.evaluate();
  assert.equal(d.mode, 'paused');
  assert.match(d.reason, /balance unavailable/);
});

test('high demand nudges the price up', async () => {
  const { e } = engine({ entries: calls(25, 200_000, 200_000), cfg: { demandThreshold: 20 } });
  const d = await e.evaluate();
  assert.equal(d.priceTinybars, 1_100_000);
  assert.match(d.reason, /high demand/);
});

test('snapshot exposes state, config and recent decisions', async () => {
  const { e } = engine({ balance: 2 * HBAR });
  await e.evaluate();
  const s = e.snapshot();
  assert.equal(s.mode, 'paused');
  assert.equal(s.recentDecisions.length, 1);
  assert.ok(s.config.floorTinybars);
});
