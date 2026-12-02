/**
 * Mirror Node Service - read-only access to Hedera's public mirror node.
 *
 * Used to verify payments on-chain (instead of trusting a client-supplied
 * transaction id) and to rebuild the ledger from its HCS topic.
 */

const BASE_URLS = {
  testnet: 'https://testnet.mirrornode.hedera.com',
  mainnet: 'https://mainnet-public.mirrornode.hedera.com',
  previewnet: 'https://previewnet.mirrornode.hedera.com'
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Convert an SDK transaction id ("0.0.1234@1700000000.123456789") to the
 * mirror node format ("0.0.1234-1700000000-123456789"). Already-converted ids
 * pass through unchanged. Returns null if the id is not recognisable.
 */
export function toMirrorTxId(txId) {
  if (typeof txId !== 'string') return null;
  const id = txId.trim();
  const sdk = /^(\d+\.\d+\.\d+)@(\d+)\.(\d{1,9})$/.exec(id);
  if (sdk) return `${sdk[1]}-${sdk[2]}-${sdk[3].padStart(9, '0')}`;
  const mirror = /^(\d+\.\d+\.\d+)-(\d+)-(\d{9})$/.exec(id);
  return mirror ? id : null;
}

class MirrorNodeService {
  constructor({ network, fetchImpl, retries = 6, retryDelayMs = 2000 } = {}) {
    this.network = network || process.env.HEDERA_NETWORK || 'testnet';
    this.baseUrl = process.env.MIRROR_NODE_URL || BASE_URLS[this.network] || BASE_URLS.testnet;
    this.fetch = fetchImpl || globalThis.fetch;
    this.retries = retries;
    this.retryDelayMs = retryDelayMs;
  }

  async getJson(path) {
    const res = await this.fetch(`${this.baseUrl}${path}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Mirror node ${res.status} for ${path}`);
    return res.json();
  }

  /**
   * Fetch a transaction. The mirror node lags consensus by a few seconds, so a
   * 404 is retried before giving up.
   */
  async getTransaction(txId) {
    const mirrorId = toMirrorTxId(txId);
    if (!mirrorId) return null;

    for (let attempt = 0; attempt <= this.retries; attempt++) {
      const body = await this.getJson(`/api/v1/transactions/${mirrorId}`);
      const tx = body?.transactions?.find((t) => t.result === 'SUCCESS') || body?.transactions?.[0];
      if (tx) return tx;
      if (attempt < this.retries) await sleep(this.retryDelayMs);
    }
    return null;
  }

  /**
   * Verify that `txId` is a successful transfer of at least `minTinybars`
   * HBAR to `toAccountId`.
   *
   * Returns { ok, reason?, payer?, amountTinybars?, consensusTimestamp? }.
   * `payer` is the account with the largest net debit in the transaction.
   * If `expectedFrom` is given, that account must have a net debit.
   */
  async verifyHbarPayment({ txId, toAccountId, minTinybars, expectedFrom }) {
    let tx;
    try {
      tx = await this.getTransaction(txId);
    } catch (error) {
      return { ok: false, reason: 'mirror_unavailable', error: error.message };
    }
    if (!tx) return { ok: false, reason: 'not_found' };
    if (tx.result !== 'SUCCESS') return { ok: false, reason: `tx_${tx.result}` };

    const net = new Map();
    for (const t of tx.transfers || []) {
      net.set(t.account, (net.get(t.account) || 0) + Number(t.amount));
    }

    const received = net.get(toAccountId) || 0;
    if (received < minTinybars) {
      return { ok: false, reason: 'insufficient_amount', amountTinybars: received };
    }

    let payer = null;
    let largestDebit = 0;
    for (const [account, amount] of net) {
      if (amount < largestDebit) {
        largestDebit = amount;
        payer = account;
      }
    }
    if (!payer) return { ok: false, reason: 'no_payer' };

    if (expectedFrom && (net.get(expectedFrom) || 0) >= 0) {
      return { ok: false, reason: 'payer_mismatch', payer };
    }

    return {
      ok: true,
      payer,
      amountTinybars: received,
      consensusTimestamp: tx.consensus_timestamp
    };
  }

  /** Account HBAR balance in tinybars, or null if it cannot be read. */
  async getAccountBalance(accountId) {
    const body = await this.getJson(`/api/v1/balances?account.id=${encodeURIComponent(accountId)}`);
    const balance = body?.balances?.[0]?.balance;
    return Number.isFinite(balance) ? balance : null;
  }

  /**
   * Read all messages of an HCS topic (follows pagination). Messages are
   * decoded from base64; entries that are not valid JSON are skipped.
   */
  async getTopicMessages(topicId, { limit = 100, maxPages = 50 } = {}) {
    const messages = [];
    let path = `/api/v1/topics/${topicId}/messages?limit=${limit}&order=asc`;

    for (let page = 0; page < maxPages && path; page++) {
      const body = await this.getJson(path);
      if (!body) break;
      for (const m of body.messages || []) {
        try {
          const text = Buffer.from(m.message, 'base64').toString('utf8');
          messages.push({
            sequenceNumber: m.sequence_number,
            consensusTimestamp: m.consensus_timestamp,
            payload: JSON.parse(text)
          });
        } catch {
          // not ours / not JSON: ignore
        }
      }
      path = body.links?.next || null;
    }
    return messages;
  }
}

export { MirrorNodeService };
export const mirrorNodeService = new MirrorNodeService();
