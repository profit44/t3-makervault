# DoraHacks Submission Draft — Terminal 3 Build+Scale Agent Micro Grant

- **Hackathon**: Terminal 3 Build+Scale Agent Micro Grant (https://dorahacks.io/hackathon/t3-build-scale-grant/detail)
- **Deadline**: 24 Dec 2026 15:59 UTC (**24 Dec 2026 22:59 WIB**)
- **Prize Pool**: US$1,800 (Top 2 builders)
- **Judging Weight**: Traction **80%** (T3 credits consumed across unique DIDs + real dashboard/analytics proof) · Visibility **20%** (Follow `@terminal3io` on X, participate in `t.me/terminal3developer`, social impressions & engagement tagging `@terminal3io`)

---

## Project Summary (Ready for DoraHacks BUIDL Form)

- **Name**: MakerVault
- **Tagline**: Confidential AI commission & milestone agent for custom furniture workshops, powered by Terminal 3 TEEs.
- **GitHub Repo**: *(Push `/workspace/t3-makervault` once ready — do not submit until live testnet run, real DIDs, and demo video are complete)*
- **Demo Video**: *(Record using `DEMO_SCRIPT.md` after running live `setup:tenant`, `buyer:store`, `buyer:grant`, `agent:qualify`, and `audit` on T3N Testnet)*

## Description

Custom furniture workshops handle high-value, made-to-order commissions where buyers must share sensitive details (home delivery address, WhatsApp number, floor/access constraints, identity status, and maximum budget ceiling) before production begins. Passing this raw PII to an AI intake or quoting agent creates privacy and price-discrimination risks.

**MakerVault** integrates the **Terminal 3 ADK (`@terminal3/t3n-sdk`)** with a custom **Rust→WASM (`wasm32-wasip2`) TEE contract** (`z:<tid>:maker-vault`) so workshop AI agents can qualify commissions and verify staged photo-proof releases without ever seeing raw customer PII:
- **Self-only encrypted buyer vault**: Buyers call `store-profile` directly into a contract-only private KV map; delegated agents are blocked from storing or erasing records, and the WIT world has zero HTTP egress imports.
- **Scoped Member Delegation**: Buyers use `updateMemberDelegation` (`fanOutGrant<BoundGrant>`) to delegate only `qualify-commission` and `verify-milestone-release`.
- **Stateless Agent Execution**: The workshop AI agent invokes the enclave via `invoke()` with its own `T3N_AGENT_API_KEY` and receives strictly boolean verdicts (`qualified`, `requires_special_freight`, `eligible_for_auto_release`).
- **Tamper-Evident Audit & Traction Dashboard**: Reads `client.getAuditEvents()` directly from Terminal 3 to report real unique DIDs served.

## Pre-Submission Blockers (Must Complete Before Submitting)

1. [ ] Claim personal `T3N_API_KEY` & test credits at https://go.terminal3.io/adk-community
2. [ ] Run `npm run setup:tenant`, `buyer:store`, `buyer:grant`, `agent:qualify`, `agent:milestone`, and `audit` live on T3N Testnet
3. [ ] Onboard **real unique buyer DIDs** (friends, workshop customers, community testers) to consume real T3 credits — **80% of score**
4. [ ] Record a 2–3 minute live demo video showing real T3N DIDs, enclave verdicts, and live audit dashboard
5. [ ] Follow `@terminal3io` on X, join `t.me/terminal3developer`, and publish genuine demo posts tagging `@terminal3io` — **20% of score**
