import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { LedgerService } from './ledger.service.js';

// The service logs with emoji; keep test output ASCII (Node's test runner can
// mis-parse split multi-byte output from child processes).
mock.method(console, 'log', () => {});
mock.method(console, 'error', () => {});

async function tmpFile() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ledger-test-'));
  return path.join(dir, 'ledger.jsonl');
}

function makeLedger(overrides = {}) {
  const published = [];
  const publisher = async (payload, topicId) => {
    published.push({ payload, topicId });
    return { transactionId: `0.0.9@1.${published.length}` };
  };
  return { published, build: async (extra = {}) => {
    const ledger = new LedgerService({
      filePath: await tmpFile(),
      topicId: '0.0.500',
      internalAccounts: ['0.0.1'],
      publisher,
      ...overrides,
      ...extra
    });
    await ledger.initialize();
    return ledger;
  } };
}

test('records revenue, publishes to HCS and flags internal accounts', async () => {
  const { published, build } = makeLedger();
  const ledger = await build();

  const a = await ledger.recordRevenue({ txId: '0.0.7@1.1', counterparty: '0.0.77', amountTinybars: 1_000_000, memo: 'claim' });
  const b = await ledger.recordRevenue({ txId: '0.0.7@2.2', counterparty: '0.0.1', amountTinybars: 1_000_000 });

  assert.equal(a.entry.external, true);
  assert.equal(b.entry.external, false);
  assert.equal(a.entry.hcs.transactionId, '0.0.9@1.1');
  assert.equal(published.length, 2);
  assert.equal(published[0].topicId, '0.0.500');
  assert.equal(published[0].payload.kind, 'ledger');
  assert.equal(published[0].payload.txId, '0.0.7@1.1');
});

test('deduplicates by type and txId, including concurrent calls', async () => {
  const { published, build } = makeLedger();
  const ledger = await build();
  const args = { txId: '0.0.7@3.3', counterparty: '0.0.77', amountTinybars: 500 };

  const results = await Promise.all([ledger.recordRevenue(args), ledger.recordRevenue(args), ledger.recordRevenue(args)]);
  assert.equal(results.filter((r) => !r.duplicate).length, 1);
  assert.equal(ledger.entries.length, 1);
  assert.equal(published.length, 1);
  assert.equal(ledger.has('revenue', '0.0.7@3.3'), true);

  // same tx id as a different type is a different entry
  const cost = await ledger.recordCost({ txId: '0.0.7@3.3', counterparty: '0.0.88', amountTinybars: 100, category: 'evidence' });
  assert.equal(cost.duplicate, false);
});

test('rejects invalid input', async () => {
  const { build } = makeLedger();
  const ledger = await build();
  await assert.rejects(ledger.recordRevenue({ txId: 'x', amountTinybars: 0 }), /positive integer/);
  await assert.rejects(ledger.recordRevenue({ txId: 'x', amountTinybars: 1.5 }), /positive integer/);
  await assert.rejects(ledger.recordRevenue({ amountTinybars: 5 }), /txId is required/);
  await assert.rejects(ledger.record({ type: 'gift', txId: 'x', amountTinybars: 5 }), /Invalid ledger type/);
});

test('summary separates external revenue and computes margin', async () => {
  const { build } = makeLedger();
  const ledger = await build();
  await ledger.recordRevenue({ txId: 't1', counterparty: '0.0.77', amountTinybars: 1_000_000 });
  await ledger.recordRevenue({ txId: 't2', counterparty: '0.0.78', amountTinybars: 1_000_000 });
  await ledger.recordRevenue({ txId: 't3', counterparty: '0.0.1', amountTinybars: 1_000_000 }); // internal
  await ledger.recordCost({ txId: 'c1', counterparty: '0.0.88', amountTinybars: 500_000, category: 'evidence' });

  const s = ledger.getSummary();
  assert.equal(s.revenueTinybars, 3_000_000);
  assert.equal(s.externalRevenueTinybars, 2_000_000);
  assert.equal(s.costTinybars, 500_000);
  assert.equal(s.netTinybars, 2_500_000);
  assert.equal(s.externalNetTinybars, 1_500_000);
  assert.equal(s.marginPct, 83.3);
  assert.equal(s.externalMarginPct, 75);
  assert.equal(s.uniqueExternalPayers, 2);
  assert.equal(s.revenueHbar, 0.03);
});

test('persists to disk and reloads', async () => {
  const { build } = makeLedger();
  const file = await tmpFile();
  const first = await build({ filePath: file });
  await first.recordRevenue({ txId: 'p1', counterparty: '0.0.77', amountTinybars: 42 });

  const second = await build({ filePath: file });
  assert.equal(second.entries.length, 1);
  assert.equal(second.entries[0].txId, 'p1');
  const dup = await second.recordRevenue({ txId: 'p1', counterparty: '0.0.77', amountTinybars: 42 });
  assert.equal(dup.duplicate, true);
});

