import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  buildOutboundSignatureBase,
  hmacSha256Hex,
} from "./lib/hmac";
import { daysBetween, utcDayString } from "./lib/automation";

/**
 * Milestone 3 automation backend.
 *
 * OUTBOUND (Convex -> n8n)
 *  - `lib/automation.enqueueBorrowRequestEvent` writes an `automationEvents`
 *    row in the borrow-request mutation and schedules `deliverBorrowEvent`.
 *  - `deliverBorrowEvent` signs the stored payload with HMAC-SHA256, POSTs it
 *    to `N8N_BORROW_WEBHOOK_URL`, and records delivered/failed/skipped state.
 *    Failures are retried at most `MAX_DELIVERY_ATTEMPTS` times.
 *
 * INBOUND (n8n -> Convex)
 *  - HTTP routes in `convex/http.ts` verify an HMAC signature over
 *    `${timestamp}.${METHOD}.${path}.${sha256(body)}` using `N8N_SHARED_SECRET`.
 *  - `listOverdueLoans` returns only the fields needed for a reminder.
 *  - `recordOverdueReminders` writes one `reminderLogs` row per loan per UTC
 *    day, which makes retries idempotent.
 *
 * Nothing here is callable from the browser: every database function is
 * internal, and HTTP routes require a valid HMAC signature.
 */

/** Delivery retries after the first attempt. */
export const MAX_DELIVERY_ATTEMPTS = 3;

/** Maximum reminders accepted in one write-back batch. */
export const MAX_REMINDER_BATCH = 100;

/** Maximum overdue loans returned by one read. */
export const MAX_OVERDUE_LOANS = 200;

type DeliverBorrowEventResult =
  | { ok: boolean; reason: string }
  | { ok: boolean; delivered: true; statusCode: number }
  | {
      ok: false;
      delivered: false;
      attempts: number;
      final: boolean;
      error: string;
    };

const reminderInputValidator = v.object({
  loanId: v.string(),
  remindedOn: v.string(),
  status: v.union(v.literal("sent"), v.literal("failed")),
  channel: v.string(),
  messageId: v.optional(v.string()),
});

export const getEvent = internalQuery({
  args: { eventId: v.string() },
  handler: async (ctx, args): Promise<Doc<"automationEvents"> | null> => {
    return await ctx.db
      .query("automationEvents")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .first();
  },
});

export const markEventDelivered = internalMutation({
  args: {
    eventId: v.string(),
    attempts: v.number(),
    statusCode: v.number(),
  },
  handler: async (ctx, args) => {
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .first();
    if (event === null) return { updated: false };

    const now = Date.now();
    await ctx.db.patch(event._id, {
      status: "delivered",
      attempts: args.attempts,
      deliveredAt: now,
      lastAttemptAt: now,
      lastError: undefined,
    });
    return { updated: true, statusCode: args.statusCode };
  },
});

export const markEventAttemptFailed = internalMutation({
  args: {
    eventId: v.string(),
    attempts: v.number(),
    error: v.string(),
    final: v.boolean(),
  },
  handler: async (ctx, args) => {
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .first();
    if (event === null) return { updated: false };

    await ctx.db.patch(event._id, {
      // Keep retrying while attempts remain; otherwise surface a terminal
      // failure so it is visible in the Convex dashboard.
      status: args.final ? "failed" : "pending",
      attempts: args.attempts,
      lastAttemptAt: Date.now(),
      lastError: args.error,
    });
    return { updated: true, final: args.final };
  },
});

export const markEventSkipped = internalMutation({
  args: { eventId: v.string(), reason: v.string() },
  handler: async (ctx, args) => {
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_event_id", (q) => q.eq("eventId", args.eventId))
      .first();
    if (event === null) return { updated: false };

    await ctx.db.patch(event._id, {
      status: "skipped",
      lastError: args.reason,
      lastAttemptAt: Date.now(),
    });
    return { updated: true };
  },
});

/**
 * Sign and deliver one stored event to n8n.
 *
 * Idempotent: an event that is already delivered/skipped is a no-op, so
 * duplicate scheduler runs cannot notify twice. A failed attempt is retried
 * with a short backoff until `MAX_DELIVERY_ATTEMPTS` is reached.
 */
