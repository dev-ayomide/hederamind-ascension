import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MirrorNodeService, toMirrorTxId } from './mirrorNode.service.js';

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const handler = routes[path];
    const value = typeof handler === 'function' ? handler(calls.length) : handler;
    if (value === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => value };
  };
  impl.calls = calls;
  return impl;
}

const SDK_ID = '0.0.1001@1700000000.123456789';
const MIRROR_ID = '0.0.1001-1700000000-123456789';

const successTx = (transfers) => ({
  transactions: [{ result: 'SUCCESS', consensus_timestamp: '1700000001.000000000', transfers }]
});

test('toMirrorTxId converts and validates ids', () => {
  assert.equal(toMirrorTxId(SDK_ID), MIRROR_ID);
  assert.equal(toMirrorTxId('0.0.1001@1700000000.5'), '0.0.1001-1700000000-000000005');
  assert.equal(toMirrorTxId(MIRROR_ID), MIRROR_ID);
  assert.equal(toMirrorTxId('nonsense'), null);
  assert.equal(toMirrorTxId(undefined), null);
});

test('verifyHbarPayment accepts a valid payment and finds the payer', async () => {
  const fetchImpl = fakeFetch({
    [`/api/v1/transactions/${MIRROR_ID}`]: successTx([
      { account: '0.0.1001', amount: -1_000_100 },
      { account: '0.0.2000', amount: 1_000_000 },
      { account: '0.0.3', amount: 100 }
    ])
  });
  const svc = new MirrorNodeService({ network: 'testnet', fetchImpl, retries: 0 });
  const r = await svc.verifyHbarPayment({ txId: SDK_ID, toAccountId: '0.0.2000', minTinybars: 1_000_000 });
  assert.equal(r.ok, true);
  assert.equal(r.payer, '0.0.1001');
  assert.equal(r.amountTinybars, 1_000_000);
});

test('verifyHbarPayment rejects underpayment, wrong recipient and wrong payer', async () => {
  const fetchImpl = fakeFetch({
    [`/api/v1/transactions/${MIRROR_ID}`]: successTx([
      { account: '0.0.1001', amount: -500_100 },
      { account: '0.0.2000', amount: 500_000 },
      { account: '0.0.3', amount: 100 }
    ])
  });
  const svc = new MirrorNodeService({ network: 'testnet', fetchImpl, retries: 0 });

  const low = await svc.verifyHbarPayment({ txId: SDK_ID, toAccountId: '0.0.2000', minTinybars: 1_000_000 });
  assert.deepEqual([low.ok, low.reason], [false, 'insufficient_amount']);

  const wrongTo = await svc.verifyHbarPayment({ txId: SDK_ID, toAccountId: '0.0.9999', minTinybars: 1 });
  assert.deepEqual([wrongTo.ok, wrongTo.reason], [false, 'insufficient_amount']);

  const wrongFrom = await svc.verifyHbarPayment({
    txId: SDK_ID, toAccountId: '0.0.2000', minTinybars: 1, expectedFrom: '0.0.7777'
  });
  assert.deepEqual([wrongFrom.ok, wrongFrom.reason], [false, 'payer_mismatch']);
});

test('verifyHbarPayment rejects failed and unknown transactions', async () => {
  const failed = fakeFetch({
    [`/api/v1/transactions/${MIRROR_ID}`]: {
      transactions: [{ result: 'INSUFFICIENT_PAYER_BALANCE', transfers: [] }]
    }
  });
  let svc = new MirrorNodeService({ network: 'testnet', fetchImpl: failed, retries: 0 });
  let r = await svc.verifyHbarPayment({ txId: SDK_ID, toAccountId: '0.0.2000', minTinybars: 1 });
  assert.deepEqual([r.ok, r.reason], [false, 'tx_INSUFFICIENT_PAYER_BALANCE']);

  svc = new MirrorNodeService({ network: 'testnet', fetchImpl: fakeFetch({}), retries: 0 });
  r = await svc.verifyHbarPayment({ txId: SDK_ID, toAccountId: '0.0.2000', minTinybars: 1 });
  assert.deepEqual([r.ok, r.reason], [false, 'not_found']);

  r = await svc.verifyHbarPayment({ txId: 'garbage', toAccountId: '0.0.2000', minTinybars: 1 });
  assert.deepEqual([r.ok, r.reason], [false, 'not_found']);
});

test('getTransaction retries while the mirror node catches up', async () => {
  const path = `/api/v1/transactions/${MIRROR_ID}`;
  const fetchImpl = fakeFetch({
    [path]: (n) => (n < 3 ? undefined : successTx([{ account: '0.0.1001', amount: -1 }]))
  });
  const svc = new MirrorNodeService({ network: 'testnet', fetchImpl, retries: 4, retryDelayMs: 1 });
  const tx = await svc.getTransaction(SDK_ID);
  assert.equal(tx.result, 'SUCCESS');
  assert.equal(fetchImpl.calls.length, 3);
});

test('getTopicMessages decodes JSON, skips junk and follows pagination', async () => {
  const enc = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64');
  const first = '/api/v1/topics/0.0.5/messages?limit=100&order=asc';
  const fetchImpl = fakeFetch({
    [first]: {
      messages: [
        { sequence_number: 1, consensus_timestamp: '1.0', message: enc({ a: 1 }) },
        { sequence_number: 2, consensus_timestamp: '2.0', message: enc('not json') }
      ],
      links: { next: '/api/v1/topics/0.0.5/messages?sequencenumber=gt:2&limit=100&order=asc' }
    },
    '/api/v1/topics/0.0.5/messages?sequencenumber=gt:2&limit=100&order=asc': {
      messages: [{ sequence_number: 3, consensus_timestamp: '3.0', message: enc({ b: 2 }) }],
      links: { next: null }
    }
  });
  const svc = new MirrorNodeService({ network: 'testnet', fetchImpl });
  const msgs = await svc.getTopicMessages('0.0.5');
  assert.deepEqual(msgs.map((m) => m.payload), [{ a: 1 }, { b: 2 }]);
  assert.deepEqual(msgs.map((m) => m.sequenceNumber), [1, 3]);
});
