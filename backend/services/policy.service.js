/**
 * PolicyEngine - lets the agent run itself without being topped up.
 *
 * Every `evaluate()` it looks at its own balance and recent books and decides:
 *   mode    normal  -> business as usual
 *           frugal  -> balance below POLICY_LOW: stop buying paid evidence (cheaper path)
 *           paused  -> balance below POLICY_FLOOR: stop accepting paid requests
 *   price   unit cost per call / (1 - target margin), clamped, moved at most
 *           POLICY_MAX_STEP per evaluation, nudged up on high demand and down when idle
 *
 * Every change is logged in memory and published to the HCS ledger topic, so the
 * agent's decisions are publicly auditable.
 */
const TINYBARS_PER_HBAR = 100_000_000;

export function policyConfigFromEnv(env = process.env) {
  const n = (v, d) => (v === undefined || v === '' ? d : Number(v));
  return {
    floorTinybars: n(env.POLICY_FLOOR_TINYBARS, 5 * TINYBARS_PER_HBAR),
    lowTinybars: n(env.POLICY_LOW_TINYBARS, 20 * TINYBARS_PER_HBAR),
    targetMargin: n(env.POLICY_TARGET_MARGIN, 0.6),
    minPriceTinybars: n(env.POLICY_MIN_PRICE, 500_000),
    maxPriceTinybars: n(env.POLICY_MAX_PRICE, 5_000_000),
    maxStep: n(env.POLICY_MAX_STEP, 0.25),
    windowMs: n(env.POLICY_WINDOW_MS, 6 * 3600 * 1000),
    demandThreshold: n(env.POLICY_DEMAND_THRESHOLD, 20),
    initialPriceTinybars: n(env.X402_PRICE_TINYBARS, 1_000_000),
    defaultEvidenceCost: n(env.EVIDENCE_PRICE_TINYBARS, 200_000),
    defaultInferenceCost: n(env.POLICY_DEFAULT_INFERENCE_COST, 200_000),
    minSamples: n(env.POLICY_MIN_SAMPLES, 3)
  };
}

const roundTo = (n, step) => Math.round(n / step) * step;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export class PolicyEngine {
  constructor({ ledger, getBalance, config = policyConfigFromEnv(), publish = null, now = () => Date.now() }) {
    this.ledger = ledger;
    this.getBalance = getBalance;
    this.config = config;
    this.publish = publish;
    this.now = now;
    this.state = {
      mode: 'normal',
      priceTinybars: config.initialPriceTinybars,
      balanceTinybars: null,
      unitCostTinybars: null,
      decidedAt: null,
      reason: 'initial'
    };
    this.history = [];
    this.evaluations = 0;
    this.timer = null;
  }

  getPrice() {
    return this.state.priceTinybars;
  }

  isPaused() {
    return this.state.mode === 'paused';
  }

  shouldBuyEvidence() {
    return this.state.mode === 'normal';
  }

  /** Average cost of serving one paid call over the recent window. */
  unitCost({ includeEvidence }) {
    const { windowMs, minSamples, defaultEvidenceCost, defaultInferenceCost } = this.config;
    const since = this.now() - windowMs;
    const entries = this.ledger.entries.filter((e) => Date.parse(e.ts) >= since);
    const calls = entries.filter((e) => e.type === 'revenue' && e.category === 'x402_claim').length;
    const sum = (cat) => entries.filter((e) => e.type === 'cost' && e.category === cat).reduce((a, e) => a + e.amountTinybars, 0);

    const enough = calls >= minSamples;
    const evidence = enough ? sum('evidence') / calls : defaultEvidenceCost;
    const inference = enough ? sum('inference_estimate') / calls : defaultInferenceCost;
    return { unit: (includeEvidence ? evidence : 0) + inference, calls };
  }

  async evaluate() {
    const c = this.config;
    const prev = { ...this.state };
    const reasons = [];
    this.evaluations++;

    // 1. mode from balance
    let balance = null;
    try {
      balance = await this.getBalance();
    } catch (error) {
      reasons.push(`balance unavailable (${error.message}); keeping mode ${prev.mode}`);
    }
    let mode = prev.mode;
    if (balance != null) {
      if (balance < c.floorTinybars) {
        mode = 'paused';
        reasons.push(`balance ${fmt(balance)} below floor ${fmt(c.floorTinybars)}: pausing`);
      } else if (balance < c.lowTinybars) {
        mode = 'frugal';
        reasons.push(`balance ${fmt(balance)} below ${fmt(c.lowTinybars)}: skipping paid evidence`);
      } else {
        mode = 'normal';
        if (prev.mode !== 'normal') reasons.push(`balance ${fmt(balance)} recovered: back to normal`);
      }
    }

    // 2. price from cost, margin and demand
    const { unit, calls } = this.unitCost({ includeEvidence: mode === 'normal' });
    let target = unit / (1 - c.targetMargin);
    if (calls >= c.demandThreshold) {
      target *= 1.1;
      reasons.push(`high demand (${calls} calls in window): +10%`);
    } else if (calls === 0 && this.evaluations > 1) {
      target *= 0.9;
      reasons.push('no calls in window: -10% to attract buyers');
    }
    target = clamp(target, c.minPriceTinybars, c.maxPriceTinybars);
    const lo = prev.priceTinybars * (1 - c.maxStep);
    const hi = prev.priceTinybars * (1 + c.maxStep);
    const price = clamp(roundTo(clamp(target, lo, hi), 10_000), c.minPriceTinybars, c.maxPriceTinybars);
    if (price !== prev.priceTinybars) {
      reasons.push(`unit cost ${fmt(unit)} at ${Math.round(c.targetMargin * 100)}% margin targets ${fmt(Math.round(target))}; price ${fmt(prev.priceTinybars)} -> ${fmt(price)}`);
    }

    this.state = {
      mode,
      priceTinybars: price,
      balanceTinybars: balance ?? prev.balanceTinybars,
      unitCostTinybars: Math.round(unit),
      decidedAt: new Date(this.now()).toISOString(),
      reason: reasons.join('; ') || 'no change'
    };

    const changed = mode !== prev.mode || price !== prev.priceTinybars;
    if (changed) await this.record(prev);
    return { ...this.state, changed };
  }

  async record(prev) {
    const entry = {
      v: 1,
      kind: 'policy',
      ts: this.state.decidedAt,
      mode: this.state.mode,
      previousMode: prev.mode,
      priceTinybars: this.state.priceTinybars,
      previousPriceTinybars: prev.priceTinybars,
      balanceTinybars: this.state.balanceTinybars,
      unitCostTinybars: this.state.unitCostTinybars,
      reason: this.state.reason.slice(0, 400)
    };
    this.history.push(entry);
    if (this.history.length > 100) this.history.shift();
    console.log(`🧭 Policy: ${entry.reason}`);
    if (this.publish) {
      try {
        await this.publish(entry);
      } catch (error) {
        console.error('⚠️  Policy decision publish failed:', error.message);
      }
    }
  }

  start(everyMs = Number(process.env.POLICY_INTERVAL_MS || 60_000)) {
    this.timer = setInterval(() => {
      this.evaluate().catch((error) => console.error('⚠️  Policy evaluation failed:', error.message));
    }, everyMs);
    this.timer.unref?.();
    return this.timer;
  }

  snapshot() {
    return { ...this.state, config: this.config, recentDecisions: this.history.slice(-20).reverse() };
  }
}

const fmt = (tinybars) => `${(tinybars / TINYBARS_PER_HBAR).toFixed(4)} HBAR`;
