# DoraHacks Submission Draft — Terminal 3 Build+Scale Agent Micro Grant

- **Hackathon**: Terminal 3 Build+Scale Agent Micro Grant (https://dorahacks.io/hackathon/t3-build-scale-grant/detail)
- **Deadline**: 24 Dec 2026 15:59 UTC (**24 Dec 2026 22:59 WIB**)
- **Prize Pool**: US$1,800 (Top 2 builders)
- **Required submission items** (re-checked on the DoraHacks page, 20 Dec 2026): GitHub/GitLab/Bitbucket link, Demo Video
- **Judging Weight**: Traction **80%** (T3 credits consumed across unique DIDs + real dashboard/analytics proof) · Visibility **20%** (follow Terminal 3 on X, participate in the Developer TG group, social impressions & engagement tagging `@terminal3io`)
- **Organizer note**: the page says bounty hunters and anyone who just spams AI-built projects should not participate.
- **Submission status**: **NOT SUBMITTED.** Live testnet developer self-test is verified, but real outside user traction (0 outside users), public demo video, and visibility requirements are still incomplete.

---

## Project Summary (for the DoraHacks BUIDL form)

- **Name**: MakerVault
- **Tagline**: Confidential AI commission & milestone agent for custom furniture workshops, powered by Terminal 3 TEEs.
- **GitHub Repo**: https://github.com/profit44/t3-makervault
- **Demo Video (required)**: Not uploaded publicly yet. A local recording of the live Terminal 3 testnet dashboard self-test exists on the build machine at `/workspace/t3-makervault-demo/makervault-live-testnet-self-test.mp4` (35 s, 789 KB), clearly labeled as `1 developer DID (self-test), 0 outside users`.

## Description

Custom furniture workshops handle high-value, made-to-order commissions where buyers must share sensitive details (home delivery address, WhatsApp number, floor/access constraints, identity status, and maximum budget ceiling) before production begins. Passing this raw PII to an AI intake or quoting agent creates privacy and price-discrimination risks.

**MakerVault** integrates the **Terminal 3 ADK (`@terminal3/t3n-sdk`)** with a custom **Rust→WASM (`wasm32-wasip2`) TEE contract** (`z:<tid>:maker-vault`) so workshop AI agents can qualify commissions and verify staged photo-proof releases without ever seeing raw customer PII:
- **Self-only buyer vault**: Buyers call `store-profile` directly into a contract-only private KV map; `store-profile` and `forget-profile` refuse delegated calls, and the WIT world imports only `tenant-context`, `logging`, and `kv-store` (no HTTP).
- **Scoped Member Delegation**: Buyers use `updateMemberDelegation` (`fanOutGrant<BoundGrant>`) to delegate only `qualify-commission` and `verify-milestone-release`.
- **Stateless Agent Execution**: The workshop agent invokes the contract via `invoke()` with its own agent API key and receives boolean verdicts (`qualified`, `requires_special_freight`, `eligible_for_auto_release`).
- **Audit & traction dashboard**: Reads `client.getActivityLog()` (Terminal 3 organisation activity log), strictly filtered to `:maker-vault`, and counts distinct `on_behalf_of` DIDs on successful MakerVault calls.

## Status as of 20 Dec 2026 (WIB)

| Item | Status |
| --- | --- |
| Public repository | https://github.com/profit44/t3-makervault |
| Rust contract tests | 6/6 passing (`cargo test`) |
| Runner typecheck | clean (`tsc --noEmit`) |
| Runner tests | 6/6 passing |
| Compiled WASM | 211,410 bytes, committed at `artifacts/maker_vault_contract.wasm` |
| Live Terminal 3 Testnet contract | Registered `z:5260b4fd9ffef0944885a4e340146240d5479b92:maker-vault@0.1.0` as `contract_id=1328` with private KV map |
| Live `store-profile` + `grant` | Verified (`seq_no=510548`, `{ "stored": true }`; scoped grant to 2 read-only verdict functions) |
| Live `qualify-commission` | Verified (`seq_no=510578`, `qualified: true`, `requires_special_freight: true`, zero buyer PII) |
| Live `verify-milestone-release` | Verified (`seq_no=510599`, `eligible_for_auto_release: true`, zero buyer PII) |
| Live activity log (MakerVault-only) | 5 total calls (3 `success`, 2 `denied` from `insufficient_credit` before top-up) |
| Unique DIDs observed on Terminal 3 | **1** (developer's own tenant DID — self-test only) |
| Real outside users | **0** |
| Local live-testnet self-test video | `/workspace/t3-makervault-demo/makervault-live-testnet-self-test.mp4` (35 s, not uploaded) |
| DoraHacks submission | **Not submitted** |

## Fixes made on 20 Dec 2026

1. **Telemetry read the wrong Terminal 3 log.** `audit-telemetry.ts` previously used `client.getAuditEvents()`; updated to page `client.getActivityLog()` until `next_seq` is null and count distinct `on_behalf_of` DIDs on successful calls.
2. **Telemetry filter leaked other contracts with `custom.vault_op`.** During the live testnet run, entries from the Get Started `:vault` sample contract were included because `isMakerVaultEntry` matched `entry.custom.vault_op`. Tightened `isMakerVaultEntry` to match `contract.endsWith(":maker-vault")` strictly and added a regression test.
3. **`setup:tenant` idempotency.** Re-running when a contract version is already registered no longer crashes, and existing map ACLs are updated when `contract_id` is known.

## Pre-Submission Blockers (must be complete before submitting)

1. [x] Owner claims a personal Terminal 3 developer key & test credits (stored locally only, never committed)
2. [x] Run `setup:tenant`, `buyer:store`, `buyer:grant`, `agent:qualify`, `agent:milestone`, and `audit` live on T3N Testnet and fix defects found
3. [ ] Real outside buyers use MakerVault with their own DIDs — **80% of score**. A developer self-test (1 DID) is not outside adoption.
4. [ ] Public Demo Video link (required by DoraHacks) showing real usage once ready
5. [ ] Visibility steps (follow Terminal 3 on X, Developer TG group, genuine posts tagging `@terminal3io`) — **20% of score**; posts require the owner's own action
