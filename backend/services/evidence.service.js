/**
 * Evidence Service - looks up source material for a claim.
 *
 * This is the product the EvidenceAgent sells over x402. The TruthAgent buys it
 * before answering, which is the agent's on-chain input cost.
 * Source: Wikipedia's public search API (no key needed).
 */

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const MAX_EXTRACT_CHARS = 600;

export async function lookupEvidence(claim, { fetchImpl = globalThis.fetch, limit = 3 } = {}) {
  const query = String(claim || '').trim().slice(0, 300);
  if (!query) return { query, sources: [] };

  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: query,
    gsrlimit: String(limit),
    prop: 'extracts|info',
    exintro: '1',
    explaintext: '1',
    exlimit: String(limit),
    inprop: 'url',
    redirects: '1'
  });

  const res = await fetchImpl(`${WIKI_API}?${params}`, {
    headers: { 'User-Agent': 'HederaMindAscension/2.0 (hackathon demo)' }
  });
  if (!res.ok) throw new Error(`Wikipedia lookup failed: ${res.status}`);
  const data = await res.json();

  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const sources = pages
    .filter((p) => p.extract)
    .map((p) => ({
      title: p.title,
      url: p.fullurl,
      extract: p.extract.replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRACT_CHARS)
    }));

  return { query, sources };
}

/** Format sources as a numbered block for an LLM prompt. */
export function formatEvidenceForPrompt(sources) {
  if (!sources?.length) return '';
  return sources.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.extract}`).join('\n\n');
}
