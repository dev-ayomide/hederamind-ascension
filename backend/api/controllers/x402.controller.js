import { aiService } from '../../services/ai.service.js';
import { ledgerService } from '../../services/ledger.service.js';
import { mirrorNodeService } from '../../services/mirrorNode.service.js';
import { evidenceBuyer } from '../../services/evidenceBuyer.service.js';
import { formatEvidenceForPrompt } from '../../services/evidence.service.js';
import { estimateInferenceTinybars } from '../../services/inferenceCost.js';
import { hederaNetworkId, facilitatorUrl } from '../../services/x402.service.js';
import { policyEngine } from '../../services/policy.instance.js';

// The price is set by the policy engine (starts at X402_PRICE_TINYBARS, default 0.01 HBAR)
export const x402Config = () => ({
  payTo: process.env.AGENT_ACCOUNT_ID,
  priceTinybars: policyEngine.getPrice()
});

/**
 * Called after the facilitator settles a payment to the agent. Books the
 * revenue from on-chain facts (payer and amount come from the Mirror Node).
 * Runs in the background so the paying client is not kept waiting for the
 * mirror node to catch up.
 */
export function onX402Settled(result) {
  const { payTo, priceTinybars } = x402Config();
  (async () => {
    if (!result?.success || !result.transaction) return;
    const check = await mirrorNodeService
      .verifyHbarPayment({ txId: result.transaction, toAccountId: payTo, minTinybars: 1 })
      .catch(() => ({ ok: false }));

    await ledgerService.recordRevenue({
      txId: result.transaction,
      counterparty: check.ok ? check.payer : result.payer || 'unknown',
      amountTinybars: check.ok ? check.amountTinybars : priceTinybars,
      category: 'x402_claim',
      memo: check.ok ? 'x402 paid verification' : 'x402 paid verification (amount not yet confirmed on mirror node)'
    });
  })().catch((error) => console.error('⚠️  Failed to book x402 revenue:', error.message));
}

export const x402Controller = {
  /**
   * GET /api/x402/info  (free) - what is for sale, so other agents can discover it
   */
  info(req, res) {
    const { payTo, priceTinybars } = x402Config();
    res.json({
      service: 'Hedera Mind: Ascension TruthAgent',
      description: 'Verifies a factual claim, grounded in purchased sources. Paid per request over x402 in HBAR.',
      endpoint: 'POST /api/x402/verify  { "claim": "..." }',
      priceTinybars,
      priceHbar: priceTinybars / 100_000_000,
      payTo,
      network: hederaNetworkId(),
      facilitator: facilitatorUrl(),
      ledger: '/api/ledger/summary'
    });
  },

  /**
   * POST /api/x402/verify  (paid). The x402 middleware has already verified the
   * payment; it settles only if this handler responds with a non-error status,
   * so an AI failure below never charges the caller.
   */
  async verify(req, res) {
    const claim = String(req.body?.claim || '').trim();
    if (!claim || claim.length > 500) {
      return res.status(400).json({ error: 'Invalid request', message: 'claim is required (max 500 chars)' });
    }

    // 1. Input cost: buy sources (on-chain, over x402)
    const evidence = await evidenceBuyer.buy(claim);

    // 2. Inference (never a mock on the paid path)
    let result;
    try {
      result = await aiService.verifyClaim(claim, {
        evidence: formatEvidenceForPrompt(evidence.sources),
        allowMockFallback: false
      });
    } catch (error) {
      return res.status(502).json({ error: 'Verification unavailable', message: error.message });
    }

    // 3. Book the inference cost as an off-chain ESTIMATE
    if (result.usage) {
      const tinybars = estimateInferenceTinybars(result.usage);
      await ledgerService
        .recordCost({
          txId: `inference:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`,
          counterparty: 'groq',
          amountTinybars: tinybars,
          category: 'inference_estimate',
          memo: `${result.usage.model} ${result.usage.promptTokens}+${result.usage.completionTokens} tokens (estimate)`,
          offchain: true
        })
        .catch((error) => console.error('⚠️  Failed to book inference cost:', error.message));
    }

    res.json({
      success: true,
      claim,
      verdict: result.verdict,
      confidence: result.confidence,
      reasoning: result.reasoning,
      verifier: result.verifier,
      sources: evidence.sources,
      evidencePurchase: evidence.cost
        ? { txId: evidence.cost.txId, amountTinybars: evidence.cost.amountTinybars }
        : { skipped: evidence.skipped || null }
    });
  }
};
