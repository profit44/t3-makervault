import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONTRACT_TAIL,
  CONTRACT_VERSION,
  WASM_ARTIFACT_PATH,
  previewQualifyCommission,
  previewVerifyMilestone,
  type BuyerProfile,
  type CommissionQuoteRequest,
  type MilestoneReleaseRequest,
} from "./config.js";
import { fetchLiveTelemetry } from "./audit-telemetry.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const WEB_DIR = resolve(__dirname, "../../web");
const PORT = Number(process.env.PORT ?? 8795);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

    if (req.method === "GET" && url.pathname === "/api/status") {
      let wasmBytes = 0;
      try {
        wasmBytes = (await stat(WASM_ARTIFACT_PATH)).size;
      } catch {
        wasmBytes = 0;
      }
      const telemetry = await fetchLiveTelemetry();
      return sendJson(res, 200, {
        project: "MakerVault",
        sdk: "@terminal3/t3n-sdk",
        contractTail: CONTRACT_TAIL,
        contractVersion: CONTRACT_VERSION,
        wasmCompiled: wasmBytes > 0,
        wasmBytes,
        telemetry,
      });
    }

    if (req.method === "POST" && url.pathname === "/api/preview/qualify") {
      const body = (await readJsonBody(req)) as {
        profile: BuyerProfile;
        quote: CommissionQuoteRequest;
      };
      return sendJson(res, 200, {
        mode: "local-enclave-preview",
        verdict: previewQualifyCommission(body.profile, body.quote),
      });
    }

    if (req.method === "POST" && url.pathname === "/api/preview/milestone") {
      const body = (await readJsonBody(req)) as {
        profile: BuyerProfile;
        milestone: MilestoneReleaseRequest;
      };
      return sendJson(res, 200, {
        mode: "local-enclave-preview",
        verdict: previewVerifyMilestone(body.profile, body.milestone),
      });
    }

    // Static web UI
    const relPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const safePath = resolve(WEB_DIR, "." + relPath);
    if (!safePath.startsWith(WEB_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    const data = await readFile(safePath);
    const mime = MIME[extname(safePath)] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    res.end(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 400, { error: msg });
  }
});

server.listen(PORT, () => {
  console.log(`MakerVault server running at http://localhost:${PORT}`);
});
