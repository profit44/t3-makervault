# DoraHacks Submission Draft — Terminal 3 Build+Scale Agent Micro Grant

- **Hackathon**: Terminal 3 Build+Scale Agent Micro Grant (https://dorahacks.io/hackathon/t3-build-scale-grant/detail)
- **Deadline**: 24 Dec 2026 15:59 UTC (**24 Dec 2026 22:59 WIB**)
- **Prize Pool**: US$1,800 (Top 2 builders)
- **Required submission items** (re-checked on the DoraHacks page, 20 Dec 2026): GitHub/GitLab/Bitbucket link, Demo Video
- **Judging Weight**: Traction **80%** (T3 credits consumed across unique DIDs + real dashboard/analytics proof) · Visibility **20%** (follow Terminal 3 on X, participate in the Developer TG group, social impressions & engagement tagging `@terminal3io`)
- **Organizer note**: the page says bounty hunters and anyone who just spams AI-built projects should not participate.
- **Submission status**: **NOT SUBMITTED.** The entry is not perfect yet (no live testnet run, 0 unique DIDs, no live demo video).

---

## Project Summary (for the DoraHacks BUIDL form)

- **Name**: MakerVault
- **Tagline**: Confidential AI commission & milestone agent for custom furniture workshops, powered by Terminal 3 TEEs.
- **GitHub Repo**: https://github.com/profit44/t3-makervault
- **Demo Video (required)**: not recorded yet as a live video. A local-only screen recording exists on the build machine at `/workspace/t3-makervault-demo/makervault-local-demo-NOT-live-t3n.mp4` (about 100 s). It is labeled "LOCAL RUN ONLY - NOT a live Terminal 3 testnet run" and is **not uploaded anywhere**. It should not be presented as proof of live usage.

## Description

Custom furniture workshops handle high-value, made-to-order commissions where buyers must share sensitive details (home delivery address, WhatsApp number, floor/access constraints, identity status, and maximum budget ceiling) before production begins. Passing this raw PII to an AI intake or quoting agent creates privacy and price-discrimination risks.

**MakerVault** integrates the **Terminal 3 ADK (`@terminal3/t3n-sdk`)** with a custom **Rust→WASM (`wasm32-wasip2`) TEE contract** (`z:<tid>:maker-vault`) so workshop AI agents can qualify commissions and verify staged photo-proof releases without ever seeing raw customer PII:
- **Self-only buyer vault**: Buyers call `store-profile` directly into a contract-only private KV map; `store-profile` and `forget-profile` refuse delegated calls, and the WIT world imports only `tenant-context`, `logging`, and `kv-store` (no HTTP).
- **Scoped Member Delegation**: Buyers use `updateMemberDelegation` (`fanOutGrant<BoundGrant>`) to delegate only `qualify-commission` and `verify-milestone-release`.
- **Stateless Agent Execution**: The workshop agent invokes the contract via `invoke()` with its own agent API key and receives boolean verdicts (`qualified`, `requires_special_freight`, `eligible_for_auto_release`).
- **Audit & traction dashboard**: Reads `client.getActivityLog()` (Terminal 3 organisation activity log) and counts distinct `on_behalf_of` DIDs on successful MakerVault calls.

## Status as of 20 Dec 2026 (WIB)

| Item | Status |
| --- | --- |
| Public repository | https://github.com/profit44/t3-makervault |
| Rust contract tests | 6/6 passing (`cargo test`) |
| Runner typecheck | clean |
| Runner tests | 6/6 passing (4 previous + 2 new telemetry tests) |
| Compiled WASM | 211,410 bytes, committed at `artifacts/maker_vault_contract.wasm` |
| Terminal 3 developer key | Not claimed. Claim requires the owner to sign in with their own email. |
| Live Terminal 3 testnet run | **Not run** |
| Unique DIDs observed on Terminal 3 | **0** (no live run has happened) |
| Real outside users | **0** |
| Live demo video | Not recorded |
| Local-only demo recording | `/workspace/t3-makervault-demo/makervault-local-demo-NOT-live-t3n.mp4` (local, not uploaded) |
| DoraHacks submission | Not submitted |

## Fixes made on 20 Dec 2026

1. **Telemetry read the wrong Terminal 3 log.** `audit-telemetry.ts` used `client.getAuditEvents()` and looked for `pii_did` / `actor_did` on audit batches. Those batches carry `subject` / `actor` inside `events`, and MakerVault's contract does not emit `logging::audit` events, so the dashboard would have shown 0 unique DIDs even after real calls. It now pages `client.getActivityLog()` until `next_seq` is null, keeps only MakerVault contract entries, and counts distinct `on_behalf_of` DIDs on successful calls. The dashboard labels were updated to match.
2. **`setup:tenant` failed on a re-run.** Re-registering the same version returns "not higher than current version". Setup now treats that as already registered, and when the `contract_id` is known it re-points an existing map's readers/writers to it, as the Terminal 3 docs recommend.

## Pre-Submission Blockers (must be complete before submitting)

1. [ ] Owner claims a personal Terminal 3 developer key & test credits (sign in with own email at https://www.terminal3.io/claim-page) and stores it only in `runner/.env`, never in chat or GitHub
2. [ ] Run `npm run setup:tenant`, `buyer:store`, `buyer:grant`, `agent:qualify`, `agent:milestone`, and `audit` live on T3N Testnet, and fix anything that fails
3. [ ] Real outside buyers use MakerVault with their own DIDs — **80% of score**. A developer self-test is not adoption.
4. [ ] Record a live demo video showing real T3N calls and the live activity-log dashboard
5. [ ] Visibility steps (follow on X, Developer TG, genuine posts tagging `@terminal3io`) — **20% of score**; posts need the owner's own action
