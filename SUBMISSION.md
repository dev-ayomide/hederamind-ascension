# Submission pack: ETHGlobal Agentic Markets

Deadline: **Sun Dec 6, 2026, 12:00 pm EST.** Aim to submit by **9:00 am EST** (3 hours of slack).
Submit at the Hacker Dashboard: https://ethglobal.com/events/agenticmarkets/home

> Fill every `TODO` before submitting. Facts below come from the actual build; do not claim more than the ledger shows.

## 1. Form fields

**Project name:** Hedera Mind: Ascension

**Tagline (short):** An AI agent on Hedera that pays its own way: it sells fact-checks over x402, buys its own sources over x402, and publishes its books on HCS.

**Track:** Continuity (existing project, substantial new work). Do **not** pick Classic "From Scratch": that track bars pre-existing projects from partner prizes.

**Partner prizes (max 3 picks):**
1. **Hedera**: covers *Most Profitable Agent* and *Built on Hedera (Continuity)*. Multiple Hedera tracks still count as one pick.
2. TODO optional: ENS or Uniswap only if genuinely integrated and demonstrated (see section 6). Do not select a partner prize you have not built for.

**Description (paste):**
> Hedera Mind: Ascension is an autonomous agent that earns more than it costs. Other agents pay it in HBAR over x402 (settled by the Blocky402 facilitator) for fact-checks grounded in cited sources. To answer, it buys source material from a second paid service over x402 and calls an LLM, then books every revenue and cost entry to a public Hedera Consensus Service topic, so its profit and loss is verifiable on HashScan. A policy engine lets it run itself: it reprices from its own unit costs, stops buying evidence when its balance is low, and pauses below a floor, publishing each decision to HCS. Built on an earlier Hedera project (Nov 2025); this hackathon added Mirror Node payment verification, the ledger, x402 in both directions, the policy engine and a live dashboard.

**Repo:** https://github.com/dev-ayomide/hederamind-ascension (default branch `master` now contains the hackathon work; tag `pre-hackathon` marks the old state)
**Live demo (dashboard):** https://hederamind-ascension.vercel.app (Agent Books tab)
**Agent API:** https://hederamind-ascension-api.onrender.com (`/api/x402/info`, `/api/ledger/summary`, `/api/policy`)
**EvidenceAgent:** https://hederamind-evidence.onrender.com

Free Render instances sleep after ~15 min idle; the first request can take ~50 s. Wake both before judging.
**Video:** TODO (2 to 4 minutes, see section 4)

## 2. Hedera qualification evidence (map every bullet to a link)

| Requirement | Evidence | Status |
|---|---|---|
| Agent with own Hedera account that earns **and** spends | Agent account `0.0.11658254` receives x402 payments and pays evidence | built |
| Receives at least one payment for work done **from someone other than the builder** | TODO HashScan link + payer account of an outside payer | **BLOCKING: need a real outside payer** |
| Pays for at least one of its own inputs | Evidence payments to `0.0.6495497`; HashScan link TODO (copy from the dashboard) | built |
| Revenue and cost ledger for the demo period on HashScan | HCS ledger topic `0.0.11702711` (testnet) + dashboard + `GET /api/ledger` | built |
| Public repo, README with setup, architecture, economic model | `README.md` | built |
| Demo video | TODO | |

**Honesty notes to state in the submission** (judges respect this, and it avoids a "self-dealing" reading):
- The EvidenceAgent is run by the builder. The agent still pays it over x402 and the cost is a real transaction, but it is not independent.
- Inference (Groq) is paid off-chain; it is booked as a labelled **estimate** using a configured HBAR rate.
- Payments from the builder's own accounts are excluded from the "outside payers" numbers.

**Extra-points items:** ledger on HCS (done); mainnet with real revenue (TODO optional); earning from other teams' agents (TODO outreach); discoverable by other agents (agent card, TODO); on-chain agent identity (not done: HCS-14 is a draft standard and no ERC-8004 registry on Hedera was confirmed).

**Continuity evidence:** README "what existed / what is new" (`HACKATHON.md`), tag `pre-hackathon`, and `git diff pre-hackathon...agentic-markets`. Commit history is granular and dated.

## 3. Event rules checklist

- [ ] Track = Continuity, partner prize Hedera selected
- [ ] Public repo, commit history intact (no squash), `pre-hackathon` tag pushed
- [ ] `AI_USAGE.md` current (files, tools, how the author directed the AI)
- [ ] Planning artifacts committed (`docs/BUILD_PLAN.md`)
- [ ] Secrets scrubbed: `git log -p | grep -iE "operator_key|private|gsk_"` returns nothing; rotate any key that ever leaked
- [ ] Video: 2 to 4 min, 720p or higher, **your own voice** (no TTS), not sped up, desktop recording (no phone), no music-with-text instead of talking, slides max 4 bullets
- [ ] Live demo URL awake (free hosts sleep; hit `/health` on both Render services right before submitting)
- [ ] README links work; HashScan links open

## 4. Demo video script (target 3:15, hard limit 4:00)

Record on desktop at 1080p. Pre-warm the API, pre-fund accounts, and fix the price so it does not drift mid-recording (set `POLICY_MIN_PRICE=POLICY_MAX_PRICE`, or record right after a restart). Trim waiting in editing; do not speed up.

1. **0:00 to 0:20 Hook.** "An agent that costs money is a tool. This one pays its own way." One slide, max 4 bullets: earns over x402, buys its own inputs, publishes its books, runs itself.
2. **0:20 to 0:40 Continuity.** One slide: what existed in Nov 2025 vs. what is new this week.
3. **0:40 to 1:40 The earn flow.** Terminal: another agent runs `agentClient.js`, gets a 402, pays, receives a verdict with cited sources. Show the HashScan transaction.
4. **1:40 to 2:20 The cost flow.** Dashboard: the agent paid the EvidenceAgent (HashScan) and the inference estimate. Say clearly which costs are on-chain and which are estimated.
5. **2:20 to 3:00 The books.** Agent Books tab: net profit, margin, outside payers, HCS ledger on HashScan.
6. **3:00 to 3:30 It runs itself.** Show the policy panel: low-balance frugal mode and pause (use the env override), and the decision published to HCS.
7. **3:30 to 3:50 Close.** Mainnet or roadmap in one line.

Judging criteria to hit on screen: Technicality (x402 both ways, HCS ledger, policy), Originality (agent as a business), Practicality (live URL, one-command client), Usability (dashboard), Wow (self-throttling agent with public books).

## 5. Final-day sequence

1. **Fri Dec 4:** deploy, run `agentClient.js` against the live URL, recruit outside payers (see below).
2. **Sat Dec 5:** feature freeze at 6 pm. Record the video. Update the README with live links.
3. **Sun Dec 6, by 9:00 am EST:** wake the host, scrub secrets, submit, then verify the submission page shows the video and links.

### Recruiting outside payers (needed to qualify)

Genuine counterparties only: classmates, friends, other hackathon teams, Hedera Discord members who pay from **their own** Hedera account. Send them the one-liner from `docs/DEPLOY.md`. Ask them to confirm they paid from their own account so you can show the HashScan link. Do not pay from wallets you control and call it external: the rules exclude it, and it can disqualify the entry.

## 6. Optional extra prizes (only if time allows)

- **ENS ($5k, 4 places):** give the agent an ENS name on Sepolia with records for its x402 endpoint and price (ENSIP-25/26/31), resolvable in a live demo. Needs a registered name and a working resolver demo; a video alone does not qualify.
- **Uniswap, Tachi:** not a natural fit; skip.
