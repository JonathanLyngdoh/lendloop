/**
 * HMAC-SHA256 helpers shared by both automation directions.
 *
 * Convex functions run on a Web-Crypto runtime, so this module uses
 * `crypto.subtle` (never Node's `crypto` module). n8n mirrors the same
 * algorithms in its Code nodes.
 *
 * SIGNING FORMATS
 * ---------------
 * Outbound (Convex -> n8n):
 *   base   = `${timestamp}.${idempotencyKey}.${rawBody}`
 *   header = `sha256=<lowercase hex HMAC-SHA256(secret, base)>`
 *
 * Inbound (n8n -> Convex):
 *   base   = `${timestamp}.${METHOD}.${pathname}.${sha256hex(rawBody)}`
 *   header = `sha256=<lowercase hex HMAC-SHA256(secret, base)>`
 *
 * `timestamp` is Unix **seconds** as a string. Receivers reject requests whose
 * timestamp is more than `MAX_CLOCK_SKEW_SECONDS` away from their own clock.
 */

const encoder = new TextEncoder();

/** Maximum accepted clock difference for signed requests (5 minutes). */
export const MAX_CLOCK_SKEW_SECONDS = 300;

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** SHA-256 of a UTF-8 string, lowercase hex. */
export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(message));
  return bytesToHex(new Uint8Array(digest));
}

/** HMAC-SHA256 of a UTF-8 string, lowercase hex. */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Constant-time comparison of two hex digests. Returns false for malformed
 * input rather than throwing, so callers can answer with a generic 401.
 */
export function timingSafeEqualHex(left: string, right: string): boolean {
  const leftBytes = hexToBytes(left);
  const rightBytes = hexToBytes(right);
  if (leftBytes === null || rightBytes === null) return false;
  if (leftBytes.length !== rightBytes.length) return false;

  let difference = 0;
  for (let index = 0; index < leftBytes.length; index += 1) {
    difference |= leftBytes[index] ^ rightBytes[index];
  }
  return difference === 0;
}

/** Canonical string signed for Convex -> n8n deliveries. */
export function buildOutboundSignatureBase(
  timestamp: string,
  idempotencyKey: string,
  rawBody: string,
): string {
  return `${timestamp}.${idempotencyKey}.${rawBody}`;
}

/** Canonical string signed for n8n -> Convex requests. */
export function buildInboundSignatureBase(
  timestamp: string,
  method: string,
  pathname: string,
  bodyHash: string,
): string {
  return `${timestamp}.${method.toUpperCase()}.${pathname}.${bodyHash}`;
}

export type SignatureVerification =
  | { ok: true; timestamp: number }
  | { ok: false; reason: "invalid_timestamp" | "stale_timestamp" | "invalid_signature" };

/**
 * Verify an inbound signature without touching process environment or HTTP
 * objects, so it can be unit-tested and reused by the HTTP action.
 */
export async function verifyInboundSignature(args: {
  secret: string;
  method: string;
  pathname: string;
  timestamp: string;
  signature: string;
  rawBody: string;
  nowSeconds?: number;
}): Promise<SignatureVerification> {
  if (!/^\d{10}$/.test(args.timestamp)) {
    return { ok: false, reason: "invalid_timestamp" };
  }

  const timestamp = Number.parseInt(args.timestamp, 10);
  const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "stale_timestamp" };
  }

  if (!/^sha256=[0-9a-f]{64}$/i.test(args.signature)) {
    return { ok: false, reason: "invalid_signature" };
  }

  const bodyHash = await sha256Hex(args.rawBody);
  const base = buildInboundSignatureBase(
    args.timestamp,
    args.method,
    args.pathname,
    bodyHash,
  );
  const expected = await hmacSha256Hex(args.secret, base);
  const provided = args.signature.slice("sha256=".length).toLowerCase();
  if (!timingSafeEqualHex(expected, provided)) {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true, timestamp };
}

export type InboundAuthResult =
  | { ok: true; timestamp: number }
  | { ok: false; status: 401 | 503; error: string };

/**
 * Verify an HTTP request signed by n8n. The raw body must be read once by the
 * caller and passed here unchanged — re-serializing JSON changes the bytes and
 * invalidates the signature.
 */
export async function verifyInboundRequest(
  request: Request,
  rawBody: string,
): Promise<InboundAuthResult> {
  const secret = process.env.N8N_SHARED_SECRET;
  if (!secret) {
    // Fail closed: without a configured secret no request is trusted.
    return { ok: false, status: 503, error: "automation_not_configured" };
  }

  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return { ok: false, status: 401, error: "unauthorized" };
  }

  const result = await verifyInboundSignature({
    secret,
    method: request.method,
    pathname,
    timestamp: request.headers.get("x-lendloop-timestamp") ?? "",
    signature: request.headers.get("x-lendloop-signature") ?? "",
    rawBody,
  });

  if (!result.ok) {
    // Do not distinguish "missing" from "wrong" in the response.
    return { ok: false, status: 401, error: "unauthorized" };
  }
  return { ok: true, timestamp: result.timestamp };
}
