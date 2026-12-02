/**
 * Inference cost estimate.
 *
 * Groq bills in USD per token and is not paid on Hedera, so the ledger books it
 * as an OFF-CHAIN, ESTIMATED cost, converted to HBAR at a configured rate.
 * Everything is overridable so the numbers can be kept honest:
 *   GROQ_PRICE_IN_PER_M   USD per 1M prompt tokens      (default 0.15, gpt-oss-120b)
 *   GROQ_PRICE_OUT_PER_M  USD per 1M completion tokens  (default 0.60)
 *   HBAR_USD              USD per 1 HBAR                (default 0.10; testnet HBAR has no price)
 */
const TINYBARS_PER_HBAR = 100_000_000;

export function estimateInferenceTinybars({ promptTokens = 0, completionTokens = 0 } = {}, env = process.env) {
  const inPerM = Number(env.GROQ_PRICE_IN_PER_M ?? 0.15);
  const outPerM = Number(env.GROQ_PRICE_OUT_PER_M ?? 0.6);
  const hbarUsd = Number(env.HBAR_USD ?? 0.1);
  if (!(hbarUsd > 0)) throw new Error('HBAR_USD must be > 0');

  const usd = (promptTokens * inPerM + completionTokens * outPerM) / 1_000_000;
  const tinybars = Math.ceil((usd / hbarUsd) * TINYBARS_PER_HBAR);
  return Math.max(tinybars, 1);
}
