/**
 * EvidenceAgent - a tiny standalone service that SELLS source lookups over x402.
 *
 * The TruthAgent buys from it before answering, which makes up the agent's
 * on-chain input cost. NOTE: in the hackathon demo this service is run by the
 * same builder as the TruthAgent (separate process, separate payee account).
 * Point EVIDENCE_URL at any other x402 data seller to use a third party instead.
 *
 * Run: npm run evidence     (default port 3003)
 */
import express from 'express';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { paymentMiddleware } from '@x402/express';
import { createResourceServer, paidRoute, hederaNetworkId, facilitatorUrl } from '../services/x402.service.js';
import { lookupEvidence } from '../services/evidence.service.js';

dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '../.env') });

const PORT = process.env.EVIDENCE_PORT || 3003;
const PAY_TO = process.env.EVIDENCE_PAY_TO;
const PRICE_TINYBARS = Number(process.env.EVIDENCE_PRICE_TINYBARS || 200000); // 0.002 HBAR

if (!PAY_TO) {
  console.error('❌ Set EVIDENCE_PAY_TO (a Hedera account id that receives payment) in backend/.env');
  process.exit(1);
}

const app = express();

// Free, so other agents can discover what is for sale and at what price
app.get('/', (req, res) => {
  res.json({
    service: 'EvidenceAgent',
    description: 'Source lookups for claims, paid per request over x402 (HBAR)',
    endpoint: 'GET /evidence?claim=<text>',
    priceTinybars: PRICE_TINYBARS,
    payTo: PAY_TO,
    network: hederaNetworkId(),
    facilitator: facilitatorUrl()
  });
});

app.use(
  paymentMiddleware(
    { 'GET /evidence': paidRoute({ payTo: PAY_TO, tinybars: PRICE_TINYBARS, description: 'Source lookup for a claim' }) },
    createResourceServer()
  )
);

app.get('/evidence', async (req, res) => {
  const claim = String(req.query.claim || '').trim();
  if (!claim || claim.length > 500) {
    return res.status(400).json({ error: 'claim is required (max 500 chars)' });
  }
  try {
    const { sources } = await lookupEvidence(claim);
    // Nothing relevant found: respond 404 so the x402 middleware does NOT settle, i.e. the buyer is not charged
    if (sources.length === 0) {
      return res.status(404).json({ error: 'No relevant sources found for this claim', claim });
    }
    res.json({ claim, sources, provider: 'EvidenceAgent', priceTinybars: PRICE_TINYBARS });
  } catch (error) {
    // 5xx means the x402 middleware will not settle, so the buyer is not charged
    res.status(502).json({ error: 'Evidence source unavailable', message: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`🔎 EvidenceAgent on http://localhost:${PORT}  (${PRICE_TINYBARS} tinybars per lookup, payTo ${PAY_TO})`);
});
