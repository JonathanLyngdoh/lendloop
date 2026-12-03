import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyInboundRequest } from "./lib/hmac";
import { utcDayString } from "./lib/automation";
import {
  MAX_OVERDUE_LOANS,
  MAX_REMINDER_BATCH,
} from "./automation";

/**
 * HTTP endpoints used by the n8n automation runner.
 *
 * Both routes are authenticated with HMAC-SHA256 over
 * `${timestamp}.${METHOD}.${pathname}.${sha256(rawBody)}`, using the
 * `N8N_SHARED_SECRET` Convex environment variable. Requests without a valid,
 * fresh signature get a generic 401. If the secret is not configured the
 * routes fail closed with 503.
 *
 * These routes are not part of the public product surface: they never accept a
 * Clerk identity and never expose profiles, emails, or unrelated records.
 */

const http = httpRouter();

/** Maximum accepted request-body size (defensive limit). */
const MAX_BODY_BYTES = 256 * 1024;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function unauthorized(): Response {
  return jsonResponse(401, { error: "unauthorized" });
}

/**
 * GET /automation/overdue-loans?limit=50
 *
 * Returns active loans due before today that have not already been reminded
 * today. Fields: loanId, toolName, borrowerName, dueDate, daysOverdue.
 */
http.route({
  path: "/automation/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await verifyInboundRequest(request, "");
    if (!auth.ok) {
      return auth.status === 503
        ? jsonResponse(503, { error: auth.error })
        : unauthorized();
    }

    const url = new URL(request.url);
    const rawLimit = url.searchParams.get("limit");
    let limit = 50;
    if (rawLimit !== null) {
      if (!/^\d{1,3}$/.test(rawLimit)) {
        return jsonResponse(400, { error: "invalid_limit" });
      }
      limit = Number.parseInt(rawLimit, 10);
      if (limit < 1 || limit > MAX_OVERDUE_LOANS) {
        return jsonResponse(400, { error: "invalid_limit" });
      }
    }

    const result = await ctx.runQuery(internal.automation.listOverdueLoans, {
      today: utcDayString(),
      limit,
    });
    return jsonResponse(200, result);
  }),
});

/**
 * POST /automation/overdue-reminders
 * Body: `{ "reminders": [{ "loanId", "remindedOn", "status", "channel", "messageId"? }] }`
 *
 * Writes one reminder log per loan per UTC day. Duplicate deliveries are
 * reported, not inserted again. Individual malformed or ineligible loans are
 * rejected without failing the whole batch.
 */
http.route({
  path: "/automation/overdue-reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: "payload_too_large" });
    }

    const auth = await verifyInboundRequest(request, rawBody);
    if (!auth.ok) {
      return auth.status === 503
        ? jsonResponse(503, { error: auth.error })
        : unauthorized();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: "invalid_json" });
    }

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !Array.isArray((parsed as { reminders?: unknown }).reminders)
    ) {
      return jsonResponse(400, { error: "invalid_payload" });
    }

    const rawReminders = (parsed as { reminders: unknown[] }).reminders;
    if (rawReminders.length > MAX_REMINDER_BATCH) {
      return jsonResponse(400, { error: "batch_too_large" });
    }

    const normalized: Array<{
      loanId: string;
      remindedOn: string;
      status: "sent" | "failed";
      channel: string;
      messageId?: string;
    }> = [];
    const rejected: Array<{ loanId: string; reason: string }> = [];

    for (const item of rawReminders) {
      if (typeof item !== "object" || item === null) {
        rejected.push({ loanId: "", reason: "invalid_item" });
        continue;
      }
      const record = item as Record<string, unknown>;
      const loanId = typeof record.loanId === "string" ? record.loanId : "";
      const remindedOn =
        typeof record.remindedOn === "string" ? record.remindedOn : "";
      const status =
        record.status === "sent"
          ? "sent"
          : record.status === "failed"
            ? "failed"
            : null;
      const channel = typeof record.channel === "string" ? record.channel : "mock";
      const messageId =
        typeof record.messageId === "string" ? record.messageId : undefined;

      if (!loanId || !/^\d{4}-\d{2}-\d{2}$/.test(remindedOn) || status === null) {
        rejected.push({ loanId, reason: "invalid_item" });
        continue;
      }

      normalized.push({ loanId, remindedOn, status, channel, messageId });
    }

    const result = await ctx.runMutation(
      internal.automation.recordOverdueReminders,
      { reminders: normalized },
    );

    return jsonResponse(200, {
      ...result,
      rejected: [...rejected, ...result.rejected],
    });
  }),
});

export default http;
