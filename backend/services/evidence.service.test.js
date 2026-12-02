import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupEvidence, formatEvidenceForPrompt } from './evidence.service.js';

const wikiResponse = {
  query: {
    pages: {
      2: { index: 2, title: 'Boiling point', fullurl: 'https://en.wikipedia.org/wiki/Boiling_point', extract: 'The boiling point   of a substance is the temperature at which it boils.' },
      1: { index: 1, title: 'Water', fullurl: 'https://en.wikipedia.org/wiki/Water', extract: 'Water is an inorganic compound. '.repeat(40) },
      3: { index: 3, title: 'Empty', fullurl: 'https://en.wikipedia.org/wiki/Empty', extract: '' }
    }
  }
};

test('lookupEvidence returns ranked, trimmed sources and skips empty extracts', async () => {
  let calledUrl;
  const fetchImpl = async (url) => { calledUrl = url; return { ok: true, status: 200, json: async () => wikiResponse }; };
  const { sources, query } = await lookupEvidence('Water boils at 100C', { fetchImpl });

  assert.equal(query, 'Water boils at 100C');
  assert.match(calledUrl, /gsrsearch=Water\+boils\+at\+100C/);
  assert.deepEqual(sources.map((s) => s.title), ['Water', 'Boiling point']);
  assert.ok(sources[0].extract.length <= 600);
  assert.equal(sources[1].extract, 'The boiling point of a substance is the temperature at which it boils.');
});

test('lookupEvidence handles empty input and upstream errors', async () => {
  assert.deepEqual(await lookupEvidence('   '), { query: '', sources: [] });
  const fetchImpl = async () => ({ ok: false, status: 503 });
  await assert.rejects(lookupEvidence('x', { fetchImpl }), /503/);
});

test('formatEvidenceForPrompt numbers sources', () => {
  const text = formatEvidenceForPrompt([
    { title: 'A', url: 'u1', extract: 'e1' },
    { title: 'B', url: 'u2', extract: 'e2' }
  ]);
  assert.match(text, /^\[1\] A \(u1\)\ne1\n\n\[2\] B \(u2\)\ne2$/);
  assert.equal(formatEvidenceForPrompt([]), '');
});
