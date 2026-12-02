# AI Usage

Per the ETHGlobal rules, this file records where AI tools were used.

## Runtime AI (part of the product)
- Groq (Llama 3.3 70B) verifies claims (`backend/services/ai.service.js`). Pre-existing.

## Development assistance (hackathon work)
- **Claude Code (Claude Sonnet 5.5)** assisted with the hackathon-period work: planning
  (`docs/BUILD_PLAN.md`), and drafting and reviewing code for the files listed below.
  The author directs scope, reviews every change, runs the code, and makes the final decisions.

| File | AI involvement |
|---|---|
| `docs/BUILD_PLAN.md` | Drafted with Claude, edited by the author |
| `HACKATHON.md`, `AI_USAGE.md` | Drafted with Claude |
| `backend/services/mirrorNode.service.js` | Drafted with Claude, tests included |
| `backend/services/ledger.service.js` | Drafted with Claude, tests included |
| `backend/api/routes/ledger.js`, `controllers/ledger.controller.js` | Drafted with Claude |
| `backend/scripts/createLedgerTopic.js` | Drafted with Claude, modelled on `createBadgeToken.js` |
| `marketplace.controller.js` (payment verification + ledger hooks) | Edited with Claude |

Planning artifacts live in `docs/`. Add any further spec or prompt files there.
