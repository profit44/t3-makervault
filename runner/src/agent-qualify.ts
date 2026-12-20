import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  getNodeUrl,
  invoke,
  setEnvironment,
  withContractVersion,
} from "@terminal3/t3n-sdk";
import {
  EXAMPLES_DIR,
  WIT_FUNCTIONS,
  getT3Env,
  requireEnv,
} from "./config.js";

async function main() {
  const env = getT3Env();
  setEnvironment(env);
  const baseUrl = getNodeUrl();
  const agentApiKey = requireEnv("T3N_AGENT_API_KEY");
  const contractName = requireEnv("T3N_CONTRACT_NAME");
  const buyerDid = requireEnv("T3N_BUYER_DID");

  const runMilestone = process.argv.includes("--milestone");
  const fnName = runMilestone
    ? WIT_FUNCTIONS.VERIFY_MILESTONE_RELEASE
    : WIT_FUNCTIONS.QUALIFY_COMMISSION;
  const inputFile = runMilestone ? "milestone_release.json" : "commission_quote.json";
  const payload = JSON.parse(await readFile(resolve(EXAMPLES_DIR, inputFile), "utf8"));

  console.log(`Stateless agent invoke() -> ${contractName}::${fnName} for buyer ${buyerDid}`);

  const verdict = await withContractVersion(baseUrl, contractName, (contractVersion) =>
    invoke({
      baseUrl,
      apiKey: agentApiKey,
      request: {
        contract_id: contractName,
        contract_version: contractVersion,
        function_name: fnName,
        pii_did: buyerDid,
        input: payload,
      },
    }),
  );

  console.log("Zero-PII enclave verdict:");
  console.log(JSON.stringify(verdict, null, 2));
}

main().catch((err) => {
  console.error("agent-qualify failed:", err);
  process.exit(1);
});
