import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AUTOMATION_EVENT_TYPES } from "../schema";

export type AutomationEventType = (typeof AUTOMATION_EVENT_TYPES)[number];

/** Input needed to emit one borrow-request notification event. */
export interface BorrowRequestEventInput {
  eventType: AutomationEventType;
  requestId: Id<"borrowRequests">;
  toolId: Id<"tools">;
  toolName: string;
  /** Display name only — never an email or Clerk subject. */
  borrowerName?: string;
  /** Display name only. */
  lenderName?: string;
  requestedStartDate: string;
  requestedEndDate: string;
  status: "pending" | "approved" | "declined" | "cancelled";
  actor: "borrower" | "lender";
  loanId?: Id<"loans">;
  now: number;
}

/** UTC calendar day, `YYYY-MM-DD`, used for loan due dates and reminder keys. */
export function utcDayString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Whole days between two `YYYY-MM-DD` days (later - earlier). */
export function daysBetween(earlier: string, later: string): number {
  const earlierMs = Date.parse(`${earlier}T00:00:00.000Z`);
  const laterMs = Date.parse(`${later}T00:00:00.000Z`);
  if (!Number.isFinite(earlierMs) || !Number.isFinite(laterMs)) return 0;
  return Math.max(0, Math.round((laterMs - earlierMs) / 86_400_000));
}

/**
 * Build the exact JSON body that is HMAC-signed and sent to n8n.
 *
 * Data minimisation: display names and listing/date metadata only. No email
 * addresses, Clerk subjects, roles, or free-text messages are included. Key
 * order is fixed so n8n can verify the signature by re-serializing the parsed
 * body, and the same string stored in `automationEvents.payload` is what is
 * sent (and what the action signs).
 */
export function buildBorrowEventPayload(input: BorrowRequestEventInput): string {
  const payload: Record<string, string | null> = {
    event: input.eventType,
    occurredAt: new Date(input.now).toISOString(),
    requestId: input.requestId,
    toolId: input.toolId,
    toolName: input.toolName,
    status: input.status,
    actor: input.actor,
    requestedStartDate: input.requestedStartDate,
    requestedEndDate: input.requestedEndDate,
    borrowerName: input.borrowerName ?? null,
    lenderName: input.lenderName ?? null,
  };
  if (input.loanId !== undefined) {
    payload.loanId = input.loanId;
  }
  return JSON.stringify(payload);
}

/**
 * Record an outbound event and schedule its delivery.
 *
 * Called from inside the borrow-request mutation, so the event row commits (or
 * rolls back) atomically with the state change it describes. The scheduled
 * action runs only after the transaction commits, which means failed
 * mutations never produce a notification.
 */
export async function enqueueBorrowRequestEvent(
  ctx: MutationCtx,
  input: BorrowRequestEventInput,
): Promise<string> {
  const eventId = `evt_${crypto.randomUUID()}`;
  const payload = buildBorrowEventPayload(input);

  await ctx.db.insert("automationEvents", {
    eventId,
    eventType: input.eventType,
    requestId: input.requestId,
    toolId: input.toolId,
    loanId: input.loanId,
    payload,
    status: "pending",
    attempts: 0,
    createdAt: input.now,
  });

  // Delivery is asynchronous: the mutation must not perform network I/O.
  await ctx.scheduler.runAfter(0, internal.automation.deliverBorrowEvent, {
    eventId,
  });

  return eventId;
}
