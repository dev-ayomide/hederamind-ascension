# Deploying the agent (Render)

Outside teams can only pay the agent if it is reachable on the public internet.

## What survives a restart (Render free tier has an ephemeral disk)

| State | After restart |
|---|---|
| Ledger | Rebuilt from the HCS ledger topic on boot (`LEDGER_TOPIC_ID` must be set) |
| Policy mode | Re-derived from the live balance on boot |
| Current price | Resets to `X402_PRICE_TINYBARS`, then re-converges within a few evaluations |
| Old marketplace JSON data (`data/*.json`) | Lost (legacy demo flow only) |

Free instances sleep after ~15 minutes idle. Wake it before any demo or judging window
(`curl https://<api>/health`) and consider a paid instance for the final days.

## Steps

1. Push `agentic-markets` (done) and connect the repo in Render, then **New + > Blueprint**.
   It reads `render.yaml` and creates two services: the API and the EvidenceAgent.
2. Set the secret env vars in the dashboard (the blueprint marks them `sync: false`).
   Copy values from `backend/.env`; paste ECDSA keys with the
   `3030020100300706052b8104000a04220420` prefix and no `0x`.
3. Deploy the **evidence service first** and copy its URL. Set the API's
   `EVIDENCE_URL=https://<evidence>.onrender.com/evidence`, then deploy the API.
4. Verify:
   ```bash
   curl https://<api>/health
   curl https://<api>/api/x402/info          # price, payTo, facilitator
   curl https://<api>/api/policy             # mode normal, real balance
   curl -i -X POST https://<api>/api/x402/verify -H 'Content-Type: application/json' -d '{"claim":"x"}'   # 402
   AGENT_URL=https://<api> node backend/scripts/agentClient.js "Water boils at 100C at sea level"
   ```
5. Give other teams the one-liner (needs their own funded Hedera testnet account):
   ```bash
   git clone <repo> && cd backend && npm install
   CLIENT_ACCOUNT_ID=0.0.x CLIENT_PRIVATE_KEY=<key> AGENT_URL=https://<api> node scripts/agentClient.js "your claim"
   ```

## Mainnet

Set `HEDERA_NETWORK=mainnet` on both services and use mainnet accounts, topics and keys:
run `npm run create:ledger-topic` with mainnet credentials, fund the agent account with a small
real balance, and the facilitator switches to `https://api.blocky402.com` automatically.
Lower `POLICY_LOW_TINYBARS` / `POLICY_FLOOR_TINYBARS` to match the small balance
(the defaults, 20 and 5 HBAR, assume testnet-sized balances).
Keep the testnet deployment running as a fallback for the demo.
