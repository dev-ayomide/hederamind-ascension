import { PolicyEngine } from './policy.service.js';
import { ledgerService } from './ledger.service.js';
import { mirrorNodeService } from './mirrorNode.service.js';

/** The running agent's policy engine (reads its own account balance). */
export const policyEngine = new PolicyEngine({
  ledger: ledgerService,
  getBalance: () => mirrorNodeService.getAccountBalance(process.env.AGENT_ACCOUNT_ID),
  publish: (entry) => ledgerService.publishRaw(entry)
});
