import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { marketplaceController } from './controllers/marketplace.controller.js';
import { ledgerController } from './controllers/ledger.controller.js';
import { ledgerService } from '../services/ledger.service.js';
import { mirrorNodeService } from '../services/mirrorNode.service.js';
import { hederaService } from '../services/hedera.service.js';
import { aiService } from '../services/ai.service.js';
import { agentRegistryService } from '../services/agentRegistry.service.js';

// Controllers log with emoji; keep test output ASCII.
mock.method(console, 'log', () => {});
mock.method(console, 'error', () => {});

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

const BUYER = '0.0.1234';
const TREASURY = '0.0.5555';
const TX = '0.0.1234@1700000000.000000001';
const body = () => ({ claim: 'Water boils at 100C at sea level', buyerAccountId: BUYER, transactionId: TX });

beforeEach(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mkt-test-'));
  ledgerService.filePath = path.join(dir, 'ledger.jsonl');
  ledgerService.entries = [];
  ledgerService.keys = new Set();
  ledgerService.topicId = null;
  ledgerService.internalAccounts = new Set([TREASURY]);

  hederaService.operatorId = TREASURY;
  process.env.PAYMENT_ACCOUNT_ID = TREASURY;
  delete process.env.PAYMENT_VERIFICATION;
  agentRegistryService.isEnabled = () => false;
  // Stop the flow right after payment handling so no storage/badge code runs
  aiService.verifyClaim = async () => { throw new Error('stop-after-payment'); };
});

test('rejects an unverified payment with 402 and books nothing', async () => {
  let asked;
  mirrorNodeService.verifyHbarPayment = async (args) => { asked = args; return { ok: false, reason: 'not_found' }; };

  const res = mockRes();
  await marketplaceController.buyClaim({ body: body() }, res);

  assert.equal(res.statusCode, 402);
  assert.equal(res.body.reason, 'not_found');
  assert.equal(ledgerService.entries.length, 0);
  assert.deepEqual(asked, { txId: TX, toAccountId: TREASURY, minTinybars: 1_000_000, expectedFrom: BUYER });
});

test('mirror node outage returns 503, not a free purchase', async () => {
  mirrorNodeService.verifyHbarPayment = async () => ({ ok: false, reason: 'mirror_unavailable' });
  const res = mockRes();
  await marketplaceController.buyClaim({ body: body() }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(ledgerService.entries.length, 0);
});

test('a verified payment is booked as revenue before the claim is processed', async () => {
  mirrorNodeService.verifyHbarPayment = async () => ({ ok: true, payer: BUYER, amountTinybars: 1_000_000 });
  const res = mockRes();
  await marketplaceController.buyClaim({ body: body() }, res);

  assert.equal(res.statusCode, 500); // stopped by the stubbed AI call, after payment handling
  assert.equal(ledgerService.entries.length, 1);
  const [entry] = ledgerService.entries;
  assert.equal(entry.type, 'revenue');
  assert.equal(entry.txId, TX);
  assert.equal(entry.counterparty, BUYER);
  assert.equal(entry.amountTinybars, 1_000_000);
  assert.equal(entry.external, true);
});

test('replaying the same payment is rejected with 409', async () => {
  mirrorNodeService.verifyHbarPayment = async () => ({ ok: true, payer: BUYER, amountTinybars: 1_000_000 });
  await marketplaceController.buyClaim({ body: body() }, mockRes());

  const res = mockRes();
  await marketplaceController.buyClaim({ body: body() }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(ledgerService.entries.length, 1);
});

test('PAYMENT_VERIFICATION=off skips the mirror node (local demos)', async () => {
  process.env.PAYMENT_VERIFICATION = 'off';
  mirrorNodeService.verifyHbarPayment = async () => { throw new Error('should not be called'); };
  const res = mockRes();
  await marketplaceController.buyClaim({ body: body() }, res);
  assert.equal(res.statusCode, 500);
  assert.equal(ledgerService.entries.length, 1);
});

test('ledger endpoints expose entries and summary with HashScan links', async () => {
  await ledgerService.recordRevenue({ txId: TX, counterparty: BUYER, amountTinybars: 1_000_000 });
  await ledgerService.recordCost({ txId: 'c1', counterparty: '0.0.9', amountTinybars: 200_000, category: 'evidence' });

  let res = mockRes();
  await ledgerController.getSummary({}, res);
  assert.equal(res.body.summary.netTinybars, 800_000);

  res = mockRes();
  await ledgerController.getEntries({ query: { type: 'revenue' } }, res);
  assert.equal(res.body.total, 1);
  assert.match(res.body.entries[0].hashscanUrl, /^https:\/\/hashscan\.io\/testnet\/transaction\//);

  res = mockRes();
  await ledgerController.getEntries({ query: { type: 'bogus' } }, res);
  assert.equal(res.statusCode, 400);
});
