/**
 * Evidence buyer - the agent's on-chain INPUT COST.
 *
 * Before answering a paid request the TruthAgent buys source material over x402.
 * Guardrails: a per-purchase cap and an optional payee allowlist. The cost is
 * booked in the ledger using what the Mirror Node says the payee actually
 * received, not what anyone claimed.
 */
import { createPayingFetch, paidGet, PaymentRefused } from './agentWallet.service.js';
import { ledgerService } from './ledger.service.js';
import { mirrorNodeService } from './mirrorNode.service.js';
import { policyEngine } from './policy.instance.js';

class EvidenceBuyer {
  constructor() {
    this.payingFetch = null;
  }

  get config() {
    return {
      url: process.env.EVIDENCE_URL || 'http://localhost:3003/evidence',
      accountId: process.env.AGENT_ACCOUNT_ID,
      privateKey: process.env.AGENT_PRIVATE_KEY,
      maxTinybars: Number(process.env.AGENT_MAX_EVIDENCE_TINYBARS || 500000), // 0.005 HBAR cap
      allowedPayTo: (process.env.EVIDENCE_ALLOWED_PAYTO || '').split(',').map((s) => s.trim()).filter(Boolean)
    };
  }

  isEnabled() {
    const c = this.config;
    return Boolean(c.accountId && c.privateKey);
  }

  /**
   * Buy evidence for a claim. Returns { sources, cost } or { sources: [], skipped: reason }.
   * Never throws: a failed purchase must not break the paid request.
   */
  async buy(claim) {
    const c = this.config;
    if (!this.isEnabled()) return { sources: [], skipped: 'agent_wallet_not_configured' };
    // Policy: when the balance is low the agent saves money by not buying evidence
    if (!policyEngine.shouldBuyEvidence()) return { sources: [], skipped: `policy_${policyEngine.state.mode}` };

    try {
      this.payingFetch ||= createPayingFetch({ accountId: c.accountId, privateKey: c.privateKey, maxTinybars: c.maxTinybars });
      const url = `${c.url}?claim=${encodeURIComponent(claim)}`;
      const { response, body, requirements, receipt } = await paidGet(url, {
        maxTinybars: c.maxTinybars,
        allowedPayTo: c.allowedPayTo,
        payingFetch: this.payingFetch
      });

      if (!response.ok || !body?.sources) {
        return { sources: [], skipped: `evidence_http_${response.status}` };
      }
      if (!receipt?.success) {
        return { sources: body.sources, skipped: 'no_settlement_receipt' };
      }

      const cost = await this.bookCost({ receipt, requirements, claim });
      return { sources: body.sources, cost };
    } catch (error) {
      if (error instanceof PaymentRefused) {
        console.warn(`⚠️  Evidence purchase refused: ${error.reason}`);
        return { sources: [], skipped: error.reason };
      }
      console.error('⚠️  Evidence purchase failed:', error.message);
      return { sources: [], skipped: 'evidence_error' };
    }
  }

  /** Book the purchase, preferring the amount the payee actually received on-chain. */
  async bookCost({ receipt, requirements, claim }) {
    let amountTinybars = Number(requirements.amount);
    let verified = false;
    const check = await mirrorNodeService
      .verifyHbarPayment({ txId: receipt.transaction, toAccountId: requirements.payTo, minTinybars: 1 })
      .catch(() => ({ ok: false }));
    if (check.ok) {
      amountTinybars = check.amountTinybars;
      verified = true;
    }

    const { entry } = await ledgerService.recordCost({
      txId: receipt.transaction,
      counterparty: requirements.payTo,
      amountTinybars,
      category: 'evidence',
      memo: `${verified ? 'verified' : 'unverified'} evidence for: ${String(claim).slice(0, 60)}`
    });
    return entry;
  }
}

export const evidenceBuyer = new EvidenceBuyer();
