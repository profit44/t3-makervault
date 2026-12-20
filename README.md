# MakerVault

**Confidential AI Commission & Milestone Agent for Custom Furniture Workshops — built on Terminal 3 ADK.**

Custom furniture buyers routinely share sensitive personal data with workshops before an order is even confirmed: full home address, floor/access details, WhatsApp number, identity verification, and their maximum budget ceiling. Handing that raw PII to an AI intake or quoting agent exposes buyers to data leaks and price discrimination.

**MakerVault** solves this using **Terminal 3's Trusted Execution Environment (TEE) contracts** and **scoped Member Delegation**:
1. **Buyer seals their private profile** (`store-profile`) inside a private T3N enclave KV map (`z:<tid>:maker-vault`) under their own `did:t3n:...` DID.
2. **Buyer grants scoped delegation** (`updateMemberDelegation` via `fanOutGrant<BoundGrant>`) giving the workshop's AI agent access **only** to `qualify-commission` and `verify-milestone-release` — never to `store-profile` or `forget-profile`.
3. **Workshop AI Agent asks yes/no questions** statelessly via `invoke()` using its own `T3N_AGENT_API_KEY`:
   - *Does this teak dining table quote fit the buyer's budget, lead time, serviceable region, deposit readiness, and identity rules?*
   - *Does the delivery require special stair/freight handling (without revealing the street address or exact floor)?*
   - *Is a progress-photo milestone (with SHA-256 hash) within the buyer's pre-approved auto-release threshold?*
4. **Hardware-enforced zero egress**: `contract/wit/world.wit` imports only `tenant-context`, `logging`, and `kv-store` — **no HTTP interface** — so sealed customer records can never leave the enclave.
5. **Tamper-evident Audit Trail**: Every call returns non-PII `custom` activity labels, read back from the organisation activity log via `client.getActivityLog()` to count real unique DIDs served.

Built by a custom furniture maker in Purwokerto, Central Java, Indonesia.

---

## Architecture

- `contract/` — Rust → WebAssembly (`wasm32-wasip2`) TEE contract targeting Terminal 3's `testnet-v1.0.12` host ABI (`host:interfaces@2.4.0`, `host:tenant@2.0.0`).
  - `src/lib.rs` — `wit-bindgen` Guest exports (`store-profile`, `qualify-commission`, `verify-milestone-release`, `forget-profile`).
  - `src/logic.rs` — Pure domain validation, self-only vs delegated authorization, and zero-PII boolean evaluators.
  - `tests/logic.rs` — Native unit test suite (`cargo test`, 6/6 passing).
- `runner/` — TypeScript orchestration & telemetry server built on `@terminal3/t3n-sdk` (v5.49.0):
  - `src/setup-tenant.ts` — Authenticates `T3nClient` + `TenantClient`, registers the compiled `.wasm` component, creates the contract-only private KV map, creates/reuses an organisation, and creates + funds the `MakerVault Quote Agent`.
  - `src/buyer-flow.ts` — Buyer self-call `store-profile`, `updateMemberDelegation` (`fanOutGrant<BoundGrant>`), and `forget-profile`.
  - `src/agent-qualify.ts` — Stateless agent `invoke()` using `withContractVersion` for `qualify-commission` and `verify-milestone-release`.
  - `src/audit-telemetry.ts` — Pages through the real organisation activity log (`client.getActivityLog()`), keeps MakerVault contract calls, and reports verified unique `on_behalf_of` DIDs & operations.
  - `src/server.ts` — Serves the web UI + `/api/status` + local enclave preview endpoints.
- `web/` — Interactive browser UI showing the sealed buyer vault, delegated agent queries, zero-PII output, and real T3N audit telemetry.

---

## Build & Verify Locally

### 1. Build & test the Rust TEE contract
```bash
cd contract
rustup target add wasm32-wasip2
cargo test
cargo build --target wasm32-wasip2 --release
# Output: target/wasm32-wasip2/release/maker_vault_contract.wasm (~207 KB)
```

A prebuilt copy of that component is committed at `artifacts/maker_vault_contract.wasm`
(SHA-256 `9d4ea1119e55cad3453abac0d5fa08e63192e0a73ad94e8ebe02ad7b8ad8e24b`, built with rustc 1.100.1).
The runner loads the build output under `contract/target/`, so either build it as above or copy the prebuilt file:

```bash
mkdir -p contract/target/wasm32-wasip2/release
cp artifacts/maker_vault_contract.wasm contract/target/wasm32-wasip2/release/
```

### 2. Typecheck & test the Terminal 3 SDK runner
```bash
cd runner
npm install
npm run typecheck
npm test
```

### 3. Run live on Terminal 3 Testnet (requires claimed developer key)
1. Claim a self-serve Terminal 3 developer key & test credits at https://go.terminal3.io/adk-community.
2. Copy `runner/.env.example` to `runner/.env` and set `T3N_API_KEY`.
3. Provision tenant, contract, private KV map, org, and funded agent:
   ```bash
   cd runner
   npm run setup:tenant
   ```
4. Copy the printed `T3N_ORG_DID`, `T3N_CONTRACT_ID`, `T3N_CONTRACT_NAME`, `T3N_AGENT_DID`, `T3N_AGENT_API_KEY`, and `T3N_BUYER_DID` into `runner/.env`.
5. Run the live end-to-end buyer + delegated agent + audit flow:
   ```bash
   npm run buyer:store
   npm run buyer:grant
   npm run agent:qualify
   npm run agent:milestone
   npm run audit
   ```
6. Launch the dashboard:
   ```bash
   npm run serve
   # Open http://localhost:8795
   ```

---

## Honest Current Status (updated 20 Dec 2026, WIB)

- **Completed & verified locally**: Rust→WASM TEE contract compiled (`maker_vault_contract.wasm`, 211,410 bytes), 6/6 Rust unit/integration tests passing, TypeScript `@terminal3/t3n-sdk@5.49.0` runner typechecks cleanly, 6/6 runner tests passing.
- **Completed live on Terminal 3 Testnet (developer self-test, 20 Dec 2026 WIB)**:
  - Registered `z:5260b4fd9ffef0944885a4e340146240d5479b92:maker-vault@0.1.0` as `contract_id=1328` with its own private KV map scoped strictly to contract `1328`.
  - Reused existing organisation `did:t3n:b0c539156045820243d36abb72ba5e971656a32e` and agent `Vault Checker` (`did:t3n:0439a6fc502e912e30c0310fdf501be6f8037f50`).
  - Executed `store-profile` (`{ "stored": true }`), scoped delegation to `[qualify-commission, verify-milestone-release]`, `qualify-commission` (`qualified: true`, `requires_special_freight: true`, 7/7 boolean checks `true`, zero buyer PII), and `verify-milestone-release` (`eligible_for_auto_release: true`, 4/4 boolean checks `true`, zero buyer PII).
  - Read live organisation activity log via `npm run audit`: **5** MakerVault calls (**3** `success`, **2** `denied` due to `insufficient_credit` before agent top-up), **1** unique `on_behalf_of` DID (the developer's own tenant DID — self-test only). **Real outside users: 0.**
- **Telemetry filter fix (20 Dec 2026)**: `isMakerVaultEntry()` in `runner/src/audit-telemetry.ts` now strictly matches `contract.endsWith(":maker-vault")` so calls to other contracts that emit `custom.vault_op` (such as the Get Started `:vault` sample) are never counted in MakerVault telemetry.
- **Zero fabricated metrics**: no synthetic users, DIDs, credits, or adoption are claimed anywhere in this repository.

## License

MIT