export const deliverBorrowEvent = internalAction({
  args: { eventId: v.string() },
  handler: async (ctx, args): Promise<DeliverBorrowEventResult> => {
    const event = await ctx.runQuery(internal.automation.getEvent, {
      eventId: args.eventId,
    });
    if (event === null) {
      return { ok: false, reason: "not_found" };
    }
    if (event.status === "delivered" || event.status === "skipped") {
      return { ok: true, reason: "already_processed" };
    }

    const webhookUrl = process.env.N8N_BORROW_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.automation.markEventSkipped, {
        eventId: args.eventId,
        reason: "not_configured",
      });
      return { ok: true, reason: "not_configured" };
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await hmacSha256Hex(
      secret,
      buildOutboundSignatureBase(timestamp, event.eventId, event.payload),
    );

    let failure: string | null = null;
    let statusCode = 0;
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-event": event.eventType,
          "x-lendloop-timestamp": timestamp,
          "x-lendloop-idempotency-key": event.eventId,
          "x-lendloop-signature": `sha256=${signature}`,
          "user-agent": "LendLoop-Convex-Automation/1.0",
        },
        body: event.payload,
      });
      statusCode = response.status;
      if (!response.ok) {
        failure = `HTTP ${response.status}`;
      }
    } catch (error) {
      // Never persist an error message that might contain the webhook URL.
      failure = error instanceof Error ? error.name : "network_error";
    }

    if (failure === null) {
      await ctx.runMutation(internal.automation.markEventDelivered, {
        eventId: args.eventId,
        attempts: event.attempts + 1,
        statusCode,
      });
      return { ok: true, delivered: true, statusCode };
    }

    const attempts = event.attempts + 1;
    const final = attempts >= MAX_DELIVERY_ATTEMPTS;
    await ctx.runMutation(internal.automation.markEventAttemptFailed, {
      eventId: args.eventId,
      attempts,
      error: failure,
      final,
    });

    if (!final) {
      // Bounded exponential-ish backoff: 1 minute, then 2 minutes.
      await ctx.scheduler.runAfter(
        attempts * 60_000,
        internal.automation.deliverBorrowEvent,
        { eventId: args.eventId },
      );
    }

    return { ok: false, delivered: false, attempts, final, error: failure };
  },
});

/**
 * Return active loans whose due date is before `today` and that have not been
 * reminded today. Only reminder-relevant fields are returned.
 */
export const listOverdueLoans = internalQuery({
  args: {
    today: v.string(),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.today)) {
      throw new ConvexError({ code: "VALIDATION", message: "Invalid day." });
    }
    const limit = Math.min(Math.max(Math.trunc(args.limit), 1), MAX_OVERDUE_LOANS);

    const activeLoans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .take(500);

    const remindersToday = await ctx.db
      .query("reminderLogs")
      .withIndex("by_day", (q) => q.eq("remindedOn", args.today))
      .collect();
    const alreadyReminded = new Set(remindersToday.map((log) => log.loanId));

    const overdue = activeLoans
      .filter((loan) => loan.dueDate < args.today)
      .filter((loan) => !alreadyReminded.has(loan._id))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
      .slice(0, limit);

    const loans = await Promise.all(
      overdue.map(async (loan) => {
        const tool = await ctx.db.get(loan.toolId);
        return {
          loanId: loan._id as string,
          toolName: tool?.name ?? "a LendLoop tool",
          borrowerName: loan.borrowerName ?? "A neighbor",
          dueDate: loan.dueDate,
          daysOverdue: daysBetween(loan.dueDate, args.today),
        };
      }),
    );

    return { date: args.today, loans };
  },
});

/**
 * Persist reminder outcomes. One row per loan per UTC day is the idempotency
 * record; duplicate write-backs are counted, not inserted again.
 */
export const recordOverdueReminders = internalMutation({
  args: {
    reminders: v.array(reminderInputValidator),
  },
  handler: async (ctx, args) => {
    if (args.reminders.length > MAX_REMINDER_BATCH) {
      throw new ConvexError({
        code: "VALIDATION",
        message: `At most ${MAX_REMINDER_BATCH} reminders per batch.`,
      });
    }

    const today = utcDayString();
    let processed = 0;
    let duplicates = 0;
    const rejected: Array<{ loanId: string; reason: string }> = [];

    for (const reminder of args.reminders) {
      try {
        if (reminder.remindedOn !== today) {
          rejected.push({ loanId: reminder.loanId, reason: "stale_day" });
          continue;
        }

        const loanId = ctx.db.normalizeId("loans", reminder.loanId);
        if (loanId === null) {
          rejected.push({ loanId: reminder.loanId, reason: "invalid_loan" });
          continue;
        }

        const loan = await ctx.db.get(loanId);
        if (loan === null) {
          rejected.push({ loanId: reminder.loanId, reason: "not_found" });
          continue;
        }
        if (loan.status !== "active") {
          rejected.push({ loanId: reminder.loanId, reason: "not_active" });
          continue;
        }
        if (loan.dueDate >= today) {
          rejected.push({ loanId: reminder.loanId, reason: "not_overdue" });
          continue;
        }

        const existing = await ctx.db
          .query("reminderLogs")
          .withIndex("by_loan_and_day", (q) =>
            q.eq("loanId", loanId).eq("remindedOn", today),
          )
          .first();
        if (existing !== null) {
          duplicates += 1;
          continue;
        }

        await ctx.db.insert("reminderLogs", {
          loanId,
          remindedOn: today,
          status: reminder.status,
          channel: reminder.channel.trim().slice(0, 40) || "mock",
          messageId: reminder.messageId?.trim().slice(0, 200) || undefined,
          createdAt: Date.now(),
        });
        processed += 1;
      } catch {
        rejected.push({ loanId: reminder.loanId, reason: "invalid" });
      }
    }

    return { date: today, processed, duplicates, rejected };
  },
});
