/**
 * Creates the public HCS topic that holds the agent's revenue and cost ledger.
 *
 * Run ONCE per network, then put the printed id in backend/.env as LEDGER_TOPIC_ID.
 * The topic has no submit key, so anyone can write to it; the API only trusts
 * entries it can verify, and every entry is checkable on HashScan.
 * Add a submit key later if you want only the agent to write.
 *
 * Usage: npm run create:ledger-topic
 * Network: HEDERA_NETWORK=testnet|mainnet (default testnet)
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { Client, PrivateKey, TopicCreateTransaction } from '@hashgraph/sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

async function main() {
  const operatorId = process.env.OPERATOR_ID;
  const operatorKey = process.env.OPERATOR_KEY;
  const network = process.env.HEDERA_NETWORK || 'testnet';

  if (!operatorId || !operatorKey) {
    console.error('❌ Set OPERATOR_ID and OPERATOR_KEY in backend/.env');
    process.exit(1);
  }
  if (process.env.LEDGER_TOPIC_ID) {
    console.log(`✅ LEDGER_TOPIC_ID already set: ${process.env.LEDGER_TOPIC_ID} (nothing created)`);
    return;
  }

  const client = (network === 'mainnet' ? Client.forMainnet() : Client.forTestnet())
    .setOperator(operatorId, PrivateKey.fromString(operatorKey));

  console.log(`\n🧾 Creating ledger topic on ${network}...`);
  const response = await new TopicCreateTransaction()
    .setTopicMemo('Hedera Mind Ascension: agent revenue and cost ledger')
    .execute(client);
  const receipt = await response.getReceipt(client);
  const topicId = receipt.topicId.toString();

  console.log(`\n✅ Ledger topic created: ${topicId}`);
  console.log(`🔗 https://hashscan.io/${network}/topic/${topicId}`);
  console.log(`\nAdd to backend/.env:\nLEDGER_TOPIC_ID=${topicId}\n`);
  client.close();
}

main().catch((error) => {
  console.error('❌ Failed:', error.message);
  process.exit(1);
});
