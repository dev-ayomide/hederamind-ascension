/**
 * One-command client for paying the TruthAgent over x402. Hand this to other
 * teams' agents so they can buy a verification.
 *
 *   node scripts/agentClient.js "Water boils at 100C at sea level" [baseUrl]
 *
 * Env (backend/.env or exported):
 *   CLIENT_ACCOUNT_ID, CLIENT_PRIVATE_KEY   the payer (falls back to OPERATOR_*)
 *   HEDERA_NETWORK                          testnet (default) or mainnet
 *   AGENT_URL                               base URL (default: the live agent on Render)
 *   CLIENT_PRIVATE_KEY may be pasted exactly as portal.hedera.com shows it (0x... hex is fine)
 *
 * The payer needs HBAR; the facilitator pays the network fee.
 */
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { decodePaymentResponseHeader, decodePaymentRequiredHeader } from '@x402/core/http';
import { createPayingFetch } from '../services/agentWallet.service.js';

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '../.env') });

const claim = process.argv[2];
const baseUrl = (process.argv[3] || process.env.AGENT_URL || 'https://hederamind-ascension-api.onrender.com').replace(/\/$/, '');
const accountId = process.env.CLIENT_ACCOUNT_ID || process.env.OPERATOR_ID;
const privateKey = process.env.CLIENT_PRIVATE_KEY || process.env.OPERATOR_KEY;
const network = process.env.HEDERA_NETWORK || 'testnet';

if (!claim) {
  console.error('Usage: node scripts/agentClient.js "<claim>" [baseUrl]');
  process.exit(1);
}

const fetchWithPay = createPayingFetch({ accountId, privateKey, network: `hedera:${network}` });

console.log(`\n🤝 ${accountId} -> ${baseUrl}/api/x402/verify`);
console.log('   (the agent may take up to a minute to wake up on the first call)');

// Step 1: ask without paying, to show the agent's price (HTTP 402)
const probe = await fetch(`${baseUrl}/api/x402/verify`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ claim })
});
if (probe.status === 402) {
  const header = probe.headers.get('payment-required');
  const offer = header ? decodePaymentRequiredHeader(header).accepts?.[0] : null;
  if (offer) {
    console.log(`\n💬 HTTP 402 Payment Required`);
    console.log(`   price: ${Number(offer.amount) / 1e8} HBAR  ->  pay to agent account ${offer.payTo}`);
    console.log(`   network: ${offer.network}, fees sponsored by facilitator ${offer.extra?.feePayer || ''}`);
    console.log(`\n✍️  Signing the payment and retrying...`);
  }
} else if (probe.status === 503) {
  console.log('\n⏸️  The agent is paused by its balance policy:', (await probe.json().catch(() => ({}))).reason || '');
  process.exit(1);
}

// Step 2: pay and get the answer
const response = await fetchWithPay(`${baseUrl}/api/x402/verify`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ claim })
});

const body = await response.json().catch(() => null);
console.log(`HTTP ${response.status}`);
console.log(JSON.stringify(body, null, 2));

const receiptHeader = response.headers.get('payment-response');
if (receiptHeader) {
  const receipt = decodePaymentResponseHeader(receiptHeader);
  console.log(`\n💸 Paid. Settlement tx: ${receipt.transaction}`);
  console.log(`🔗 https://hashscan.io/${network}/transaction/${encodeURIComponent(receipt.transaction)}`);
}
