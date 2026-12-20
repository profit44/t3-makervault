import { connectWithKey, requireEnv, CONTRACT_TAIL } from "./config.js";

/**
 * Traction telemetry read from Terminal 3's organisation activity log
 * (`client.getActivityLog()`), which records every audited contract dispatch
 * with host-stamped `actor`, `on_behalf_of`, `contract`, `function`, `outcome`
 * and the contract's `custom` labels.
 *
 * NOTE: `client.getAuditEvents()` is a different method: it returns the caller's
 * own `logging::audit` events. MakerVault's contract does not emit those, so it
 * is not used for traction.
 */

export interface ActivityRow {
  seq_no: number;
  timestamp_ms: number;
  caller_type: string;
  actor: string;
  on_behalf_of: string;
  contract: string;
  function: string;
  outcome: string;
  custom?: Record<string, string>;
}

export interface TelemetrySnapshot {
  mode: "live-t3n" | "unconfigured";
  env: string;
  tenantDid?: string;
  /** Number of MakerVault activity-log entries (all outcomes). */
  totalCalls: number;
  /** MakerVault calls whose host-stamped outcome is "success". */
  successfulCalls: number;
  /** Distinct `on_behalf_of` DIDs across successful MakerVault calls. */
  uniqueDids: number;
  outcomes: Record<string, number>;
  operations: Record<string, number>;
  recentCalls: ActivityRow[];
  note: string;
}

interface ActivityLogReader {
  getActivityLog(opts?: { limit?: number; before_seq?: number }): Promise<{
    entries: ActivityRow[];
    next_seq?: number | null;
  }>;
}

/** Keep only entries produced by the MakerVault contract. */
export function isMakerVaultEntry(entry: Pick<ActivityRow, "contract" | "custom">): boolean {
  const contract = entry.contract ?? "";
  return contract.endsWith(`:${CONTRACT_TAIL}`) || Boolean(entry.custom && entry.custom.vault_op);
}

/**
 * Pure aggregation so it can be unit-tested without a live Terminal 3 session.
 * uniqueDids counts distinct `on_behalf_of` DIDs on successful calls only.
 */
export function summarizeActivity(entries: ActivityRow[], env: string, tenantDid?: string): TelemetrySnapshot {
  const rows = entries.filter(isMakerVaultEntry);
  const dids = new Set<string>();
  const outcomes: Record<string, number> = {};
  const operations: Record<string, number> = {};
  let successfulCalls = 0;

  for (const e of rows) {
    outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
    operations[e.function] = (operations[e.function] ?? 0) + 1;
    if (e.outcome === "success") {
      successfulCalls += 1;
      if (e.on_behalf_of) dids.add(e.on_behalf_of);
    }
  }

  return {
    mode: "live-t3n",
    env,
    tenantDid,
    totalCalls: rows.length,
    successfulCalls,
    uniqueDids: dids.size,
    outcomes,
    operations,
    recentCalls: rows.slice(0, 15),
    note:
      "Read directly from the Terminal 3 organisation activity log (client.getActivityLog), filtered to the MakerVault contract. " +
      "uniqueDids = distinct on_behalf_of DIDs on successful calls. A self-test by the developer counts as the developer's own DID, not as outside adoption.",
  };
}

export async function fetchLiveTelemetry(): Promise<TelemetrySnapshot> {
  const apiKey = process.env.T3N_API_KEY?.trim();
  if (!apiKey) {
    return {
      mode: "unconfigured",
      env: process.env.T3N_ENV ?? "testnet",
      totalCalls: 0,
      successfulCalls: 0,
      uniqueDids: 0,
      outcomes: {},
      operations: {},
      recentCalls: [],
      note: "No live T3N_API_KEY configured yet. Connect a claimed Terminal 3 key to read verified T3N activity-log metrics.",
    };
  }

  const session = await connectWithKey(apiKey);
  const reader = session.client as unknown as ActivityLogReader;
  const all: ActivityRow[] = [];
  let cursor: number | undefined;
  // Page until next_seq is null (a short page does not mean the end).
  for (let pages = 0; pages < 50; pages += 1) {
    const page = await reader.getActivityLog({
      limit: 200,
      ...(cursor !== undefined ? { before_seq: cursor } : {}),
    });
    all.push(...(page.entries ?? []));
    if (page.next_seq === null || page.next_seq === undefined) break;
    cursor = page.next_seq;
  }

  return summarizeActivity(all, session.env, session.did);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  requireEnv("T3N_API_KEY");
  fetchLiveTelemetry()
    .then((snap) => console.log(JSON.stringify(snap, null, 2)))
    .catch((err) => {
      console.error("audit-telemetry failed:", err);
      process.exit(1);
    });
}
