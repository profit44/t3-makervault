let activeTab = "qualify";

for (const btn of document.querySelectorAll(".tab")) {
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.getElementById("panel-qualify").classList.toggle("hidden", activeTab !== "qualify");
    document.getElementById("panel-milestone").classList.toggle("hidden", activeTab !== "milestone");
  });
}

function readBuyerProfile() {
  return {
    full_name: document.getElementById("b-name").value,
    whatsapp_phone: document.getElementById("b-phone").value,
    email: "buyer.sealed@example.com",
    delivery_address: {
      street_line: document.getElementById("b-street").value,
      city: "Purwokerto",
      region_code: document.getElementById("b-region").value.trim(),
      country_code: "ID",
      floor_level: Number(document.getElementById("b-floor").value),
      has_freight_elevator: document.getElementById("b-elevator").checked,
      narrow_access: document.getElementById("b-narrow").checked,
    },
    identity_verified: document.getElementById("b-kyc").checked,
    currency: "IDR",
    max_budget_minor: Number(document.getElementById("b-budget").value),
    max_stage_auto_release_minor: Number(document.getElementById("b-stage-max").value),
    deposit_ready: document.getElementById("b-deposit").checked,
    preferred_materials: ["teak", "mahogany"],
    max_lead_time_days: Number(document.getElementById("b-lead").value),
  };
}

function localFallbackQualify(profile, quote) {
  const currency_matches = profile.currency.toLowerCase() === quote.currency.toLowerCase();
  const budget_sufficient = currency_matches && quote.quoted_total_minor <= profile.max_budget_minor;
  const lead_time_acceptable = quote.estimated_lead_time_days <= profile.max_lead_time_days;
  const region_serviceable = quote.serviceable_regions.some(
    (r) => r.toLowerCase() === profile.delivery_address.region_code.toLowerCase(),
  );
  const identity_ok = !quote.requires_verified_identity || profile.identity_verified;
  const deposit_ok = !quote.requires_deposit_ready || profile.deposit_ready;
  const material_match = profile.preferred_materials.some(
    (m) => m.toLowerCase() === quote.primary_material.toLowerCase(),
  );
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
  const failed_checks = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  return {
    qualified: failed_checks.length === 0,
    checks,
    requires_special_freight,
    failed_checks,
    evaluated_at_secs: Math.floor(Date.now() / 1000),
  };
}

function localFallbackMilestone(profile, req) {
  const currency_matches = profile.currency.toLowerCase() === req.currency.toLowerCase();
  const within_stage_limit = currency_matches && req.stage_amount_minor <= profile.max_stage_auto_release_minor;
  const identity_ok = !req.requires_verified_identity || profile.identity_verified;
  const proof_present = /^[0-9a-fA-F]{64}$/.test(req.proof_photo_sha256);
  const checks = { currency_matches, identity_ok, proof_present, within_stage_limit };
  const failed_checks = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  return {
    eligible_for_auto_release: failed_checks.length === 0,
    checks,
    failed_checks,
    evaluated_at_secs: Math.floor(Date.now() / 1000),
  };
}

document.getElementById("run-btn").addEventListener("click", async () => {
  const profile = readBuyerProfile();
  const out = document.getElementById("verdict-out");
  let verdict;

  if (activeTab === "qualify") {
    const quote = {
      currency: "IDR",
      quoted_total_minor: Number(document.getElementById("q-price").value),
      estimated_lead_time_days: Number(document.getElementById("q-lead").value),
      serviceable_regions: document.getElementById("q-regions").value.split(",").map((s) => s.trim()).filter(Boolean),
      primary_material: document.getElementById("q-mat").value.trim(),
      requires_verified_identity: document.getElementById("q-kyc").checked,
      requires_deposit_ready: document.getElementById("q-dep").checked,
      heavy_item_kg: Number(document.getElementById("q-kg").value),
    };
    try {
      const r = await fetch("/api/preview/qualify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, quote }),
      });
      if (!r.ok) throw new Error("offline");
      verdict = (await r.json()).verdict;
    } catch {
      verdict = localFallbackQualify(profile, quote);
    }
  } else {
    const milestone = {
      currency: "IDR",
      stage_amount_minor: Number(document.getElementById("m-amount").value),
      proof_photo_sha256: document.getElementById("m-sha").value.trim(),
      stage_index: Number(document.getElementById("m-idx").value),
      total_stages: Number(document.getElementById("m-total").value),
      requires_verified_identity: document.getElementById("m-kyc").checked,
    };
    try {
      const r = await fetch("/api/preview/milestone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, milestone }),
      });
      if (!r.ok) throw new Error("offline");
      verdict = (await r.json()).verdict;
    } catch {
      verdict = localFallbackMilestone(profile, milestone);
    }
  }

  out.textContent = JSON.stringify(verdict, null, 2);
});

async function loadStatus() {
  try {
    const r = await fetch("/api/status");
    if (!r.ok) throw new Error("static");
    const data = await r.json();
    const t = data.telemetry;
    document.getElementById("pill-mode").textContent = `Mode: ${t.mode} (${t.env})`;
    document.getElementById("pill-dids").textContent = `Live T3N Unique DIDs: ${t.uniqueDids}`;
    document.getElementById("m-dids").textContent = String(t.uniqueDids);
    document.getElementById("m-batches").textContent = String(t.totalCalls);
    document.getElementById("m-events").textContent = String(t.successfulCalls);
    if (data.wasmBytes > 0) {
      document.getElementById("m-wasm").textContent = `${Math.round(data.wasmBytes / 1024)} KB`;
    }
    document.getElementById("telemetry-note").textContent = t.note;
  } catch {
    document.getElementById("pill-mode").textContent = "Mode: Static Preview (Connect runner + T3N_API_KEY for live T3N)";
  }
}

loadStatus();
