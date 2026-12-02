# Hedera Mind: Ascension

**An AI agent on Hedera that pays its own way.** It sells fact-checks over x402, buys its own
source material over x402, prices itself from its own costs, and publishes every revenue and cost
entry to a public HCS topic.

Built for **ETHGlobal Agentic Markets** (Hedera: *Most Profitable Agent*, with the *Built on Hedera*
continuity track). It extends the original Ascension project from Nov 2025.
See [HACKATHON.md](HACKATHON.md) for exactly what existed before and what is new,
and `git diff pre-hackathon...agentic-markets` for the full change set.

> Live demo, video and links: see [SUBMISSION.md](SUBMISSION.md).

---

## How the agent earns and pays

```
 other agents / teams ── POST /api/x402/verify ──▶  402 Payment Required (price from policy engine)
        │  pays HBAR over x402 (Blocky402 facilitator settles on Hedera)
        ▼
  TruthAgent  (own Hedera account)
     │   1. buys sources from EvidenceAgent over x402   ──▶ COST (on-chain)
     │   2. asks Groq (gpt-oss-120b), grounded in the sources ──▶ COST (off-chain, estimated)
     │   3. returns verdict + cited sources
     ▼
  Ledger ──▶ every entry published to an HCS topic, linked to HashScan
     ▼
  PolicyEngine: reads its own balance, reprices from unit cost, goes frugal or pauses
```

| Prize requirement | How it is met |
|---|---|
| Own Hedera account that earns **and** spends | Agent account receives x402 payments and pays the EvidenceAgent over x402 |
| Revenue from counterparties other than the builder | Entries from the builder's own accounts are flagged `external: false` and excluded from the headline "outside payers" figures. Payer identity comes from the Mirror Node, not from the client |
| Pays for at least one of its own inputs | Evidence lookups are paid on-chain; Groq inference is booked as a labelled off-chain estimate |
| Revenue and cost ledger viewable on HashScan | `GET /api/ledger`, the **Agent Books** dashboard tab, and the HCS ledger topic |
| Keeps running without top-ups | Policy engine: price from cost at a target margin, frugal mode on low balance, pause below a floor |
| Extra: ledger on HCS | Yes, and the ledger can be rebuilt from the topic after a restart |

## Economic model

- **Revenue:** one price per verification, set by the policy engine. Starts at 0.01 HBAR.
- **Costs per call:** evidence lookup 0.002 HBAR (on-chain, x402) plus Groq inference
  (about 0.0005 to 0.002 HBAR equivalent, estimated from token usage).
- **Pricing rule:** `price = unit cost / (1 − target margin)` (default 60%), clamped to a min and max,
  moving at most 25% per evaluation, +10% when demand is high, −10% when idle.
- **Self-management:** below `POLICY_LOW` HBAR it stops buying evidence (cheaper path); below
  `POLICY_FLOOR` HBAR it returns 503 *before* asking for payment. Each decision is published to HCS.
- **Guardrails on spending:** a per-purchase cap, enforced both by our own check and inside the x402
  client, plus an optional payee allowlist.

### What is estimated, and what is not

- Revenue and evidence costs are **real Hedera transactions**, verified against the Mirror Node.
- **Inference cost is an estimate.** Groq is paid off-chain in USD; we convert token usage to HBAR at a
  configured rate (`HBAR_USD`, a placeholder on testnet). It is labelled "estimate" everywhere.
- The **EvidenceAgent is run by the same builder** (separate process and payee account). The agent still
  pays it over x402 and the cost is real, but it is not an independent third party. Point `EVIDENCE_URL`
  at any other x402 seller to use one.

## Run it

```bash
cd backend && cp .env.example .env     # then fill in the values
npm install
npm run create:ledger-topic            # once; put the id in LEDGER_TOPIC_ID
npm run evidence                       # EvidenceAgent on :3003
npm start                              # API on :3002

# pay the agent from any funded Hedera testnet account:
CLIENT_ACCOUNT_ID=0.0.x CLIENT_PRIVATE_KEY=<key> node scripts/agentClient.js "Water boils at 100C at sea level"

cd ../frontend && npm install && npm run dev    # dashboard on :5173
npm test --prefix ../backend                    # unit tests
```

Deployment (Render) and mainnet notes: [docs/DEPLOY.md](docs/DEPLOY.md).
Key format notes (ECDSA keys from the Hedera portal need a DER prefix): `backend/.env.example`.

## API

| Endpoint | Description |
|---|---|
| `POST /api/x402/verify` | **Paid** (x402, HBAR). Body `{ "claim": "..." }`. Returns verdict, reasoning, cited sources |
| `GET /api/x402/info` | Free discovery: price, payee, network, facilitator |
| `GET /api/ledger`, `/api/ledger/summary` | Revenue and cost entries with HashScan links; P&L summary |
| `GET /api/policy` | Current mode, price, balance, recent self-decisions |

## What is new in this hackathon

See [HACKATHON.md](HACKATHON.md). In short: Mirror Node payment verification (the old flow trusted a
client-supplied transaction id), the HCS-backed revenue and cost ledger, x402 paywall and client, the
EvidenceAgent and on-chain cost side, inference cost metering, the policy engine, and the dashboard.

Also fixed: the original code's Groq model id was unavailable and it silently fell back to canned
mock verdicts. The paid path now fails closed (HTTP 502, no charge) instead of serving a mock.

## Pre-existing (before the hackathon)

Truth/Badge agents, the marketplace with 70/20/10 revenue split, HTS NFT badges, the ERC-8004-style
registry contract, and the original React frontend. Frozen at tag `pre-hackathon`.

## AI usage

See [AI_USAGE.md](AI_USAGE.md). Planning artifacts are in [docs/](docs/).

## Layout

```
backend/api/            Express routes and controllers (x402, ledger, policy, legacy marketplace)
backend/services/       ledger, policy, mirror node, x402, agent wallet, evidence, inference cost
backend/evidence/       the EvidenceAgent (sells source lookups over x402)
backend/scripts/        create ledger topic, agent client, legacy scripts
frontend/               React dashboard (Agent Books tab)
docs/                   build plan and deployment notes
```

## Known limitations

- Price state is in memory and resets on restart, then re-converges.
- The legacy marketplace flow still has a mock-verification fallback (flagged `mock: true`).
- On testnet the HBAR/USD rate used for the inference estimate is a placeholder.
- A free-tier host sleeps when idle; wake it before judging.
