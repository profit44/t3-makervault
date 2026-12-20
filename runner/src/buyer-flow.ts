import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  fanOutGrant,
  getContractVersion,
  type BoundGrant,
} from "@terminal3/t3n-sdk";
import {
  AGENT_DELEGATED_FUNCTIONS,
  EXAMPLES_DIR,
  WIT_FUNCTIONS,
  connectWithKey,
  contractNameForTenant,
  requireEnv,
} from "./config.js";

async function main() {
  const buyerKey = process.env.T3N_BUYER_KEY?.trim() || requireEnv("T3N_API_KEY");
  const session = await connectWithKey(buyerKey);
  const contractName = process.env.T3N_CONTRACT_NAME?.trim() || contractNameForTenant(session.did);
  const contractVersion = await getContractVersion(session.nodeUrl, contractName);

  console.log(`Buyer DID: ${session.did}`);
  console.log(`Contract: ${contractName}@${contractVersion}`);

  if (process.argv.includes("--store")) {
    const profilePath = process.env.BUYER_PROFILE_PATH || resolve(EXAMPLES_DIR, "buyer_profile.json");
    const profile = JSON.parse(await readFile(profilePath, "utf8"));
    const res = await session.client.executeAndDecode({
      contract_id: contractName,
      contract_version: contractVersion,
      function_name: WIT_FUNCTIONS.STORE_PROFILE,
      input: profile,
    });
    console.log("store-profile result:", res);
  }

  if (process.argv.includes("--grant")) {
    const agentDid = requireEnv("T3N_AGENT_DID");
    const grants = fanOutGrant<BoundGrant>(
      {
        grantee: agentDid,
        contract_id: contractName,
        scopes: [],
        allowed_hosts: [],
      },
      [...AGENT_DELEGATED_FUNCTIONS],
    );
    await session.client.updateMemberDelegation(grants);
    console.log(
      `Granted ${agentDid} scoped access ONLY to [${AGENT_DELEGATED_FUNCTIONS.join(", ")}] on ${contractName}`,
    );
    console.log("store-profile and forget-profile remain strictly off-limits to agents.");
  }

  if (process.argv.includes("--forget")) {
    const res = await session.client.executeAndDecode({
      contract_id: contractName,
      contract_version: contractVersion,
      function_name: WIT_FUNCTIONS.FORGET_PROFILE,
      input: {},
    });
    console.log("forget-profile result:", res);
  }
}

main().catch((err) => {
  console.error("buyer-flow failed:", err);
  process.exit(1);
});
