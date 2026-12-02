import { ledgerService } from '../../services/ledger.service.js';

const network = () => process.env.HEDERA_NETWORK || 'testnet';
const hashscan = (txId) => `https://hashscan.io/${network()}/transaction/${encodeURIComponent(txId)}`;

/**
 * Ledger Controller - public, read-only view of the agent's books
 */
export const ledgerController = {
  /**
   * GET /api/ledger?type=revenue|cost&externalOnly=true&limit=50&offset=0
   */
  async getEntries(req, res) {
    const { type, externalOnly, limit = '50', offset = '0' } = req.query;
    if (type && !['revenue', 'cost'].includes(type)) {
      return res.status(400).json({ error: 'Invalid request', message: 'type must be revenue or cost' });
    }
    const { total, entries } = ledgerService.getEntries({
      type,
      externalOnly: externalOnly === 'true',
      limit: Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200),
      offset: Math.max(parseInt(offset, 10) || 0, 0)
    });
    res.json({
      success: true,
      total,
      entries: entries.map((e) => ({ ...e, hashscanUrl: hashscan(e.txId) }))
    });
  },

  /**
   * GET /api/ledger/summary
   */
  async getSummary(req, res) {
    res.json({
      success: true,
      network: network(),
      summary: ledgerService.getSummary(),
      topicUrl: ledgerService.topicId
        ? `https://hashscan.io/${network()}/topic/${ledgerService.topicId}`
        : null
    });
  }
};
