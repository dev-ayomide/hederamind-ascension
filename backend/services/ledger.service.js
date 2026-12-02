import fs from 'fs/promises';
import path from 'path';
import { randomBytes } from 'crypto';
import { fileURLToPath } from 'url';
import { MirrorNodeService } from './mirrorNode.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TINYBARS_PER_HBAR = 100_000_000;

export const ENTRY_TYPES = Object.freeze({ REVENUE: 'revenue', COST: 'cost' });

/**
 * Ledger Service - the agent's revenue and cost books.
 *
 * - Append-only in spirit: entries are never edited, only annotated with their
 *   HCS publication result.
 * - Deduplicated by (type, txId), so one payment can never be counted twice
 *   (this also blocks replaying a payment to buy again).
 * - Every entry is published to an HCS topic, so the books are publicly
 *   verifiable and can be rebuilt from the topic if local storage is lost
 *   (e.g. an ephemeral disk on the host).
 * - Entries from the builder's own accounts are flagged `external: false` and
 *   excluded from the headline "external" numbers.
 */
export class LedgerService {
  constructor({
    filePath = path.join(__dirname, '../../data/ledger.jsonl'),
    topicId = process.env.LEDGER_TOPIC_ID,
    internalAccounts = defaultInternalAccounts(),
    publisher = defaultPublisher,
    mirror = null
  } = {}) {
    this.filePath = filePath;
    this.topicId = topicId || null;
    this.internalAccounts = new Set(internalAccounts);
    this.publisher = publisher;
    this.mirror = mirror;
    this.entries = [];
    this.keys = new Set();
    this.saving = Promise.resolve();
    this.publishQueue = Promise.resolve();
  }

  /** Retry unpublished entries every `everyMs` (default 60s). Returns the timer. */
  startRetryLoop(everyMs = 60_000) {
    const timer = setInterval(() => {
      this.publishPending().catch((error) => console.error('⚠️  Ledger retry failed:', error.message));
    }, everyMs);
    timer.unref?.();
    return timer;
  }

