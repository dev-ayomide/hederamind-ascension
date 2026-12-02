# ETHGlobal Agentic Markets: Continuity Submission

Track: **Continuity** (Built on Hedera). Prize target: **Most Profitable Agent** (Hedera).

Goal: turn Hedera Mind: Ascension from a demo marketplace into an agent that **pays its own way**:
it earns from outside counterparties, pays for its own inputs, and publishes a verifiable
revenue and cost ledger.

## What existed before the hackathon

Frozen at git tag [`pre-hackathon`](../../tree/pre-hackathon) (commit `84cc7f2`, Nov 2025).
Diff everything new with `git diff pre-hackathon...agentic-markets`.

- TruthAgent / BadgeAgent / AgentCoordinator (Groq Llama 3.3 70B verification)
- Marketplace: buyers pay 0.01 HBAR, 70/20/10 revenue split, NFT badges every 5 purchases
- ERC-8004-style `AgentRegistry` contract (testnet `0.0.7286827`) and HTS badge token (`0.0.7288739`)
- React/Vite frontend, Express backend, JSON-file storage, HCS logging of purchases

## What is new in this hackathon

Updated as work lands (see commit history for the order).

| Area | Status | Notes |
|---|---|---|
| Mirror Node payment verification | Done (Day 1) | Payments are checked on-chain; before, the buyer-supplied `transactionId` was trusted |
| Revenue and cost ledger | Done (Day 1) | Append-only, deduplicated, published to an HCS topic, rebuildable from the topic |
| Ledger API (`/api/ledger`) | Done (Day 1) | Entries and P&L summary |
| Dedicated ledger topic script | Done (Day 1) | `npm run create:ledger-topic` |
| x402 paywall + client | Done (Day 2) | `POST /api/x402/verify` in HBAR via Blocky402; `scripts/agentClient.js` for other agents |
| On-chain cost side (paid evidence) | Done (Day 2) | Agent buys sources from the EvidenceAgent over x402, with a spend cap and payee allowlist. The EvidenceAgent is run by the builder (said openly) |
| Inference cost | Done (Day 2) | Groq cost booked as a labelled OFF-CHAIN ESTIMATE |
| Groq model fix | Done (Day 2) | The old model id was unavailable and silently fell back to mock verdicts; the paid path never serves mocks |
| Pricing/budget policy engine | Done (Day 3) | Price follows unit cost at a target margin; low balance drops paid evidence; balance below a floor pauses. Every decision is published to HCS. `GET /api/policy` |
| ERC-8004 / HCS-14 identity, mainnet | Planned | Day 3 |
| Dashboard | Planned | Day 4 |

Full plan: [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md).

## Honest notes

- Revenue from the builder's own accounts is flagged `external: false` and excluded from headline numbers.
- Costs that are not paid on-chain (e.g. Groq inference) will be labelled as off-chain, estimated costs.
