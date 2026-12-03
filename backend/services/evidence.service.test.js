import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { lookupEvidence, formatEvidenceForPrompt, extractKeywords, relevanceScore, clearEvidenceCache } from './evidence.service.js';

beforeEach(() => clearEvidenceCache());

const page = (index, title, extract) => ({ index, title, fullurl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`, extract });
const respond = (pages) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ query: { pages: Object.fromEntries(pages.map((p) => [p.index, p])) } }) });

test('extractKeywords drops stopwords, puts names first and dedupes', () => {
  assert.deepEqual(extractKeywords('Lightning never strikes the same place twice'), ['lightning', 'strikes', 'place', 'twice']);
  assert.deepEqual(extractKeywords('The capital of France is Paris'), ['france', 'paris', 'capital']);
  assert.deepEqual(extractKeywords('is the of and'), []);
  assert.ok(extractKeywords('one two three four five six seven eight nine words here', 4).length <= 4);
});

test('relevanceScore prefers a title made of the claim words over a padded one', () => {
  const kw = extractKeywords('Lightning never strikes the same place twice');
  const plain = relevanceScore(kw, 'Lightning strike', 'Lightning strikes the ground.', 3);
  const padded = relevanceScore(kw, 'Lockheed Martin F-35 Lightning II', 'The F-35 Lightning II is a stealth fighter that strikes targets.', 1);
  assert.ok(plain.score > padded.score, `${plain.score} should beat ${padded.score}`);
});

test('lookupEvidence ranks by relevance, drops irrelevant pages and trims extracts', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return respond([
      page(1, 'Lockheed Martin F-35 Lightning II', 'A stealth fighter aircraft.'),
      page(2, 'Lightning strike', 'A lightning strike hits the same place more than once. '.repeat(30)),
      page(3, 'Unrelated page', 'Nothing in common.'),
      page(4, 'Empty', '')
    ]);
  };
  const { sources, keywords } = await lookupEvidence('Lightning never strikes the same place twice', { fetchImpl });
  assert.deepEqual(keywords, ['lightning', 'strikes', 'place', 'twice']);
  assert.equal(sources[0].title, 'Lightning strike');
  assert.ok(sources.every((s) => s.title !== 'Unrelated page' && s.title !== 'Empty'));
  assert.ok(sources[0].extract.length <= 600);
  assert.ok(calls.length >= 1 && calls.every((u) => /gsrsearch=/.test(u)));
});

test('lookupEvidence returns nothing for nonsense and for empty input', async () => {
  const none = async () => respond([page(1, 'Something else', 'Totally different text.')]);
  assert.deepEqual((await lookupEvidence('Blorptastic quibbleflux zorbs', { fetchImpl: none })).sources, []);
  assert.deepEqual(await lookupEvidence('   '), { query: '', keywords: [], sources: [] });
});

test('lookupEvidence retries on 429 and then succeeds', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n++;
    if (n === 1) return { ok: false, status: 429, headers: { get: () => null } };
    return respond([page(1, 'Water', 'Water boils at 100 degrees Celsius.')]);
  };
  const { sources } = await lookupEvidence('Water boils at 100 degrees', { fetchImpl });
  assert.equal(sources[0].title, 'Water');
  assert.ok(n >= 2);
});

test('lookupEvidence gives up with an error on persistent failure', async () => {
  const fetchImpl = async () => ({ ok: false, status: 503, headers: { get: () => '0' } });
  await assert.rejects(lookupEvidence('Water boils', { fetchImpl, useCache: false }), /503/);
});

test('results are cached per claim', async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return respond([page(1, 'Water', 'Water boils.')]); };
  await lookupEvidence('Water boils at sea level', { fetchImpl });
  const after = n;
  await lookupEvidence('water boils at sea level', { fetchImpl });
  assert.equal(n, after);
});

test('formatEvidenceForPrompt numbers sources', () => {
  const text = formatEvidenceForPrompt([
    { title: 'A', url: 'u1', extract: 'e1' },
    { title: 'B', url: 'u2', extract: 'e2' }
  ]);
  assert.match(text, /^\[1\] A \(u1\)\ne1\n\n\[2\] B \(u2\)\ne2$/);
  assert.equal(formatEvidenceForPrompt([]), '');
});