test('keeps the entry and retries when HCS publishing fails', async () => {
  let fail = true;
  const publisher = async () => {
    if (fail) throw new Error('network down');
    return { transactionId: 'ok-tx' };
  };
  const { build } = makeLedger();
  const ledger = await build({ publisher });

  const { entry } = await ledger.recordRevenue({ txId: 'f1', counterparty: '0.0.77', amountTinybars: 10 });
  assert.match(entry.hcs.error, /network down/);

  fail = false;
  assert.equal(await ledger.publishPending(), 1);
  assert.equal(entry.hcs.transactionId, 'ok-tx');
  assert.equal(await ledger.publishPending(), 0);
});

test('rebuilds missing entries from the HCS topic', async () => {
  const { build } = makeLedger();
  const topicPayload = (o) => ({
    sequenceNumber: o.seq,
    consensusTimestamp: `${o.seq}.0`,
    payload: {
      v: 1, kind: 'ledger', id: `id${o.seq}`, type: 'revenue', txId: o.txId, counterparty: '0.0.77',
      amountTinybars: 100, category: 'sale', memo: '', ts: `2026-12-0${o.seq}T00:00:00.000Z`, external: true
    }
  });
  const mirror = {
    getTopicMessages: async () => [
      topicPayload({ seq: 1, txId: 'r1' }),
      topicPayload({ seq: 2, txId: 'r2' }),
      { sequenceNumber: 3, consensusTimestamp: '3.0', payload: { kind: 'other' } },
      { sequenceNumber: 4, consensusTimestamp: '4.0', payload: { v: 1, kind: 'ledger', type: 'revenue', txId: 'bad', amountTinybars: -5, ts: 'x' } }
    ]
  };
  const ledger = await build({ mirror });
  assert.deepEqual(ledger.entries.map((e) => e.txId), ['r1', 'r2']);
  assert.equal(ledger.entries[0].hcs.sequenceNumber, 1);

  // idempotent
  assert.equal(await ledger.rehydrateFromTopic(), 0);
});

test('getEntries filters, orders newest first and paginates', async () => {
  const { build } = makeLedger();
  const ledger = await build();
  await ledger.recordRevenue({ txId: 'a', counterparty: '0.0.77', amountTinybars: 1 });
  await ledger.recordRevenue({ txId: 'b', counterparty: '0.0.1', amountTinybars: 1 });
  await ledger.recordCost({ txId: 'c', counterparty: '0.0.88', amountTinybars: 1 });

  assert.deepEqual(ledger.getEntries().entries.map((e) => e.txId), ['c', 'b', 'a']);
  assert.equal(ledger.getEntries({ type: 'revenue' }).total, 2);
  assert.equal(ledger.getEntries({ externalOnly: true, type: 'revenue' }).total, 1);
  assert.deepEqual(ledger.getEntries({ limit: 1, offset: 1 }).entries.map((e) => e.txId), ['b']);
});

test('off-chain costs are flagged and split out in the summary', async () => {
  const { build } = makeLedger();
  const ledger = await build();
  await ledger.recordRevenue({ txId: 'r', counterparty: '0.0.77', amountTinybars: 1_000_000 });
  await ledger.recordCost({ txId: 'c1', counterparty: '0.0.88', amountTinybars: 200_000, category: 'evidence' });
  const { entry } = await ledger.recordCost({ txId: 'groq:1', counterparty: 'groq', amountTinybars: 180_000, category: 'inference_estimate', offchain: true });

  assert.equal(entry.offchain, true);
  const s = ledger.getSummary();
  assert.equal(s.costTinybars, 380_000);
  assert.equal(s.onchainCostTinybars, 200_000);
  assert.equal(s.offchainCostTinybars, 180_000);
  assert.equal(s.netTinybars, 620_000);
});

test('HCS publishing is serialised so simultaneous entries cannot collide', async () => {
  let active = 0;
  let maxActive = 0;
  const publisher = async () => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return { transactionId: 'tx' };
  };
  const { build } = makeLedger();
  const ledger = await build({ publisher });

  await Promise.all([
    ledger.recordCost({ txId: 'a', counterparty: '0.0.8', amountTinybars: 1 }),
    ledger.recordCost({ txId: 'b', counterparty: 'groq', amountTinybars: 1, offchain: true }),
    ledger.recordRevenue({ txId: 'c', counterparty: '0.0.77', amountTinybars: 1 })
  ]);
  assert.equal(maxActive, 1);
  assert.ok(ledger.entries.every((e) => e.hcs?.transactionId === 'tx'));
});
