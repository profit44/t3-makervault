import { connectWithKey, requireEnv } from "./config.js";

export interface TelemetrySnapshot {
  mode: "live-t3n" | "unconfigured";
  env: string;
  tenantDid?: string;
  totalBatches: number;
  totalEvents: number;
  uniqueDids: number;
  operations: Record<string, number>;
  recentBatches: unknown[];
  note: string;
}

export async function fetchLiveTelemetry(): Promise<TelemetrySnapshot> {
  const apiKey = process.env.T3N_API_KEY?.trim();
  if (!apiKey) {
    return {
      mode: "unconfigured",
      env: process.env.T3N_ENV ?? "testnet",
      totalBatches: 0,
      totalEvents: 0,
      uniqueDids: 0,
      operations: {},
      recentBatches: [],
      note: "No live T3N_API_KEY configured yet. Connect a claimed Terminal 3 key to stream verified T3N DID & activity metrics.",
    };
  }

  const session = await connectWithKey(apiKey);
  const auditPage = await session.client.getAuditEvents({ limit: 100 });
  const batches = auditPage.batches ?? [];

  const didSet = new Set<string>();
  const ops: Record<string, number> = {};
  let totalEvents = 0;

  for (const batch of batches) {
    const rawBatch = batch as unknown as Record<string, unknown>;
    const did = typeof rawBatch.pii_did === "string"
      ? rawBatch.pii_did
      : typeof rawBatch.actor_did === "string"
        ? rawBatch.actor_did
        : undefined;
    if (did) didSet.add(did);

    const fn = typeof rawBatch.function_name === "string" ? rawBatch.function_name : "unknown";
    ops[fn] = (ops[fn] ?? 0) + 1;
    totalEvents += Array.isArray(batch.events) ? batch.events.length : 0;
  }

  return {
    mode: "live-t3n",
    env: session.env,
    tenantDid: session.did,
    totalBatches: batches.length,
    totalEvents,
    uniqueDids: didSet.size,
    operations: ops,
    recentBatches: batches.slice(0, 15),
    note: "Verified live data read directly from Terminal 3 audit trail (client.getAuditEvents).",
  };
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
