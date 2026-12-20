import {
  T3nClient,
  setEnvironment,
  getNodeUrl,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  type Environment,
} from "@terminal3/t3n-sdk";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export const CONTRACT_TAIL = "maker-vault";
export const CONTRACT_VERSION = "0.1.0";
export const WASM_ARTIFACT_PATH = resolve(
  __dirname,
  "../../contract/target/wasm32-wasip2/release/maker_vault_contract.wasm",
);
export const EXAMPLES_DIR = resolve(__dirname, "../../contract/examples");

export const WIT_FUNCTIONS = {
  STORE_PROFILE: "store-profile",
  QUALIFY_COMMISSION: "qualify-commission",
  VERIFY_MILESTONE_RELEASE: "verify-milestone-release",
  FORGET_PROFILE: "forget-profile",
} as const;

export const AGENT_DELEGATED_FUNCTIONS = [
  WIT_FUNCTIONS.QUALIFY_COMMISSION,
  WIT_FUNCTIONS.VERIFY_MILESTONE_RELEASE,
] as const;

export function getT3Env(): Environment {
  const raw = (process.env.T3N_ENV ?? "testnet").toLowerCase();
  if (raw === "production" || raw === "testnet" || raw === "sandbox") {
    return raw;
  }
  return "testnet";
}

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. Claim a self-serve key at https://go.terminal3.io/adk-community and copy .env.example to .env.`,
    );
  }
  return value;
}

export function contractNameForTenant(tenantDid: string): string {
  const tenantId = tenantDid.startsWith("did:t3n:")
    ? tenantDid.slice("did:t3n:".length)
    : tenantDid;
  return `z:${tenantId}:${CONTRACT_TAIL}`;
}

export interface AuthenticatedSession {
  env: Environment;
  nodeUrl: string;
  client: T3nClient;
  did: string;
}

export async function connectWithKey(privateKeyHex: string): Promise<AuthenticatedSession> {
  const env = getT3Env();
  setEnvironment(env);
  const nodeUrl = getNodeUrl();
  const address = eth_get_address(privateKeyHex);
  const [wasmComponent, trustAnchor] = await Promise.all([
    loadWasmComponent(),
    resolveTrustAnchor(env),
  ]);

  const client = new T3nClient({
    trustAnchor,
    wasmComponent,
    handlers: {
      EthSign: metamask_sign(address, undefined, privateKeyHex),
    },
  });

  await client.handshake();
  const didObj = await client.authenticate(createEthAuthInput(address));
  return {
    env,
    nodeUrl,
    client,
    did: didObj.value,
  };
}

// --- Pure preview evaluator (mirrors contract/src/logic.rs for offline UI preview only) ---

export interface BuyerProfile {
  full_name: string;
  whatsapp_phone: string;
  email: string;
  delivery_address: {
    street_line: string;
    city: string;
    region_code: string;
    country_code: string;
    floor_level: number;
    has_freight_elevator: boolean;
    narrow_access: boolean;
  };
  identity_verified: boolean;
  currency: string;
  max_budget_minor: number;
  max_stage_auto_release_minor: number;
  deposit_ready: boolean;
  preferred_materials: string[];
  max_lead_time_days: number;
}

export interface CommissionQuoteRequest {
  currency: string;
  quoted_total_minor: number;
  estimated_lead_time_days: number;
  serviceable_regions: string[];
  primary_material: string;
  requires_verified_identity: boolean;
  requires_deposit_ready: boolean;
  heavy_item_kg: number;
}

export interface MilestoneReleaseRequest {
  currency: string;
  stage_amount_minor: number;
  proof_photo_sha256: string;
  stage_index: number;
  total_stages: number;
  requires_verified_identity: boolean;
}

export function previewQualifyCommission(profile: BuyerProfile, quote: CommissionQuoteRequest) {
  const currency_matches = profile.currency.toLowerCase() === quote.currency.toLowerCase();
  const budget_sufficient = currency_matches && quote.quoted_total_minor <= profile.max_budget_minor;
  const lead_time_acceptable = quote.estimated_lead_time_days <= profile.max_lead_time_days;
  const region_serviceable = quote.serviceable_regions.some(
    (r) => r.toLowerCase() === profile.delivery_address.region_code.toLowerCase(),
  );
  const identity_ok = !quote.requires_verified_identity || profile.identity_verified;
  const deposit_ok = !quote.requires_deposit_ready || profile.deposit_ready;
  const material_match =
    profile.preferred_materials.length === 0 ||
    profile.preferred_materials.some((m) => m.toLowerCase() === quote.primary_material.toLowerCase());

  const requires_special_freight =
    (quote.heavy_item_kg >= 50 &&
      profile.delivery_address.floor_level > 1 &&
      !profile.delivery_address.has_freight_elevator) ||
    profile.delivery_address.narrow_access;

  const checks = {
    budget_sufficient,
    currency_matches,
    deposit_ok,
    identity_ok,
    lead_time_acceptable,
    material_match,
    region_serviceable,
  };
  const failed_checks = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([k]) => k);

  return {
    qualified: failed_checks.length === 0,
    checks,
    requires_special_freight,
    failed_checks,
    evaluated_at_secs: Math.floor(Date.now() / 1000),
  };
}

export function previewVerifyMilestone(profile: BuyerProfile, req: MilestoneReleaseRequest) {
  const currency_matches = profile.currency.toLowerCase() === req.currency.toLowerCase();
  const within_stage_limit =
    currency_matches && req.stage_amount_minor <= profile.max_stage_auto_release_minor;
  const identity_ok = !req.requires_verified_identity || profile.identity_verified;
  const proof_present = /^[0-9a-fA-F]{64}$/.test(req.proof_photo_sha256);

  const checks = {
    currency_matches,
    identity_ok,
    proof_present,
    within_stage_limit,
  };
  const failed_checks = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([k]) => k);

  return {
    eligible_for_auto_release: failed_checks.length === 0,
    checks,
    failed_checks,
    evaluated_at_secs: Math.floor(Date.now() / 1000),
  };
}
