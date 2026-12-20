import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  T3nClient,
  TenantClient,
  fanOutGrant,
  invoke,
  loadWasmComponent,
  resolveTrustAnchor,
  withContractVersion,
  type BoundGrant,
} from "@terminal3/t3n-sdk";
import {
  AGENT_DELEGATED_FUNCTIONS,
  EXAMPLES_DIR,
  WASM_ARTIFACT_PATH,
  contractNameForTenant,
  previewQualifyCommission,
  previewVerifyMilestone,
  type BuyerProfile,
  type CommissionQuoteRequest,
  type MilestoneReleaseRequest,
} from "../src/config.js";

test("Terminal 3 ADK SDK exports required classes and helpers", () => {
  assert.equal(typeof T3nClient, "function");
  assert.equal(typeof TenantClient, "function");
  assert.equal(typeof fanOutGrant, "function");
  assert.equal(typeof invoke, "function");
  assert.equal(typeof loadWasmComponent, "function");
  assert.equal(typeof resolveTrustAnchor, "function");
  assert.equal(typeof withContractVersion, "function");
});

test("compiled Rust->WASM TEE contract artifact exists with valid WASM magic header", async () => {
  const bytes = await readFile(WASM_ARTIFACT_PATH);
  assert.ok(bytes.length > 50_000, `expected compiled wasm > 50KB, got ${bytes.length}`);
  assert.deepEqual(Array.from(bytes.subarray(0, 4)), [0x00, 0x61, 0x73, 0x6d]);
});

test("fanOutGrant builds exact one-function-per-grant delegation for MakerVault agent", () => {
  const contractName = contractNameForTenant("did:t3n:abcdef0123456789abcdef0123456789abcdef01");
  assert.equal(contractName, "z:abcdef0123456789abcdef0123456789abcdef01:maker-vault");

  const grants = fanOutGrant<BoundGrant>(
    {
      grantee: "did:t3n:1111111111111111111111111111111111111111",
      contract_id: contractName,
      scopes: [],
      allowed_hosts: [],
    },
    [...AGENT_DELEGATED_FUNCTIONS],
  );

  assert.equal(grants.length, 2);
  assert.deepEqual(
    grants.map((g) => g.function),
    ["qualify-commission", "verify-milestone-release"],
  );
  // Ensure store-profile and forget-profile are never delegated to agents
  assert.ok(!grants.some((g) => g.function === "store-profile" || g.function === "forget-profile"));
});

test("example payloads evaluate with zero PII leakage", async () => {
  const profile = JSON.parse(await readFile(resolve(EXAMPLES_DIR, "buyer_profile.json"), "utf8")) as BuyerProfile;
  const quote = JSON.parse(await readFile(resolve(EXAMPLES_DIR, "commission_quote.json"), "utf8")) as CommissionQuoteRequest;
  const milestone = JSON.parse(await readFile(resolve(EXAMPLES_DIR, "milestone_release.json"), "utf8")) as MilestoneReleaseRequest;

  const qVerdict = previewQualifyCommission(profile, quote);
  assert.equal(qVerdict.qualified, true);
  assert.equal(qVerdict.requires_special_freight, true);

  const qSerialized = JSON.stringify(qVerdict);
  assert.ok(!qSerialized.includes(profile.full_name));
  assert.ok(!qSerialized.includes(profile.whatsapp_phone));
  assert.ok(!qSerialized.includes(profile.delivery_address.street_line));
  assert.ok(!qSerialized.includes(String(profile.max_budget_minor)));

  const mVerdict = previewVerifyMilestone(profile, milestone);
  assert.equal(mVerdict.eligible_for_auto_release, true);
});
