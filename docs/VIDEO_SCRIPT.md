# Demo video: run sheet and word-for-word script

Target **3:20**. Hard limits: 2 to 4 minutes, 720p or higher, your own voice, not sped up, recorded on a computer.
Read the lines naturally. You can change words; keep the claims true.

## Before you press record (10 minutes)

1. Wake the services: open https://hederamind-ascension-api.onrender.com/health and https://hederamind-evidence.onrender.com. Wait until both show JSON.
2. Warm-up call in the terminal (not recorded), from `backend/`:
   `node scripts/agentClient.js "Mount Everest is the tallest mountain above sea level"`
3. Refresh the dashboard: https://hederamind-ascension.vercel.app. Agent Books should show numbers and the price **0.0100 ℏ**.
4. Arrange your windows: browser on the left, terminal on the right (or full-screen each and switch with Cmd+Tab).
5. Browser tabs, left to right:
   1. Slides: `docs/demo-slides.html` (press **F** for full screen, arrows to move)
   2. Dashboard: https://hederamind-ascension.vercel.app
   3. HCS ledger topic: https://hashscan.io/testnet/topic/0.0.11702711
   4. Repo: https://github.com/dev-ayomide/hederamind-ascension
6. Terminal: `cd` into `hederamind-ascension/backend`, clear the screen, and type (do not press Enter yet):
   `node scripts/agentClient.js "The Great Wall of China is visible from the Moon"`
   Make the terminal font large (Cmd and +).
7. Close notifications (Do Not Disturb). Record with QuickTime (File, New Screen Recording, choose your microphone) or OBS at 1080p.

## The script

### Part 1 · 0:00 to 0:20 · Slide 1 (title)
**Do:** Slides tab, full screen, slide 1.
**Say:**
> "An agent that costs money to run is a tool. An agent that earns more than it costs is a business.
> This is Hedera Mind: Ascension, an AI fact-checking agent that pays its own way on Hedera."

### Part 2 · 0:20 to 0:40 · Slide 2 (before vs new)
**Do:** Right arrow to slide 2.
**Say:**
> "I first built this in November as a claim-checking marketplace. This week I turned it into a self-funding agent:
> it gets paid over x402, it pays for its own inputs over x402, every payment goes into a public ledger on Hedera,
> and a policy engine lets it manage itself. Everything new is documented in the repo."

### Part 3 · 0:40 to 1:35 · The agent earns (terminal)
**Do:** Switch to the terminal and press Enter. While it runs, point at each line as it appears.
**Say:**
> "Here another agent calls my API with a claim: the Great Wall of China is visible from the Moon.
> My server answers 402 Payment Required with its price, 0.01 HBAR, and its own Hedera account.
> The client signs the payment, and the Blocky402 facilitator settles it on Hedera.
> The answer comes back: FALSE, with the reasoning and the sources it used."

**Do:** Cmd-click the HashScan link at the bottom of the output. The transaction opens.
**Say:**
> "And here is that payment on HashScan: a real transaction to the agent's own account."

*(If the call is slow, keep talking or stay silent and cut the wait in editing. Do not speed up.)*

### Part 4 · 1:35 to 2:15 · The agent pays (dashboard, Latest transactions)
**Do:** Dashboard tab, refresh, scroll to **Latest transactions**.
**Say:**
> "Before answering, the agent bought its source material from a second paid service, again over x402.
> That's this evidence line: a real on-chain cost, and here's its HashScan proof."

**Do:** Point at the **inference estimate** row.
**Say:**
> "The AI model is paid off-chain, so the agent books that cost as a clearly labelled estimate.
> I'm not hiding any costs."

### Part 5 · 2:15 to 2:50 · The books (dashboard top + HCS topic)
**Do:** Scroll to the top cards: Net profit, Revenue, Costs, Outside payers.
**Say:**
> "These are the agent's books: revenue, costs, net profit and margin.
> Payments from my own test accounts are marked and excluded from 'outside payers', so only real customers count."

**Do:** Click **Ledger on HashScan** (or switch to the HCS topic tab) and scroll the messages.
**Say:**
> "Every entry is also published to a public Hedera Consensus Service topic, so anyone can audit the agent's books
> without trusting my server."

### Part 6 · 2:50 to 3:20 · It runs itself (dashboard, Agent status)
**Do:** Back to the dashboard, scroll to **Agent status and self-management**.
**Say:**
> "The agent manages itself. It reads its own balance, sets its price from its real costs at a target margin,
> stops buying evidence when money gets low, and pauses before taking payment if it drops below a safety floor.
> Each of those decisions is published to the same HCS topic. Right now it's in normal mode."

### Part 7 · 3:20 to 3:35 · Slide 3 (close)
**Do:** Slides tab, slide 3.
**Say:**
> "It's live on Hedera testnet and open source, and any agent can pay it with one command.
> Next step is mainnet with real revenue. Thank you."

## After recording

- Trim the start and end, and cut any waiting. Check the length is between 2:00 and 4:00.
- Export at 1080p (or at least 720p). Upload to the submission form.
- Listen once at normal speed: if anything you said is not true on screen, re-record that part.

## If something goes wrong on camera

| Problem | What to do |
|---|---|
| Call hangs on the first try | The host was asleep. Stop, wait a minute, re-record that part |
| `HTTP 503 Agent paused` | The balance policy paused it. Tell me; do not record |
| Evidence shows `skipped` | Still fine: say "this time the agent answered without buying sources" |
| Price is not 0.0100 ℏ | The pin did not apply; tell me |
