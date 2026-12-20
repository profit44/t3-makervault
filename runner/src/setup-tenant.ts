import { readFile } from "node:fs/promises";
import { TenantClient } from "@terminal3/t3n-sdk";
import {
  CONTRACT_TAIL,
  CONTRACT_VERSION,
  WASM_ARTIFACT_PATH,
  connectWithKey,
  contractNameForTenant,
  requireEnv,
} from "./config.js";

async function main() {
  const apiKey = requireEnv("T3N_API_KEY");
  const session = await connectWithKey(apiKey);
  const tenantDid = session.did;
  const contractName = contractNameForTenant(tenantDid);

  console.log(`Connected to T3N (${session.env}) at ${session.nodeUrl}`);
  console.log(`Tenant DID: ${tenantDid}`);

  const tenant = new TenantClient({
    t3n: session.client,
    baseUrl: session.nodeUrl,
    tenantDid,
  });

  await tenant.tenant.me();
  console.log("TenantClient verified via tenant.tenant.me()");

  // 1. Register compiled Rust->WASM TEE contract
  const wasm = await readFile(WASM_ARTIFACT_PATH);
  let contractId: number | undefined = process.env.T3N_CONTRACT_ID
    ? Number(process.env.T3N_CONTRACT_ID)
    : undefined;

  if (!contractId) {
    const reg = await tenant.contracts.register({
      tail: CONTRACT_TAIL,
      version: CONTRACT_VERSION,
      wasm: new Uint8Array(wasm),
    });
    contractId = reg.contract_id;
    console.log(`Registered ${contractName}@${CONTRACT_VERSION} as contract_id=${contractId}`);
  } else {
    console.log(`Using existing T3N_CONTRACT_ID=${contractId}`);
  }

  // 2. Provision private KV map accessible ONLY to this TEE contract
  try {
    await tenant.maps.create({
      tail: CONTRACT_TAIL,
      visibility: "private",
      readers: { only: [contractId] },
      writers: { only: [contractId] },
    });
    console.log(`Created private KV map z:...:${CONTRACT_TAIL} scoped strictly to contract ${contractId}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("already exists")) {
      console.log(`KV map ${CONTRACT_TAIL} already exists; keeping existing ACL.`);
    } else {
      throw err;
    }
  }

  // 3. Create or reuse organisation
  let orgDid = process.env.T3N_ORG_DID?.trim();
  if (!orgDid) {
    const existingOrgs = await session.client.myOrgs();
    if (existingOrgs.length > 0) {
      orgDid = existingOrgs[0].value;
      console.log(`Reusing existing organisation: ${orgDid}`);
    } else {
      const created = await session.client.createOrganisation("MakerVault Workshop");
      orgDid = created.value;
      console.log(`Created organisation: ${orgDid}`);
    }
  }

  // 4. Create & fund the MakerVault Quote Agent if not yet provisioned
  let agentDid = process.env.T3N_AGENT_DID?.trim();
  let agentApiKey = process.env.T3N_AGENT_API_KEY?.trim();
  if (!agentDid || !agentApiKey) {
    const agent = await session.client.createAgent(orgDid, "MakerVault Quote Agent");
    agentDid = agent.agentDid.value;
    agentApiKey = agent.apiKey;
    // Fund agent with 5 test credits (5_000_000 base units) from tenant balance
    await session.client.fundAgent(agentDid, 5_000_000, {
      note: "MakerVault Quote Agent initial credits",
    });
    console.log(`Created & funded agent ${agentDid}`);
    console.log("IMPORTANT: Save T3N_AGENT_API_KEY securely — Terminal 3 shows it once.");
  }

  console.log("\n--- Export these into runner/.env ---");
  console.log(`T3N_ORG_DID=${orgDid}`);
  console.log(`T3N_CONTRACT_ID=${contractId}`);
  console.log(`T3N_CONTRACT_NAME=${contractName}`);
  console.log(`T3N_AGENT_DID=${agentDid}`);
  console.log(`T3N_BUYER_DID=${tenantDid}`);
  if (agentApiKey) {
    console.log(`T3N_AGENT_API_KEY=<saved-from-agent-creation>`);
  }
}

main().catch((err) => {
  console.error("setup-tenant failed:", err);
  process.exit(1);
});
