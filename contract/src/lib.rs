//! `z:<tenant>:maker-vault` — MakerVault TEE contract for Terminal 3 (T3N).
//!
//! Custom furniture buyers seal their private contact, delivery address, and
//! budget ceiling inside a hardware-isolated T3N enclave. Delegated workshop
//! AI agents can qualify commissions and verify staged milestone releases
//! via strict boolean verdicts without ever seeing raw customer PII.

extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use serde_json::json;

    use super::logic::{self, VaultError};

    wit_bindgen::generate!({
        world: "maker-vault",
        path: "wit",
        generate_all,
    });

    use exports::z::maker_vault::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    fn vault_map() -> String {
        logic::format_map_name(&tenant_context::tenant_did())
    }

    fn input_bytes(req: &GenericInput) -> Result<&[u8], String> {
        req.input
            .as_deref()
            .ok_or_else(|| VaultError::InvalidInput("missing input".to_string()).to_string())
    }

    fn reply(value: serde_json::Value) -> Result<Vec<u8>, String> {
        serde_json::to_vec(&value).map_err(|e| e.to_string())
    }

    struct Component;

    impl Guest for Component {
        fn store_profile(req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(
                tenant_context::calling_user_did().as_deref(),
                tenant_context::is_delegated(),
                "store_profile",
            )
            .map_err(|e| e.to_string())?;

            let profile = logic::parse_buyer_profile(input_bytes(&req)?).map_err(|e| e.to_string())?;
            let bytes = serde_json::to_vec(&profile).map_err(|e| e.to_string())?;
            kv_store::put(&vault_map(), key.as_bytes(), &bytes)?;

            // Never log any customer PII — only operation metadata.
            logging::info("maker-vault: buyer profile sealed in enclave")?;

            reply(json!({
                "stored": true,
                "custom": {
                    "vault_op": "store_profile",
                }
            }))
        }

        fn qualify_commission(req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::subject_key(tenant_context::calling_user_did().as_deref())
                .map_err(|e| e.to_string())?;
            let quote = logic::parse_commission_quote(input_bytes(&req)?).map_err(|e| e.to_string())?;
            let bytes = kv_store::get(&vault_map(), key.as_bytes())?
                .ok_or_else(|| VaultError::NoProfile.to_string())?;
            let profile: logic::BuyerProfile =
                serde_json::from_slice(&bytes).map_err(|_| VaultError::CorruptProfile.to_string())?;

            let verdict = logic::evaluate_commission(
                &profile,
                &quote,
                tenant_context::cluster_timestamp_secs(),
            );

            logging::info("maker-vault: commission qualification evaluated")?;

            reply(json!({
                "qualified": verdict.qualified,
                "checks": verdict.checks,
                "requires_special_freight": verdict.requires_special_freight,
                "failed_checks": verdict.failed_checks,
                "evaluated_at_secs": verdict.evaluated_at_secs,
                "custom": {
                    "vault_op": "qualify_commission",
                    "qualified": verdict.qualified.to_string(),
                    "special_freight": verdict.requires_special_freight.to_string(),
                }
            }))
        }

        fn verify_milestone_release(req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::subject_key(tenant_context::calling_user_did().as_deref())
                .map_err(|e| e.to_string())?;
            let milestone = logic::parse_milestone_release(input_bytes(&req)?).map_err(|e| e.to_string())?;
            let bytes = kv_store::get(&vault_map(), key.as_bytes())?
                .ok_or_else(|| VaultError::NoProfile.to_string())?;
            let profile: logic::BuyerProfile =
                serde_json::from_slice(&bytes).map_err(|_| VaultError::CorruptProfile.to_string())?;

            let verdict = logic::evaluate_milestone_release(
                &profile,
                &milestone,
                tenant_context::cluster_timestamp_secs(),
            );

            logging::info("maker-vault: milestone release eligibility evaluated")?;

            reply(json!({
                "eligible_for_auto_release": verdict.eligible_for_auto_release,
                "checks": verdict.checks,
                "failed_checks": verdict.failed_checks,
                "evaluated_at_secs": verdict.evaluated_at_secs,
                "custom": {
                    "vault_op": "verify_milestone_release",
                    "eligible": verdict.eligible_for_auto_release.to_string(),
                    "stage_index": milestone.stage_index.to_string(),
                }
            }))
        }

        fn forget_profile(_req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(
                tenant_context::calling_user_did().as_deref(),
                tenant_context::is_delegated(),
                "forget_profile",
            )
            .map_err(|e| e.to_string())?;

            let deleted = kv_store::delete(&vault_map(), key.as_bytes())?;
            logging::info("maker-vault: buyer profile erased from enclave")?;

            reply(json!({
                "deleted": deleted,
                "custom": {
                    "vault_op": "forget_profile",
                }
            }))
        }
    }

    export!(Component);
}
