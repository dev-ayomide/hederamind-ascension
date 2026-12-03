/**
 * Agent wallet - lets the agent PAY for things over x402.
 *
 * `payingFetch` first reads the price from a plain 402 response, enforces a
 * spending cap and a payee allowlist, and only then pays. Returned alongside
 * the response are the requirements (payee, amount) and the settlement receipt,
 * so the caller can book the cost against real on-chain facts.
 */
import { decodePaymentRequiredHeader, decodePaymentResponseHeader } from '@x402/core/http';
import { wrapFetchWithPaymentFromConfig } from '@x402/fetch';
import { createClientHederaSigner, PrivateKey } from '@x402/hedera';
import { ExactHederaScheme } from '@x402/hedera/exact/client';
import { hederaNetworkId } from './x402.service.js';

/**
 * maxTinybars: per-payment cap enforced inside the x402 client itself (in addition
 * to the cap check in paidGet). Native HBAR is not a default asset, so it must be
 * allowed explicitly.
 */
/**
 * Parse a private key in the formats people actually have:
 * - DER-encoded (ECDSA or ED25519), as stored in .env
 * - raw ECDSA hex, with or without 0x, exactly as portal.hedera.com shows it
 */
export function parsePrivateKey(key) {
  const k = String(key || '').trim().replace(/^["']|["']$/g, '');
  const hex = k.replace(/^0x/i, '');
  if (/^[0-9a-fA-F]{64}$/.test(hex)) return PrivateKey.fromStringECDSA(hex);
  return PrivateKey.fromString(k);
}

export function createPayingFetch({ accountId, privateKey, network = hederaNetworkId(), maxTinybars, baseFetch = globalThis.fetch }) {
  if (!accountId || !privateKey) throw new Error('accountId and privateKey are required to pay over x402');
  const signer = createClientHederaSigner(accountId, parsePrivateKey(privateKey), { network });
  return wrapFetchWithPaymentFromConfig(baseFetch, {
    schemes: [{ network: 'hedera:*', client: new ExactHederaScheme(signer) }],
    spendControls: {
      allowedAssets: [
        { network, asset: '0.0.0', ...(maxTinybars != null ? { maxAmountPerPayment: String(maxTinybars) } : {}) }
      ]
    }
  });
}

export class PaymentRefused extends Error {
  constructor(reason, detail = {}) {
    super(`Payment refused: ${reason}`);
    this.reason = reason;
    this.detail = detail;
  }
}

/**
 * GET a paid resource.
 * options: maxTinybars (cap), allowedPayTo (array, optional allowlist), payingFetch, baseFetch
 * Returns { response, body, requirements, receipt } where receipt = { transaction, payer, network } | null.
 */
export async function paidGet(url, { maxTinybars, allowedPayTo, payingFetch, baseFetch = globalThis.fetch } = {}) {
  const probe = await baseFetch(url);
  if (probe.status !== 402) {
    // free resource or error: return as is
    return { response: probe, body: await safeJson(probe), requirements: null, receipt: null };
  }

  const header = probe.headers.get('payment-required');
  const required = header ? decodePaymentRequiredHeader(header) : await safeJson(probe);
  const requirements = required?.accepts?.find((a) => a.scheme === 'exact' && String(a.network).startsWith('hedera:') && a.asset === '0.0.0');
  if (!requirements) throw new PaymentRefused('no_hbar_exact_option', { required });

  const amount = Number(requirements.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new PaymentRefused('bad_amount', { requirements });
  if (maxTinybars != null && amount > maxTinybars) throw new PaymentRefused('over_budget', { amount, maxTinybars });
  if (allowedPayTo?.length && !allowedPayTo.includes(requirements.payTo)) {
    throw new PaymentRefused('payee_not_allowed', { payTo: requirements.payTo });
  }

  const response = await payingFetch(url);
  const receiptHeader = response.headers.get('payment-response');
  const receipt = receiptHeader ? decodePaymentResponseHeader(receiptHeader) : null;
  return { response, body: await safeJson(response), requirements, receipt };
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
