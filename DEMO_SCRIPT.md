# MakerVault — Live Demo Video Script (2–3 Minutes)

Record this **after** claiming `T3N_API_KEY` at https://go.terminal3.io/adk-community and running `npm run setup:tenant`.

1. **0:00–0:30 — The Real Problem (Custom Furniture Workshop)**
   - Introduce yourself as a custom furniture maker in Purwokerto, Central Java.
   - Explain why buyers hesitate to share home address, phone number, and exact budget ceiling with an AI quoting agent.
2. **0:30–1:10 — Terminal 3 TEE Contract & Zero-Egress Boundary**
   - Show `contract/wit/world.wit` (highlighting `tenant-context`, `kv-store`, `logging` — NO HTTP imports) and the compiled `maker_vault_contract.wasm` (207 KB).
   - Run `cargo test` (6/6 passing).
3. **1:10–2:05 — Live T3N Testnet Flow**
   - Show `npm run buyer:store` (buyer seals profile under their real `did:t3n:...`).
   - Show `npm run buyer:grant` (scoped `updateMemberDelegation` for `qualify-commission` and `verify-milestone-release` only).
   - Show `npm run agent:qualify` and `npm run agent:milestone` returning strictly boolean verdicts with zero PII.
4. **2:05–2:45 — Live Audit & Unique DID Traction Dashboard**
   - Run `npm run audit` and open `http://localhost:8795` showing real unique DIDs and audit batches read from `client.getAuditEvents()`.
