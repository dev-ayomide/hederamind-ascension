import express from 'express';
import { ledgerController } from '../controllers/ledger.controller.js';

const router = express.Router();

/**
 * @route   GET /api/ledger
 * @desc    Revenue and cost entries (newest first)
 * @access  Public
 */
router.get('/', ledgerController.getEntries);

/**
 * @route   GET /api/ledger/summary
 * @desc    Profit and loss summary, with external-only figures
 * @access  Public
 */
router.get('/summary', ledgerController.getSummary);

export default router;