  async initialize() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await this.loadLocal();
    if (this.topicId && this.mirror) {
      try {
        const added = await this.rehydrateFromTopic();
        if (added > 0) console.log(`🧾 Ledger: restored ${added} entries from HCS topic ${this.topicId}`);
      } catch (error) {
        console.error('⚠️  Ledger rehydrate from HCS failed:', error.message);
      }
    }
    const mode = this.topicId ? `publishing to HCS topic ${this.topicId}` : 'HCS topic not configured (local only)';
    console.log(`✅ Ledger initialized: ${this.entries.length} entries, ${mode}`);
  }

  async loadLocal() {
    let text = '';
    try {
      text = await fs.readFile(this.filePath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        this.addToMemory(JSON.parse(line));
      } catch {
        console.error('⚠️  Ledger: skipped unreadable line');
      }
    }
  }

  /** Merge entries found on the HCS topic that are missing locally. */
  async rehydrateFromTopic() {
    const messages = await this.mirror.getTopicMessages(this.topicId);
    let added = 0;
    for (const { payload, consensusTimestamp, sequenceNumber } of messages) {
      if (payload?.kind !== 'ledger' || !isValidEntry(payload)) continue;
      const entry = {
        ...pickEntryFields(payload),
        hcs: { topicId: this.topicId, sequenceNumber, consensusTimestamp }
      };
      if (this.addToMemory(entry)) added++;
    }
    if (added > 0) {
      this.entries.sort((a, b) => a.ts.localeCompare(b.ts));
      await this.persist();
    }
    return added;
  }

  addToMemory(entry) {
    const key = keyOf(entry);
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    this.entries.push(entry);
    return true;
  }

  has(type, txId) {
    return this.keys.has(`${type}:${txId}`);
  }

  isInternal(accountId) {
    return this.internalAccounts.has(accountId);
  }

  /**
   * Record one entry. Returns { entry, duplicate }. A duplicate returns the
   * existing entry and writes nothing.
   */
  async record({ type, txId, counterparty, amountTinybars, category, memo = '', offchain = false }) {
    if (!Object.values(ENTRY_TYPES).includes(type)) throw new Error(`Invalid ledger type: ${type}`);
    if (!txId || typeof txId !== 'string') throw new Error('txId is required');
    if (!Number.isSafeInteger(amountTinybars) || amountTinybars <= 0) {
      throw new Error('amountTinybars must be a positive integer');
    }

    const existing = this.entries.find((e) => e.type === type && e.txId === txId);
    if (existing) return { entry: existing, duplicate: true };

    const entry = {
      id: `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`,
      type,
      txId,
      counterparty: counterparty || 'unknown',
      amountTinybars,
      category: category || (type === ENTRY_TYPES.REVENUE ? 'sale' : 'other'),
      memo: String(memo).slice(0, 200),
      ts: new Date().toISOString(),
      external: !this.isInternal(counterparty),
      // true for costs that are NOT paid on Hedera (e.g. inference): an estimate, labelled as such
      offchain: Boolean(offchain),
      hcs: null
    };

    // Reserve synchronously so concurrent calls for the same tx cannot both write.
    this.addToMemory(entry);
    await this.persist();
    await this.publish(entry);
    return { entry, duplicate: false };
  }

  recordRevenue(args) {
    return this.record({ ...args, type: ENTRY_TYPES.REVENUE });
  }

  recordCost(args) {
    return this.record({ ...args, type: ENTRY_TYPES.COST });
  }

  /**
   * Publish one entry to HCS. Publishing is serialised: two submissions created in
   * the same instant can get the same transaction id and one is rejected as
   * DUPLICATE_TRANSACTION. A failure is stored on the entry and can be retried.
   */
  publish(entry) {
    const run = this.publishQueue.then(() => this.publishNow(entry));
    this.publishQueue = run.catch(() => {});
    return run;
  }

  /** Publish an arbitrary JSON record (e.g. a policy decision) through the same serial queue. */
  publishRaw(payload) {
    if (!this.topicId) return Promise.resolve(null);
    const run = this.publishQueue.then(() => this.publisher(payload, this.topicId));
    this.publishQueue = run.catch(() => {});
    return run;
  }

  async publishNow(entry) {
    if (!this.topicId) return false;
    // already published (e.g. by the retry loop while this call was queued)
    if (entry.hcs?.transactionId || entry.hcs?.sequenceNumber) return true;
    try {
      const payload = { v: 1, kind: 'ledger', ...pickEntryFields(entry) };
      const result = await this.publisher(payload, this.topicId);
      entry.hcs = { topicId: this.topicId, transactionId: result?.transactionId || null };
      await this.persist();
      return true;
    } catch (error) {
      entry.hcs = { topicId: this.topicId, error: error.message };
      await this.persist();
      console.error(`⚠️  Ledger HCS publish failed for ${entry.id}:`, error.message);
      return false;
    }
  }

  /** Retry publishing entries that never reached HCS. */
  async publishPending() {
    let published = 0;
    for (const entry of this.entries) {
      if (entry.hcs?.transactionId || entry.hcs?.sequenceNumber) continue;
      if (await this.publish(entry)) published++;
    }
    return published;
  }

  getEntries({ type, externalOnly = false, limit = 100, offset = 0 } = {}) {
    let list = this.entries;
    if (type) list = list.filter((e) => e.type === type);
    if (externalOnly) list = list.filter((e) => e.external);
    const total = list.length;
    // newest first for display
    const page = [...list].reverse().slice(offset, offset + limit);
    return { total, entries: page };
  }

  getSummary() {
    const sum = (list) => list.reduce((acc, e) => acc + e.amountTinybars, 0);
    const revenue = this.entries.filter((e) => e.type === ENTRY_TYPES.REVENUE);
    const cost = this.entries.filter((e) => e.type === ENTRY_TYPES.COST);
    const externalRevenue = revenue.filter((e) => e.external);

    const revenueTinybars = sum(revenue);
    const costTinybars = sum(cost);
    const offchainCostTinybars = sum(cost.filter((e) => e.offchain));
    const onchainCostTinybars = costTinybars - offchainCostTinybars;
    const externalRevenueTinybars = sum(externalRevenue);
    const netTinybars = revenueTinybars - costTinybars;
    const externalNetTinybars = externalRevenueTinybars - costTinybars;

    const byCategory = {};
    for (const e of this.entries) {
      const bucket = (byCategory[`${e.type}:${e.category}`] ||= { type: e.type, category: e.category, count: 0, tinybars: 0 });
      bucket.count++;
      bucket.tinybars += e.amountTinybars;
    }

    return {
      revenueTinybars,
      costTinybars,
      onchainCostTinybars,
      offchainCostTinybars,
      netTinybars,
      externalRevenueTinybars,
      externalNetTinybars,
      revenueHbar: revenueTinybars / TINYBARS_PER_HBAR,
      costHbar: costTinybars / TINYBARS_PER_HBAR,
      onchainCostHbar: onchainCostTinybars / TINYBARS_PER_HBAR,
      offchainCostHbar: offchainCostTinybars / TINYBARS_PER_HBAR,
      netHbar: netTinybars / TINYBARS_PER_HBAR,
      externalRevenueHbar: externalRevenueTinybars / TINYBARS_PER_HBAR,
      externalNetHbar: externalNetTinybars / TINYBARS_PER_HBAR,
      marginPct: revenueTinybars > 0 ? round1((netTinybars / revenueTinybars) * 100) : null,
      externalMarginPct: externalRevenueTinybars > 0 ? round1((externalNetTinybars / externalRevenueTinybars) * 100) : null,
      revenueCount: revenue.length,
      externalRevenueCount: externalRevenue.length,
      costCount: cost.length,
      uniqueExternalPayers: new Set(externalRevenue.map((e) => e.counterparty)).size,
      byCategory: Object.values(byCategory),
      topicId: this.topicId,
      firstEntryAt: this.entries[0]?.ts || null,
      lastEntryAt: this.entries[this.entries.length - 1]?.ts || null
    };
  }

  /** Serialise writes so concurrent callers never interleave file writes. */
  persist() {
    this.saving = this.saving.then(async () => {
      const tmp = `${this.filePath}.tmp`;
      const body = this.entries.map((e) => JSON.stringify(e)).join('\n');
      await fs.writeFile(tmp, body ? `${body}\n` : '', 'utf8');
      await fs.rename(tmp, this.filePath);
    });
    return this.saving;
  }
}

