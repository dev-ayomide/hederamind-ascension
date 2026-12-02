# Ascension: Build Plan for ETHGlobal Agentic Markets (Hedera)

Deadline: **Sunday Dec 6, 2026, 12:00 pm EST.** Today is Wed Dec 2, so there are about 4 days.
Target: **Most Profitable Agent ($7k)** + **Built on Hedera Continuity ($1k)**. Select Hedera as one of your max-3 partner prizes (multiple Hedera tracks still count as one pick).

## 0. Rules that can sink you (do these first)

1. **Enter the Continuity track, not Classic.** The event rules say pre-existing projects on the Classic track don't qualify for partner prizes or Finalist. Ascension was built in Nov 2025, so Continuity is the only valid route. Check the submission form tracks tonight.
2. **Commit history matters.** Large single commits can disqualify. Work on a fresh branch (`agentic-markets`) in small commits. Tag the last pre-hackathon commit (`84cc7f2`) as `pre-hackathon` so judges can diff against it.
3. **README must split "Existed before" vs "New in this hackathon"**, with the diff link `pre-hackathon...main`.
4. **AI attribution.** Add an `AI_USAGE.md` stating which files Claude/others helped with. If you use specs or plans (this file counts), commit them.
5. **Demo video 2-4 minutes**, 720p+, your own voice (no TTS), not sped up, not recorded on a phone.
6. **Revenue must come from counterparties other than you.** Your own wallets don't count. This is the hardest requirement (see Phase 4).

## 1. What exists vs. what's missing

Existing (from repo inspection):
- Express backend with `TruthAgent`, `BadgeAgent`, `AgentCoordinator`
- `hedera.service.js` (HCS submit, HBAR transfers), `agentRegistry.service.js` + `AgentRegistry.sol` (testnet `0.0.7286827`), HTS badge token
- Marketplace: buyer pays HBAR from a wallet, then posts `transactionId`; the 70/20/10 split is paid out
- Groq (Llama 3.3 70B) for verification, React/Vite frontend, deployed on Vercel + Render
- Storage is **JSON files in `data/`**. This is a problem on Render (ephemeral disk), so the ledger must not live there.

Gaps vs. the prize rubric:

| Rubric requirement | Today | Gap |
|---|---|---|
| Agent has own Hedera account that earns | Operator account receives payments | Dedicated agent account + key |
| Agent pays for its own inputs | None | **Add an on-chain cost side** |
| Revenue from non-builder counterparties | Demo buyers are your wallets | **Open x402 API for other agents/teams** |
| Revenue and cost ledger on HashScan | Sales in `sales.json` | **Ledger service + HCS topic** |
| Runs without top-ups | Manual | Budget/pricing policy loop |
| Extras: mainnet, HCS ledger, ERC-8004/HCS-14, discoverable | Partial (ERC-8004-style) | Upgrade each |

## 2. Target architecture (new work)

```
other agents / teams ──HTTP 402──> /api/x402/verify  (price in HBAR/USDC)
                                       │ payment settled via Blocky402 facilitator
                                       ▼
                               TruthAgent (own Hedera acct)
                                │  ├─ pays EvidenceAgent (x402) for sources   ← COST (on-chain)
                                │  └─ Groq inference                          ← COST (metered, accounted)
                                ▼
                          LedgerService ──> HCS ledger topic (every revenue/cost entry)
                                │
                                ▼
                  PolicyEngine: reprice / throttle / graceful shutdown by balance
                                ▼
                  Dashboard: P&L, balance, HashScan links per entry
```

## 3. Schedule

### Day 1, Wed Dec 2 (tonight) to Thu Dec 3: foundations
- [ ] Create branch `agentic-markets`; tag `pre-hackathon`. Start `README` with the Existed/New skeleton and an `AI_USAGE.md`.
- [ ] Create a **dedicated TruthAgent Hedera account** (separate from operator/treasury) and a fresh HCS **ledger topic**. Record IDs in `.env.example`.
- [ ] Build `backend/services/ledger.service.js`:
  - `recordRevenue({txId, payer, amount, memo})`, `recordCost({txId, payee, amount, category})`
  - Persist in a DB, not JSON files. Use SQLite on a Render persistent disk, or Postgres/Supabase free tier.
  - Publish each entry to HCS as compact JSON (`{type, txId, amountTinybar, counterparty, ts}`).
