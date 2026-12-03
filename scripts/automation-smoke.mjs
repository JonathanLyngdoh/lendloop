#!/usr/bin/env node
// @ts-check
/**
 * LendLoop Milestone 3 - automation smoke test.
 *
 * Signs a GET request against Convex's `/automation/overdue-loans` endpoint
 * using the same HMAC format n8n would use, then prints the response.
 *
 * Prerequisites:
 *   - Set LENDLOOP_CONVEX_SITE_URL, LENDLOOP_N8N_SHARED_SECRET (and optionally
 *     LENDLOOP_N8N_SHARED_SECRET must equal Convex N8N_SHARED_SECRET).
 *   - Copy this pattern: `node --env-file=.env.n8n scripts/automation-smoke.mjs overdue-loans`
 *
 * Does NOT write secrets anywhere. Reads from env only.
 */

import crypto from "crypto";

const SITE_URL = process.env.LENDLOOP_CONVEX_SITE_URL;
const SHARED_SECRET = process.env.LENDLOOP_N8N_SHARED_SECRET;
function usage() {
  console.error(
    `Usage: node ${process.argv[1]} <overdue-loans|overdue-reminders [body file]>

Reads:
  LENDLOOP_CONVEX_SITE_URL  Convex .convex.site base URL
  LENDLOOP_N8N_SHARED_SECRET HMAC secret matching Convex N8N_SHARED_SECRET`,
  );
  process.exit(1);
}

const command = process.argv[2];
if (!command) usage();

if (!SITE_URL) {
  console.error("Error: LENDLOOP_CONVEX_SITE_URL is not set");
  process.exit(1);
}
if (!SHARED_SECRET) {
  console.error("Error: LENDLOOP_N8N_SHARED_SECRET is not set");
  process.exit(1);
}

const timestamp = String(Math.floor(Date.now() / 1000));

async function sha256Hex(input: string): Promise<string> {
  const buf = Buffer.isBuffer(input)
    ? input
    : Buffer.from(input, "utf8");
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function hmacSha256Hex(secret: string, data: string): Promise<string> {
  return crypto.createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

async function run() {
  const base = SITE_URL.replace(/\/+$/, "");

  if (command === "overdue-loans") {
    const path = "/automation/overdue-loans";
    const limit = process.argv[3] ?? "100";
    const body = "";
    const bodyHash = await sha256Hex(body);
    const signature = await hmacSha256Hex(
      SHARED_SECRET,
      `${timestamp}.GET.${path}.${bodyHash}`,
    );

    const url = `${base}${path}?limit=${encodeURIComponent(limit)}`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-lendloop-timestamp": timestamp,
        "x-lendloop-signature": `sha256=${signature}`,
      },
    });

    const text = await response.text();
    console.log(`GET ${path} limit=${limit}`);
    console.log(`status: ${response.status}`);
    console.log(`body: ${text}`);
    process.exit(response.ok ? 0 : 1);
  }

  if (command === "overdue-reminders") {
    const bodyFile = process.argv[3];
    if (!bodyFile) usage();
    const fs = await import("fs:promises");
    const body = (await fs.readFile(bodyFile, "utf8")).trim();
    JSON.parse(body); // validate shape up front

    const path = "/automation/overdue-reminders";
    const bodyHash = await sha256Hex(body);
    const signature = await hmacSha256Hex(
      SHARED_SECRET,
      `${timestamp}.POST.${path}.${bodyHash}`,
    );

    const url = `${base}${path}`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-lendloop-timestamp": timestamp,
        "x-lendloop-signature": `sha256=${signature}`,
      },
      body,
    });

    const text = await response.text();
    console.log(`POST ${path} (from ${bodyFile})`);
    console.log(`status: ${response.status}`);
    console.log(`body: ${text}`);
    process.exit(response.ok ? 0 : 1);
  }

  usage();
}

run().catch((error) => {
  console.error(error?.message ?? String(error));
  process.exit(1);
});
