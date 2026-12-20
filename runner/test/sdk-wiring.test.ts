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

import { summarizeActivity, type ActivityRow } from "../src/audit-telemetry.js";

test("activity-log telemetry counts only MakerVault calls and distinct on_behalf_of DIDs", () => {
  const row = (o: Partial<ActivityRow>): ActivityRow => ({
    seq_no: 1,
    timestamp_ms: 0,
    caller_type: "agent",
    actor: "did:t3n:agent",
    on_behalf_of: "did:t3n:buyer-a",
    contract: "z:tenant:maker-vault",
    function: "qualify-commission",
    outcome: "success",
    ...o,
  });
  const snap = summarizeActivity(
    [
      row({}),
      row({ seq_no: 2, function: "verify-milestone-release" }),
      row({ seq_no: 3, on_behalf_of: "did:t3n:buyer-b" }),
      row({ seq_no: 4, on_behalf_of: "did:t3n:buyer-c", outcome: "denied" }),
      row({ seq_no: 5, contract: "tee:user/contracts", function: "user-upsert", on_behalf_of: "did:t3n:other" }),
      row({ seq_no: 6, contract: "z:tenant:vault", function: "check", on_behalf_of: "did:t3n:other-sample", custom: { vault_op: "check" } }),
    ],
    "testnet",
  );
  assert.equal(snap.totalCalls, 4);
  assert.equal(snap.successfulCalls, 3);
  assert.equal(snap.uniqueDids, 2);
  assert.equal(snap.outcomes.denied, 1);
});

test("activity-log telemetry reports zero when there are no MakerVault calls", () => {
  const snap = summarizeActivity([], "testnet");
  assert.equal(snap.uniqueDids, 0);
  assert.equal(snap.totalCalls, 0);
});
