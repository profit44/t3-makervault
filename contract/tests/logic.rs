use maker_vault_contract::logic::{
    evaluate_commission, evaluate_milestone_release, format_map_name, parse_buyer_profile,
    parse_commission_quote, parse_milestone_release, self_only_key, subject_key, BuyerProfile,
    CommissionQuoteRequest, DeliveryAddress, MilestoneReleaseRequest, VaultError,
};

fn sample_profile() -> BuyerProfile {
    BuyerProfile {
        full_name: "Rina Kartika".to_string(),
        whatsapp_phone: "+6281234567890".to_string(),
        email: "rina@example.com".to_string(),
        delivery_address: DeliveryAddress {
            street_line: "Jl. Jenderal Sudirman No. 45".to_string(),
            city: "Purwokerto".to_string(),
            region_code: "central-java".to_string(),
            country_code: "ID".to_string(),
            floor_level: 2,
            has_freight_elevator: false,
            narrow_access: false,
        },
        identity_verified: true,
        currency: "IDR".to_string(),
        max_budget_minor: 18_000_000,
        max_stage_auto_release_minor: 6_000_000,
        deposit_ready: true,
        preferred_materials: vec!["teak".to_string(), "mahogany".to_string()],
        max_lead_time_days: 30,
    }
}

#[test]
fn self_only_refuses_delegated_calls() {
    let did = [0xabu8; 20];
    let err = self_only_key(Some(&did), true, "store_profile").unwrap_err();
    assert_eq!(err, VaultError::DelegatedNotAllowed("store_profile"));

    let ok = self_only_key(Some(&did), false, "store_profile").unwrap();
    assert_eq!(ok, hex::encode(did));
}

#[test]
fn subject_key_requires_non_empty_did() {
    assert_eq!(subject_key(None).unwrap_err(), VaultError::MissingCallerDid);
    assert_eq!(subject_key(Some(&[])).unwrap_err(), VaultError::MissingCallerDid);
    assert_eq!(subject_key(Some(&[0x01, 0x02])).unwrap(), "0102");
}

#[test]
fn commission_qualification_passes_and_flags_heavy_walkup() {
    let profile = sample_profile();
    let quote = CommissionQuoteRequest {
        currency: "IDR".to_string(),
        quoted_total_minor: 14_500_000,
        estimated_lead_time_days: 24,
        serviceable_regions: vec!["central-java".to_string(), "yogyakarta".to_string()],
        primary_material: "teak".to_string(),
        requires_verified_identity: true,
        requires_deposit_ready: true,
        heavy_item_kg: 75,
    };

    let verdict = evaluate_commission(&profile, &quote, 1_766_200_000);
    assert!(verdict.qualified);
    assert!(verdict.failed_checks.is_empty());
    // 75kg to floor 2 without freight elevator -> special freight required, without leaking address!
    assert!(verdict.requires_special_freight);

    // Ensure serialized verdict contains zero PII
    let json = serde_json::to_string(&verdict).unwrap();
    assert!(!json.contains("Rina"));
    assert!(!json.contains("Sudirman"));
    assert!(!json.contains("6281234567890"));
    assert!(!json.contains("18000000"));
}

#[test]
fn commission_qualification_rejects_over_budget_and_unserviceable_region() {
    let profile = sample_profile();
    let quote = CommissionQuoteRequest {
        currency: "IDR".to_string(),
        quoted_total_minor: 22_000_000,
        estimated_lead_time_days: 45,
        serviceable_regions: vec!["bali".to_string()],
        primary_material: "oak".to_string(),
        requires_verified_identity: true,
        requires_deposit_ready: true,
        heavy_item_kg: 20,
    };

    let verdict = evaluate_commission(&profile, &quote, 1_766_200_000);
    assert!(!verdict.qualified);
    assert_eq!(verdict.checks["budget_sufficient"], false);
    assert_eq!(verdict.checks["lead_time_acceptable"], false);
    assert_eq!(verdict.checks["region_serviceable"], false);
    assert_eq!(verdict.checks["material_match"], false);
    assert!(!verdict.requires_special_freight);
}

#[test]
fn milestone_release_respects_sealed_threshold_and_validates_sha256() {
    let profile = sample_profile();
    let valid_sha = "a".repeat(64);
    let ok_req = MilestoneReleaseRequest {
        currency: "IDR".to_string(),
        stage_amount_minor: 5_000_000,
        proof_photo_sha256: valid_sha.clone(),
        stage_index: 2,
        total_stages: 3,
        requires_verified_identity: true,
    };
    let verdict = evaluate_milestone_release(&profile, &ok_req, 1_766_200_100);
    assert!(verdict.eligible_for_auto_release);

    let high_req = MilestoneReleaseRequest {
        stage_amount_minor: 7_500_000,
        ..ok_req
    };
    let high_verdict = evaluate_milestone_release(&profile, &high_req, 1_766_200_200);
    assert!(!high_verdict.eligible_for_auto_release);
    assert_eq!(high_verdict.checks["within_stage_limit"], false);

    // Invalid SHA-256 rejected by parser
    let bad_json = serde_json::json!({
        "currency": "IDR",
        "stage_amount_minor": 1000000,
        "proof_photo_sha256": "not-a-sha256",
        "stage_index": 1,
        "total_stages": 3,
        "requires_verified_identity": true
    });
    assert!(parse_milestone_release(&serde_json::to_vec(&bad_json).unwrap()).is_err());
}

#[test]
fn parsers_validate_inputs_and_map_name_format() {
    let bytes = serde_json::to_vec(&sample_profile()).unwrap();
    assert!(parse_buyer_profile(&bytes).is_ok());

    let quote_json = serde_json::json!({
        "currency": "IDR",
        "quoted_total_minor": 10000000,
        "estimated_lead_time_days": 20,
        "serviceable_regions": ["central-java"],
        "primary_material": "teak",
        "requires_verified_identity": true,
        "requires_deposit_ready": true,
        "heavy_item_kg": 40
    });
    assert!(parse_commission_quote(&serde_json::to_vec(&quote_json).unwrap()).is_ok());

    assert_eq!(format_map_name(&[0xde, 0xad, 0xbe, 0xef]), "z:deadbeef:maker-vault");
}