const round1 = (n) => Math.round(n * 10) / 10;
const keyOf = (e) => `${e.type}:${e.txId}`;

function isValidEntry(e) {
  return (
    e &&
    Object.values(ENTRY_TYPES).includes(e.type) &&
    typeof e.txId === 'string' &&
    Number.isSafeInteger(e.amountTinybars) &&
    e.amountTinybars > 0 &&
    typeof e.ts === 'string'
  );
}

function pickEntryFields(e) {
  return {
    id: e.id,
    type: e.type,
    txId: e.txId,
    counterparty: e.counterparty,
    amountTinybars: e.amountTinybars,
    category: e.category,
    memo: e.memo,
    ts: e.ts,
    external: e.external,
    offchain: Boolean(e.offchain)
  };
}

function defaultInternalAccounts() {
  const fromEnv = (process.env.LEDGER_INTERNAL_ACCOUNTS || '').split(',').map((s) => s.trim());
  return [...fromEnv, process.env.OPERATOR_ID, process.env.AGENT_ACCOUNT_ID].filter(Boolean);
}

/** Lazy import so tests (and tooling) never need Hedera credentials. */
async function defaultPublisher(payload, topicId) {
  const { hederaService } = await import('./hedera.service.js');
  return hederaService.submitToHCS(payload, topicId);
}

export const ledgerService = new LedgerService({ mirror: new MirrorNodeService() });
