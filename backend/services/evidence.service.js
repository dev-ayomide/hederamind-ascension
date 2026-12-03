/**
 * Evidence Service - looks up source material for a claim.
 *
 * This is the product the EvidenceAgent sells over x402. The TruthAgent buys it
 * before answering, which is the agent's on-chain input cost.
 * Source: Wikipedia's public search API (no key needed).
 *
 * Searching Wikipedia with a whole sentence returns noise (e.g. "Lightning never
 * strikes the same place twice" matched a fighter jet). So we search on the
 * claim's key terms, then score every result against those terms and drop the
 * ones that do not actually match.
 */

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const MAX_EXTRACT_CHARS = 600;
const CANDIDATES = 8;

const STOPWORDS = new Set(
  `a an the and or but nor of in on at to for from by with without about as into onto over under up down out off
   is are was were be been being am do does did done doing have has had having can could will would shall should may might must
   it its this that these those there here they them their he she his her we our you your i me my
   not no never always ever all any some many much more most less least very just only also than then so such
   same other another each every both either neither one two three
   what which who whom whose when where why how if because while during before after between
   said says claim claims true false fact facts really actually exactly`.split(/\s+/)
);

/** Key terms of a claim: proper nouns first, stopwords removed, deduplicated. */
export function extractKeywords(claim, max = 6) {
  const tokens = String(claim || '').match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || [];
  const seen = new Set();
  const terms = [];
  tokens.forEach((raw, index) => {
    const word = raw.toLowerCase().replace(/['’]s$/, '');
    if (STOPWORDS.has(word)) return;
    if (word.length < 3 && !/\d/.test(word)) return;
    if (seen.has(word)) return;
    seen.add(word);
    // a capital letter that is not at the start of the sentence marks a name
    terms.push({ word, proper: index > 0 && /^[A-Z]/.test(raw) });
  });
  const ordered = [...terms.filter((t) => t.proper), ...terms.filter((t) => !t.proper)];
  return ordered.slice(0, max).map((t) => t.word);
}

const stem = (w) => (w.length >= 5 ? w.slice(0, 4) : w);

/**
 * How well a page matches the key terms. Term hits in the text count once, hits in the
 * title count extra, and a title made mostly of the claim's own words ("Lightning")
 * beats one padded with other words ("Lockheed Martin F-35 Lightning II").
 * `index` is the page's rank in Wikipedia's own search (1 = best).
 */
export function relevanceScore(keywords, title, extract, index = 1) {
  const t = String(title || '').toLowerCase();
  const text = `${t} ${String(extract || '').toLowerCase()}`;
  const stems = keywords.map(stem);
  let hits = 0;
  let titleHits = 0;
  for (const s of stems) {
    if (text.includes(s)) hits++;
    if (t.includes(s)) titleHits++;
  }
  const titleWords = t.match(/[a-z0-9]+/g) || [];
  const covered = titleWords.filter((w) => stems.some((s) => w.startsWith(s) || s.startsWith(w.slice(0, 4)))).length;
  const coverage = titleWords.length ? covered / titleWords.length : 0;
  const rankBonus = Math.max(0, (CANDIDATES - index + 1) / CANDIDATES) * 2;
  const score = hits + 2 * titleHits + (titleHits > 0 ? 3 * coverage : 0) + rankBonus;
  return { hits, titleHits, score: Math.round(score * 10) / 10 };
}

function isRelevant(keywords, { hits, titleHits }) {
  if (keywords.length <= 1) return hits >= 1;
  return hits >= 2 || (titleHits >= 1 && hits >= 1);
}

const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map();

export function clearEvidenceCache() {
  cache.clear();
}

export async function lookupEvidence(claim, { fetchImpl = globalThis.fetch, limit = 3, useCache = true } = {}) {
  const query = String(claim || '').trim().slice(0, 300);
  const cacheKey = `${limit}:${query.toLowerCase()}`;
  const hit = useCache ? cache.get(cacheKey) : null;
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  const value = await lookupUncached(query, { fetchImpl, limit });
  if (useCache) {
    cache.set(cacheKey, { at: Date.now(), value });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return value;
}

async function lookupUncached(query, { fetchImpl, limit }) {
  const keywords = extractKeywords(query);
  if (!query || keywords.length === 0) return { query, keywords, sources: [] };

  // Query A: all key terms. Query B: the first three terms in claim order (a narrower,
  // often more precise search). Candidates from both are merged, best rank kept.
  const inClaimOrder = [...keywords].sort((a, b) => query.toLowerCase().indexOf(a) - query.toLowerCase().indexOf(b));
  const queries = [...new Set([keywords.join(' '), inClaimOrder.slice(0, 3).join(' ')])];

  const byTitle = new Map();
  for (const q of queries) {
    for (const page of await searchWikipedia(q, fetchImpl)) {
      const known = byTitle.get(page.title);
      if (!known || (page.index ?? 99) < (known.index ?? 99)) byTitle.set(page.title, page);
    }
  }

  const scored = [...byTitle.values()]
    .map((p) => ({ p, rel: relevanceScore(keywords, p.title, p.extract, p.index ?? CANDIDATES) }))
    .filter(({ rel }) => isRelevant(keywords, rel))
    .sort((a, b) => b.rel.score - a.rel.score)
    .slice(0, limit);

  const sources = scored.map(({ p, rel }) => ({
    title: p.title,
    url: p.fullurl,
    extract: p.extract.replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRACT_CHARS),
    relevance: rel.score
  }));

  return { query, keywords, sources };
}

async function searchWikipedia(q, fetchImpl) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: q,
    gsrlimit: String(CANDIDATES),
    prop: 'extracts|info',
    exintro: '1',
    explaintext: '1',
    exlimit: String(CANDIDATES),
    inprop: 'url',
    redirects: '1'
  });
  let res;
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetchImpl(`${WIKI_API}?${params}`, {
      headers: { 'User-Agent': 'HederaMindAscension/2.0 (https://github.com/dev-ayomide/hederamind-ascension; hackathon agent)' }
    });
    // Be a polite client: back off on rate limiting and transient errors
    if (res.status !== 429 && res.status < 500) break;
    const retryAfter = Number(res.headers?.get?.('retry-after'));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 800 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, Math.min(waitMs, 8000)));
  }
  if (!res.ok) throw new Error(`Wikipedia lookup failed: ${res.status}`);
  const data = await res.json();
  return Object.values(data?.query?.pages || {}).filter((p) => p.extract);
}

/** Format sources as a numbered block for an LLM prompt. */
export function formatEvidenceForPrompt(sources) {
  if (!sources?.length) return '';
  return sources.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.extract}`).join('\n\n');
}
