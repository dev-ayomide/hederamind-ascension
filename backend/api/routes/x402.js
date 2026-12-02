import express from 'express';
import { x402Controller } from '../controllers/x402.controller.js';

const router = express.Router();

/** GET /api/x402/info - free discovery of the paid service */
router.get('/info', x402Controller.info);

/** POST /api/x402/verify - PAID (gated by the x402 middleware mounted in server.js) */
router.post('/verify', x402Controller.verify);

export default router;
