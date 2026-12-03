import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http';
import { paidGet, PaymentRefused } from './agentWallet.service.js';

mock.method(console, 'log', () => {});

const requirement = (over = {}) => ({
  scheme: 'exact', network: 'hedera:testnet', amount: '200000', asset: '0.0.0',
  payTo: '0.0.6495497', maxTimeoutSeconds: 120, extra: { feePayer: '0.0.7162784' }, ...over
});

const resp402 = (accepts) => ({
  status: 402,
  ok: false,
  headers: { get: (n) => (n === 'payment-required' ? encodePaymentRequiredHeader({ x402Version: 2, error: 'Payment required', resource: { url: 'u' }, accepts }) : null) },
  json: async () => ({})
});

test('refuses prices above the cap without paying', async () => {
  let paid = false;
  const baseFetch = async () => resp402([requirement({ amount: '900000' })]);
  await assert.rejects(
    paidGet('http://x', { maxTinybars: 500000, baseFetch, payingFetch: async () => { paid = true; } }),
    (e) => e instanceof PaymentRefused && e.reason === 'over_budget'
  );
  assert.equal(paid, false);
});

test('refuses payees that are not allowlisted and non-HBAR-only offers', async () => {
  const baseFetch = async () => resp402([requirement()]);
  await assert.rejects(
    paidGet('http://x', { maxTinybars: 500000, allowedPayTo: ['0.0.1'], baseFetch, payingFetch: async () => {} }),
    (e) => e.reason === 'payee_not_allowed'
  );
  const tokenOnly = async () => resp402([requirement({ asset: '0.0.6001' })]);
  await assert.rejects(
    paidGet('http://x', { baseFetch: tokenOnly, payingFetch: async () => {} }),
    (e) => e.reason === 'no_hbar_exact_option'
  );
});

test('pays within budget and returns requirements and the settlement receipt', async () => {
  const receipt = { success: true, transaction: '0.0.7162784@1.1', network: 'hedera:testnet', payer: '0.0.11658254' };
  const baseFetch = async () => resp402([requirement()]);
  const payingFetch = async () => ({
    status: 200,
    ok: true,
    headers: { get: (n) => (n === 'payment-response' ? encodePaymentResponseHeader(receipt) : null) },
    json: async () => ({ sources: [{ title: 'Water' }] })
  });
  const r = await paidGet('http://x', { maxTinybars: 500000, allowedPayTo: ['0.0.6495497'], baseFetch, payingFetch });
  assert.equal(r.response.status, 200);
  assert.equal(r.requirements.amount, '200000');
  assert.equal(r.receipt.transaction, '0.0.7162784@1.1');
  assert.equal(r.body.sources.length, 1);
});

test('free resources pass straight through', async () => {
  const baseFetch = async () => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => ({ hello: 1 }) });
  const r = await paidGet('http://x', { baseFetch, payingFetch: async () => { throw new Error('should not pay'); } });
  assert.equal(r.receipt, null);
  assert.deepEqual(r.body, { hello: 1 });
});

test('parsePrivateKey accepts portal hex (with or without 0x) and DER keys', async () => {
  const { parsePrivateKey } = await import('./agentWallet.service.js');
  const { PrivateKey } = await import('@x402/hedera');
  const ecdsa = PrivateKey.generateECDSA();
  const raw = ecdsa.toStringRaw();
  const pub = ecdsa.publicKey.toStringRaw();
  assert.equal(parsePrivateKey(`0x${raw}`).publicKey.toStringRaw(), pub);
  assert.equal(parsePrivateKey(raw).publicKey.toStringRaw(), pub);
  assert.equal(parsePrivateKey(` "${ecdsa.toStringDer()}" `).publicKey.toStringRaw(), pub);
  const ed = PrivateKey.generateED25519();
  assert.equal(parsePrivateKey(ed.toStringDer()).publicKey.toStringRaw(), ed.publicKey.toStringRaw());
});