- [ ] Verify revenue entries against the **Mirror Node** by transaction ID (don't trust the client). Reject payments from the builder's own accounts (an allowlist flag) so the ledger is honest.
- [ ] Move existing `sales.json` flow onto the ledger so old marketplace sales still work.

### Day 2, Thu Dec 3 to Fri Dec 4 morning: x402 revenue and on-chain cost
- [ ] **x402 paywall** `POST /api/x402/verify`: returns 402 with price and pay-to account, accepts `X-PAYMENT`, settles through the Blocky402 facilitator (docs on the prize page). Check the facilitator's exact payload and supported asset (HBAR vs USDC) first. I haven't verified the API, so read the docs before coding.
- [ ] **Paying client** (`scripts/agentClient.js`) that calls the endpoint and pays. This is also what you hand to other teams.
- [ ] **Cost side, on-chain:** make TruthAgent *buy* evidence before answering:
  - Option A (preferred): call a **third-party x402 data service** on Hedera (ask in Hedera Discord who has one). A true outside input scores best.
  - Option B: build a small `EvidenceAgent` (own account) that sells web/source lookups via x402. TruthAgent pays it per claim. Be upfront in the README that you own it.
  - Either way, `recordCost` for each payment.
- [ ] **Inference cost accounting:** meter Groq tokens per request, convert to an HBAR-equivalent using a configured rate, and log it as an off-chain cost line, labelled clearly. Don't claim it's on-chain.
- [ ] Margin check: price per claim > evidence cost + inference cost. Show per-request margin in the ledger.

### Day 3, Fri Dec 4: autonomy, identity, counterparties
- [ ] **PolicyEngine** (runs on a timer): reads balance, 24h P&L and request rate, and then
  - raises price when demand is high or margin is thin,
  - skips paid evidence (falls back to cheaper path) when balance is low,
  - pauses the endpoint gracefully below a floor and logs the decision to HCS.
- [ ] **Identity:** move the registry from "ERC-8004-style" to proper **ERC-8004** (or HCS-14) registration, with the agent card including the x402 endpoint and price. Extra points item.
- [ ] **Discoverability:** publish the agent card/endpoint where other agents can find it (UCP or a directory, per the prize page). Post the endpoint and `agentClient.js` in the Hedera Discord and the hackathon chat and ask teams to call it.
- [ ] **Mainnet:** deploy with a small real balance (a few HBAR). One real mainnet sale from an outside party is worth more than 100 testnet ones. Keep the testnet path as fallback.
- [ ] Get **at least 3 distinct outside payers** if possible. Save their account IDs and HashScan links.

### Day 4, Sat Dec 5: dashboard, docs, video
- [ ] **Dashboard** (replace/extend `LiveStats`): balance, revenue, cost, margin, per-entry rows linking to HashScan, a live HCS ledger feed, and a "policy decisions" log.
- [ ] **README**: setup, architecture diagram, economic model (pricing, unit economics, policy rules), Existed/New split with diff link, AI usage, honest limitations.
- [ ] **Feature freeze at ~6 pm Sat.** Remaining time is for bugs only.
- [ ] Record the **demo video** (script below). Re-record if needed.

### Day 5, Sun Dec 6: submit early
- [ ] Final deploy check, repo public, secrets scrubbed (`git log -p | grep -i key`; rotate any exposed key).
- [ ] **Submit by 9:00 am EST** (3 hours of slack). Select Continuity track, partner prize **Hedera** (plus up to 2 others only if truly integrated).
- [ ] In the Hedera submission text, map every qualification bullet to evidence (HashScan links).

## 4. Qualification checklist (map to evidence)

| Requirement | Evidence to link |
|---|---|
| Own Hedera account that earns **and** spends | Agent account on HashScan |
| ≥1 payment for work from a non-builder | HashScan tx + payer account, ledger row |
| Pays ≥1 of its own inputs | HashScan tx to evidence provider, ledger row |
| Revenue/cost ledger for demo period, viewable on HashScan | HCS topic ID + dashboard |
| Public repo + README (setup, architecture, economics) | Repo link |
| Demo ≤ 5 min (ETHGlobal: **2-4 min**) | Video |
| Continuity: new work clearly separated | README section + `pre-hackathon...main` diff |

## 5. Demo video script (target 3:30)

1. **0:00-0:20** Problem and pitch: "An AI agent that earns more than it costs." No long backstory.
2. **0:20-1:00** Show the agent account and the ledger starting state. Explain what existed before vs. what's new (one slide, ≤4 bullets).
3. **1:00-2:00** Another agent (a different account, ideally another team) calls the endpoint, gets a 402, pays, receives a verified claim. Show the HashScan tx.
4. **2:00-2:40** Agent buys evidence (cost tx on HashScan) and pays Groq inference (metered). Show margin on that request.
5. **2:40-3:20** Dashboard: revenue vs. cost, HCS ledger, and the PolicyEngine repricing or throttling as the balance moves.
6. **3:20-3:30** Mainnet proof and roadmap in one line.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| No outside counterparties before deadline | Start outreach **Day 2**, not Day 4. Make `agentClient.js` a one-command call. Offer a small free-credit airdrop so teams can try it. |
| x402/Blocky402 integration takes longer than expected | Timebox to 6 hours. Fallback: HBAR "pay then post txId", which already works, with Mirror Node verification. Label it clearly. |
| Revenue looks self-dealt | Allowlist-flag all your own accounts; only external payers count in the headline numbers. |
| Render free tier sleeps or loses disk | Use a hosted DB; ping health endpoint; keep a local demo recording as backup. |
| Verification quality ("LLM says TRUE") looks weak | Add evidence citations in the response. This is also why the agent buys sources. |
| Exposed secrets in public repo | Scrub before submitting; the README already shows a treasury ID, so check `.env` handling. |
| Single big commits | Commit after every checklist item. |

## 7. Priority if time runs short (cut from the bottom)

1. Ledger + HCS publishing + Mirror Node verification (must have)
2. Cost side (paid evidence) + margin display (must have)
3. x402 paywall + client (must have; fallback allowed)
4. At least one real outside payer (must have for a strong placing)
5. PolicyEngine (adaptive behaviour: strong differentiator)
6. Dashboard polish and video
7. Mainnet run
8. ERC-8004 / HCS-14 / directory listing (extras)
