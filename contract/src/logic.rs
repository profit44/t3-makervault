//! Pure domain logic for MakerVault: custom furniture buyer profile validation,
//! caller authorization (self-only vs delegated), and zero-PII boolean checks.
//! Nothing here touches host interfaces, so everything runs under native `cargo test`.

use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;
use core::fmt;

use serde::{Deserialize, Serialize};

pub const VAULT_MAP_TAIL: &str = "maker-vault";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BuyerProfile {
    /// Sensitive buyer identity (sealed inside TEE, never returned to agents)
    pub full_name: String,
    pub whatsapp_phone: String,
    pub email: String,
    pub delivery_address: DeliveryAddress,
    pub identity_verified: bool,
    /// Sensitive budget & payment constraints (sealed inside TEE)
    pub currency: String,
    pub max_budget_minor: u64,
    pub max_stage_auto_release_minor: u64,
    pub deposit_ready: bool,
    /// Custom furniture project preferences
    pub preferred_materials: Vec<String>,
    pub max_lead_time_days: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DeliveryAddress {
    pub street_line: String,
    pub city: String,
    /// Normalized region slug, e.g. "central-java", "jakarta", "bali", "west-java"
    pub region_code: String,
    pub country_code: String,
    pub floor_level: u8,
    pub has_freight_elevator: bool,
    pub narrow_access: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CommissionQuoteRequest {
    pub currency: String,
    pub quoted_total_minor: u64,
    pub estimated_lead_time_days: u32,
    pub serviceable_regions: Vec<String>,
    pub primary_material: String,
    pub requires_verified_identity: bool,
    pub requires_deposit_ready: bool,
    pub heavy_item_kg: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MilestoneReleaseRequest {
    pub currency: String,
    pub stage_amount_minor: u64,
    /// 64-char hex SHA-256 hash of the workshop's progress photo proof
    pub proof_photo_sha256: String,
    pub stage_index: u8,
    pub total_stages: u8,
    pub requires_verified_identity: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QualificationVerdict {
    pub qualified: bool,
    pub checks: BTreeMap<String, bool>,
    pub requires_special_freight: bool,
    pub failed_checks: Vec<String>,
    pub evaluated_at_secs: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MilestoneVerdict {
    pub eligible_for_auto_release: bool,
    pub checks: BTreeMap<String, bool>,
    pub failed_checks: Vec<String>,
    pub evaluated_at_secs: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VaultError {
    MissingCallerDid,
    DelegatedNotAllowed(&'static str),
    InvalidInput(String),
    NoProfile,
    CorruptProfile,
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            VaultError::MissingCallerDid => write!(f, "missing calling_user_did in TEE context"),
            VaultError::DelegatedNotAllowed(op) => {
                write!(f, "{op} requires a direct self-call by the buyer; delegated agent calls are refused")
            }
            VaultError::InvalidInput(msg) => write!(f, "invalid input: {msg}"),
            VaultError::NoProfile => write!(f, "no buyer profile stored for this DID"),
            VaultError::CorruptProfile => write!(f, "stored buyer profile could not be decoded"),
        }
    }
}

/// Only the buyer themselves (non-delegated self-call) may store or erase their vault record.
pub fn self_only_key(
    calling_user_did: Option<&[u8]>,
    is_delegated: bool,
    op: &'static str,
) -> Result<String, VaultError> {
    if is_delegated {
        return Err(VaultError::DelegatedNotAllowed(op));
    }
    subject_key(calling_user_did)
}

/// Both the buyer (self-call) and a buyer-delegated agent resolve the vault key
/// from the node-verified calling_user_did (which equals pii_did on delegated calls).
pub fn subject_key(calling_user_did: Option<&[u8]>) -> Result<String, VaultError> {
    let bytes = calling_user_did.filter(|b| !b.is_empty()).ok_or(VaultError::MissingCallerDid)?;
    Ok(hex::encode(bytes))
}

pub fn parse_buyer_profile(raw: &[u8]) -> Result<BuyerProfile, VaultError> {
    let profile: BuyerProfile =
        serde_json::from_slice(raw).map_err(|e| VaultError::InvalidInput(e.to_string()))?;

    if profile.full_name.trim().is_empty() {
        return Err(VaultError::InvalidInput("full_name must not be empty".to_string()));
    }
    if profile.whatsapp_phone.trim().len() < 7 {
        return Err(VaultError::InvalidInput("whatsapp_phone looks too short".to_string()));
    }
    if !profile.email.contains('@') {
        return Err(VaultError::InvalidInput("email must contain '@'".to_string()));
    }
    if profile.delivery_address.street_line.trim().is_empty()
        || profile.delivery_address.city.trim().is_empty()
        || profile.delivery_address.region_code.trim().is_empty()
        || profile.delivery_address.country_code.trim().len() != 2
    {
        return Err(VaultError::InvalidInput(
            "delivery_address requires street_line, city, region_code, and 2-letter country_code".to_string(),
        ));
    }
    if profile.currency.trim().len() != 3 {
        return Err(VaultError::InvalidInput("currency must be a 3-letter ISO code (e.g. IDR, USD)".to_string()));
    }
    if profile.max_budget_minor == 0 {
        return Err(VaultError::InvalidInput("max_budget_minor must be > 0".to_string()));
    }
    if profile.max_stage_auto_release_minor > profile.max_budget_minor {
        return Err(VaultError::InvalidInput(
            "max_stage_auto_release_minor cannot exceed max_budget_minor".to_string(),
        ));
    }
    if profile.max_lead_time_days == 0 {
        return Err(VaultError::InvalidInput("max_lead_time_days must be > 0".to_string()));
    }

    Ok(profile)
}

pub fn parse_commission_quote(raw: &[u8]) -> Result<CommissionQuoteRequest, VaultError> {
    let req: CommissionQuoteRequest =
        serde_json::from_slice(raw).map_err(|e| VaultError::InvalidInput(e.to_string()))?;

    if req.currency.trim().len() != 3 {
        return Err(VaultError::InvalidInput("currency must be a 3-letter ISO code".to_string()));
    }
    if req.quoted_total_minor == 0 {
        return Err(VaultError::InvalidInput("quoted_total_minor must be > 0".to_string()));
    }
    if req.serviceable_regions.is_empty() {
        return Err(VaultError::InvalidInput("serviceable_regions must not be empty".to_string()));
    }
    if req.primary_material.trim().is_empty() {
        return Err(VaultError::InvalidInput("primary_material must not be empty".to_string()));
    }
    Ok(req)
}

pub fn parse_milestone_release(raw: &[u8]) -> Result<MilestoneReleaseRequest, VaultError> {
    let req: MilestoneReleaseRequest =
        serde_json::from_slice(raw).map_err(|e| VaultError::InvalidInput(e.to_string()))?;

    if req.currency.trim().len() != 3 {
        return Err(VaultError::InvalidInput("currency must be a 3-letter ISO code".to_string()));
    }
    if req.stage_amount_minor == 0 {
        return Err(VaultError::InvalidInput("stage_amount_minor must be > 0".to_string()));
    }
    if req.stage_index == 0 || req.total_stages == 0 || req.stage_index > req.total_stages {
        return Err(VaultError::InvalidInput("stage_index must be between 1 and total_stages".to_string()));
    }
    if req.proof_photo_sha256.len() != 64 || !req.proof_photo_sha256.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(VaultError::InvalidInput(
            "proof_photo_sha256 must be a valid 64-character hex SHA-256 digest".to_string(),
        ));
    }
    Ok(req)
}

/// Evaluates whether a buyer's sealed profile qualifies for a proposed custom furniture commission.
/// Returns ONLY booleans and non-PII check names.
pub fn evaluate_commission(
    profile: &BuyerProfile,
    quote: &CommissionQuoteRequest,
    now_secs: u64,
) -> QualificationVerdict {
    let mut checks = BTreeMap::new();

    let currency_matches = profile.currency.eq_ignore_ascii_case(&quote.currency);
    let budget_sufficient = currency_matches && quote.quoted_total_minor <= profile.max_budget_minor;
    let lead_time_acceptable = quote.estimated_lead_time_days <= profile.max_lead_time_days;
    let region_serviceable = quote
        .serviceable_regions
        .iter()
        .any(|r| r.eq_ignore_ascii_case(&profile.delivery_address.region_code));
    let identity_ok = !quote.requires_verified_identity || profile.identity_verified;
    let deposit_ok = !quote.requires_deposit_ready || profile.deposit_ready;
    let material_match = profile.preferred_materials.is_empty()
        || profile
            .preferred_materials
            .iter()
            .any(|m| m.eq_ignore_ascii_case(&quote.primary_material));

    // Derived logistics flag (boolean only; does not expose street or exact floor)
    let requires_special_freight = (quote.heavy_item_kg >= 50
        && profile.delivery_address.floor_level > 1
        && !profile.delivery_address.has_freight_elevator)
        || profile.delivery_address.narrow_access;

    checks.insert("currency_matches".to_string(), currency_matches);
    checks.insert("budget_sufficient".to_string(), budget_sufficient);
    checks.insert("lead_time_acceptable".to_string(), lead_time_acceptable);
    checks.insert("region_serviceable".to_string(), region_serviceable);
    checks.insert("identity_ok".to_string(), identity_ok);
    checks.insert("deposit_ok".to_string(), deposit_ok);
    checks.insert("material_match".to_string(), material_match);

    let failed_checks: Vec<String> = checks
        .iter()
        .filter_map(|(k, v)| if !*v { Some(k.clone()) } else { None })
        .collect();

    let qualified = failed_checks.is_empty();

    QualificationVerdict {
        qualified,
        checks,
        requires_special_freight,
        failed_checks,
        evaluated_at_secs: now_secs,
    }
}

/// Evaluates whether a workshop milestone with a SHA-256 photo proof is within
/// the buyer's sealed auto-release threshold without exposing the threshold value.
pub fn evaluate_milestone_release(
    profile: &BuyerProfile,
    req: &MilestoneReleaseRequest,
    now_secs: u64,
) -> MilestoneVerdict {
    let mut checks = BTreeMap::new();

    let currency_matches = profile.currency.eq_ignore_ascii_case(&req.currency);
    let within_stage_limit =
        currency_matches && req.stage_amount_minor <= profile.max_stage_auto_release_minor;
    let identity_ok = !req.requires_verified_identity || profile.identity_verified;
    let proof_present = req.proof_photo_sha256.len() == 64;

    checks.insert("currency_matches".to_string(), currency_matches);
    checks.insert("within_stage_limit".to_string(), within_stage_limit);
    checks.insert("identity_ok".to_string(), identity_ok);
    checks.insert("proof_present".to_string(), proof_present);

    let failed_checks: Vec<String> = checks
        .iter()
        .filter_map(|(k, v)| if !*v { Some(k.clone()) } else { None })
        .collect();

    let eligible_for_auto_release = failed_checks.is_empty();

    MilestoneVerdict {
        eligible_for_auto_release,
        checks,
        failed_checks,
        evaluated_at_secs: now_secs,
    }
}

pub fn format_map_name(tenant_did_bytes: &[u8]) -> String {
    format!("z:{}:{}", hex::encode(tenant_did_bytes), VAULT_MAP_TAIL)
}
