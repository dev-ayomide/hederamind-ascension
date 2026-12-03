# AI Usage

Per the ETHGlobal rules, this file records where AI tools were used.

## Runtime AI (part of the product)
- Groq verifies claims (`backend/services/ai.service.js`). Pre-existing; the model is now
  `openai/gpt-oss-120b` because the original Llama model id was no longer available.

## Development assistance (hackathon work)
- **Claude Code (Claude Sonnet 5.5)** was used heavily during the hackathon for planning, drafting code
  and tests, debugging, deployment help, and documentation. Practically all new code in the
  `pre-hackathon...master` diff was drafted with Claude.
- **The author** chose the project, prize target and scope, made the product and trade-off decisions
  (e.g. honest labelling of estimated costs and of the builder-run EvidenceAgent), supplied and managed
  all credentials and accounts, ran and checked every live test on Hedera testnet, deployed the services,
  recorded the demo, and reviewed the changes.

| Area | Files | AI involvement |
|---|---|---|
| Planning and docs | `docs/BUILD_PLAN.md`, `docs/DEPLOY.md`, `docs/VIDEO_SCRIPT.md`, `docs/demo-slides.html`, `README.md`, `HACKATHON.md`, `SUBMISSION.md`, `AI_USAGE.md` | Drafted with Claude, directed and edited by the author |
| Payment verification | `backend/services/mirrorNode.service.js`, `marketplace.controller.js` (verification + ledger hooks) | Drafted with Claude, tests included |
| Ledger | `backend/services/ledger.service.js`, `api/routes/ledger.js`, `api/controllers/ledger.controller.js`, `scripts/createLedgerTopic.js` | Drafted with Claude, tests included |
| x402 earn side | `backend/services/x402.service.js`, `api/controllers/x402.controller.js`, `api/routes/x402.js`, `scripts/agentClient.js` | Drafted with Claude |
| x402 spend side | `backend/services/agentWallet.service.js`, `services/evidenceBuyer.service.js`, `evidence/server.js`, `services/evidence.service.js` | Drafted with Claude, tests included |
| Costs | `backend/services/inferenceCost.js`, changes in `services/ai.service.js` | Drafted with Claude, tests included |
| Policy engine | `backend/services/policy.service.js`, `services/policy.instance.js`, wiring in `api/server.js` | Drafted with Claude, tests included |
| Dashboard | `frontend/src/components/AgentBooks.tsx`, changes in `App.tsx`, `Header.tsx`, `services/api.ts` | Drafted with Claude |
| Deployment | `render.yaml` | Drafted with Claude |

Planning artifacts live in `docs/`. The build plan (`docs/BUILD_PLAN.md`) is the spec the work followed.
