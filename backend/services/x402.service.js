/**
 * x402 helpers (Hedera exact scheme, HBAR payments).
 *
 * Server side: a resource server whose payments are verified and settled by a
 * facilitator (Blocky402 by default), so this app never holds gas or runs a node.
 */
import { x402ResourceServer, HTTPFacilitatorClient } from '@x402/core/server';
import { ExactHederaScheme } from '@x402/hedera/exact/server';

const FACILITATORS = {
  testnet: 'https://api.testnet.blocky402.com',
  mainnet: 'https://api.blocky402.com'
};

export const hederaNetworkId = () => `hedera:${process.env.HEDERA_NETWORK || 'testnet'}`;

export const facilitatorUrl = () =>
  process.env.X402_FACILITATOR_URL || FACILITATORS[process.env.HEDERA_NETWORK || 'testnet'] || FACILITATORS.testnet;

/** HBAR price in x402 terms: asset 0.0.0, amount in tinybars. */
export const hbarPrice = (tinybars) => ({ asset: '0.0.0', amount: String(tinybars) });

/**
 * Route config for one paid endpoint, e.g. routeKey = "GET /evidence".
 * `tinybars` is a number, or a function returning the CURRENT price (dynamic pricing).
 */
export function paidRoute({ payTo, tinybars, description, maxTimeoutSeconds = 120 }) {
  return {
    accepts: [
      {
        scheme: 'exact',
        network: hederaNetworkId(),
        payTo,
        price: typeof tinybars === 'function' ? () => hbarPrice(tinybars()) : hbarPrice(tinybars),
        maxTimeoutSeconds
      }
    ],
    description,
    mimeType: 'application/json'
  };
}

/**
 * Build a resource server. `onSettled(result)` runs after each successful
 * settlement with { transaction, payer, network }; errors in it never block
 * the response.
 */
export function createResourceServer({ onSettled } = {}) {
  const facilitator = new HTTPFacilitatorClient({ url: facilitatorUrl() });
  const server = new x402ResourceServer(facilitator).register('hedera:*', new ExactHederaScheme());

  if (onSettled) {
    server.onAfterSettle(async (ctx) => {
      try {
        await onSettled(ctx.result);
      } catch (error) {
        console.error('⚠️  x402 onSettled hook failed:', error.message);
      }
    });
  }
  return server;
}
