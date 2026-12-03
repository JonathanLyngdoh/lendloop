import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * LendLoop schema (Milestone 2).
 *
 * IDENTITY MODEL
 * --------------
 * Every user-owned record stores the Clerk **subject** (`user_...`) taken from
 * `ctx.auth.getUserIdentity().subject`. The subject is derived from the JWT
 * that Convex itself verified — it is never read from client arguments. Any
 * function that needs "who is calling" therefore reads `identity.subject` and
 * ignores whatever the browser sent.
 *
 * TABLES
 * ------
 *  - `users`          : one row per Clerk user. Role + trusted-lender flag.
 *  - `tools`          : listings. Owner-scoped, optionally public.
 *  - `borrowRequests` : a borrower's *intent* for a tool over a date range.
 *  - `loans`          : the concrete lending agreement created when a request
 *                       is approved. Requests and loans are deliberately
 *                       separate records: a request can be declined/cancelled
 *                       without ever becoming a loan, and a completed loan is
 *                       retained for history.
 *
 * MONEY
 * -----
 * All monetary values are integer cents (`dailyRateCents`). Never floats.
 *
 * LOCATION
 * --------
 * Only coarse, human-readable neighbourhood labels are stored
 * (`locationLabel`). Precise residential addresses are never accepted.
 *
 * TIMESTAMPS
 * ----------
 * `createdAt` / `updatedAt` are epoch milliseconds (`Date.now()`).
 * Loan/borrow date ranges are **calendar-day** values stored as `YYYY-MM-DD`
 * strings so that "start day" and "due day" compare lexicographically without
 * timezone drift. They are validated as real dates on the backend.
 */

export const TOOL_CONDITIONS = ["new", "like_new", "good", "fair", "worn"] as const;
export const TOOL_VISIBILITIES = ["public", "private"] as const;
export const REQUEST_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
] as const;
export const LOAN_STATUSES = ["active", "returned", "cancelled"] as const;
export const USER_ROLES = ["user", "admin"] as const;
export const AUTOMATION_EVENT_TYPES = [
  "borrow_request.created",
  "borrow_request.approved",
  "borrow_request.declined",
  "borrow_request.cancelled",
] as const;
export const AUTOMATION_EVENT_STATUSES = [
  "pending",
  "delivered",
  "failed",
  "skipped",
] as const;
export const REMINDER_STATUSES = ["sent", "failed"] as const;

/** Calendar day string, e.g. "2026-12-04". */
export const dayStringValidator = v.string();

export default defineSchema({
  /**
   * One row per Clerk user. Created on first authenticated write (lazy sync)
   * or by the `users.syncMe` mutation.
   *
   * The Clerk subject is the primary key-like field and is indexed so lookups
   * stay O(log n).
   */
  users: defineTable({
    /** Clerk subject id (`user_...`). Never supplied by the browser. */
    clerkSubject: v.string(),
    /** Display name as shown to other neighbors. */
    name: v.string(),
    /** Email, when Clerk provides one. Never exposed by public queries. */
    email: v.optional(v.string()),
    /** Role. Defaulted to "user"; only an admin mutation can change it. */
    role: v.union(v.literal("user"), v.literal("admin")),
    /** Whether this lender is marked "Trusted Lender" by an admin. */
    trustedLender: v.boolean(),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
    /** Last update time, epoch ms. */
    updatedAt: v.number(),
  })
    .index("by_clerk_subject", ["clerkSubject"])
    .index("by_role", ["role"]),

  /**
   * Tool listings. `ownerId` is the Clerk subject of the lender.
   */
  tools: defineTable({
    /** Listing title, e.g. "Cordless drill". */
    name: v.string(),
    /** Short human-readable description. */
    description: v.string(),
    /** Free-form category, e.g. "Power tools". */
    category: v.string(),
    /** Condition of the item. */
    condition: v.union(
      v.literal("new"),
      v.literal("like_new"),
      v.literal("good"),
      v.literal("fair"),
      v.literal("worn"),
    ),
    /**
     * Photo storage ids (Convex file storage). Empty when no photo uploaded.
     * Only ids are stored — public URLs are derived on read so they can be
     * revoked when the file is deleted.
     */
    photoStorageIds: v.array(v.string()),
    /** Clerk subject of the listing owner. */
    ownerId: v.string(),
    /** Display name of the owner, denormalized for card rendering. */
    ownerName: v.optional(v.string()),
    /** Coarse neighborhood label only — never a precise street address. */
    locationLabel: v.optional(v.string()),
    /** Suggested daily borrowing rate in cents. Undefined = free to borrow. */
    dailyRateCents: v.optional(v.number()),
    /** Whether the tool is currently available to borrow. */
    available: v.boolean(),
    /** Public listings appear in `tools.listPublic`; private ones do not. */
    visibility: v.union(v.literal("public"), v.literal("private")),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
    /** Last update time, epoch ms. */
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_visibility", ["visibility"])
    .index("by_category", ["category"])
    .index("by_visibility_and_category", ["visibility", "category"])
    .index("by_owner_and_visibility", ["ownerId", "visibility"]),

  /**
   * A borrower's intent to borrow a tool for a date range.
   *
   * A request does NOT reserve the tool. Only an approval (which creates a
   * `loans` row) reserves it, and only for the approved date range.
   */
  borrowRequests: defineTable({
    /** Listing being requested. */
    toolId: v.id("tools"),
    /** Clerk subject of the requester. */
    borrowerId: v.string(),
    /** Display name of the requester, denormalized. */
    borrowerName: v.optional(v.string()),
    /** Requested first day of the borrow, `YYYY-MM-DD`. */
    requestedStartDate: dayStringValidator,
    /** Requested last day of the borrow, `YYYY-MM-DD`. */
    requestedEndDate: dayStringValidator,
    /** Optional message to the owner. */
    message: v.optional(v.string()),
    /** Request lifecycle. */
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("cancelled"),
    ),
    /** Set when the request was approved/declined/cancelled, epoch ms. */
    respondedAt: v.optional(v.number()),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
    /** Last update time, epoch ms. */
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_borrower_and_status", ["borrowerId", "status"])
    .index("by_tool_and_borrower", ["toolId", "borrowerId"])
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_status", ["status"]),

  /**
   * A concrete lending agreement. Created ONLY by approving a
   * `borrowRequests` row, in the same mutation (transactional).
   */
  loans: defineTable({
    /** Listing being lent. */
    toolId: v.id("tools"),
    /** The request that produced this loan. One loan per request. */
    requestId: v.id("borrowRequests"),
    /** Clerk subject of the borrower. */
    borrowerId: v.string(),
    /** Display name of the borrower, denormalized. */
    borrowerName: v.optional(v.string()),
    /** Clerk subject of the lender (the tool owner). */
    lenderId: v.string(),
    /** Display name of the lender, denormalized. */
    lenderName: v.optional(v.string()),
    /** First day of the loan, `YYYY-MM-DD`. */
    startDate: dayStringValidator,
    /** Day the tool is due back, `YYYY-MM-DD`. */
    dueDate: dayStringValidator,
    /** Loan lifecycle. */
    status: v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled")),
    /** Set when the lender marked the tool returned, epoch ms. */
    returnedAt: v.optional(v.number()),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
    /** Last update time, epoch ms. */
    updatedAt: v.number(),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_tool", ["toolId"])
    .index("by_request", ["requestId"])
    .index("by_due_date", ["dueDate"])
    .index("by_status", ["status"])
    .index("by_borrower_and_status", ["borrowerId", "status"])
    .index("by_lender_and_status", ["lenderId", "status"])
    .index("by_tool_and_status", ["toolId", "status"]),

  /**
   * Outbound automation events (Convex -> n8n).
   *
   * One row is inserted in the SAME transaction as the borrow-request change
   * that produced it, so an event exists if and only if the mutation
   * committed. Delivery to n8n happens afterwards in a scheduled action and is
   * retried a bounded number of times. `eventId` doubles as the idempotency
   * key sent to n8n; `status` prevents duplicate deliveries.
   *
   * `payload` is the exact JSON string that was (or will be) HMAC-signed and
   * sent. It contains display names and listing/date metadata only — never
   * email addresses, Clerk subjects, or other private profile data.
   */
  automationEvents: defineTable({
    /** Random, opaque idempotency key (`evt_...`). */
    eventId: v.string(),
    /** One of AUTOMATION_EVENT_TYPES. */
    eventType: v.string(),
    /** Originating borrow request. */
    requestId: v.id("borrowRequests"),
    /** Listing involved. */
    toolId: v.id("tools"),
    /** Loan created by an approval, when applicable. */
    loanId: v.optional(v.id("loans")),
    /** Canonical JSON body exactly as signed and sent. */
    payload: v.string(),
    /** Delivery state. */
    status: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    /** Delivery attempts so far. */
    attempts: v.number(),
    /** Sanitized last error (HTTP status or error class), never a URL/secret. */
    lastError: v.optional(v.string()),
    /** Last attempt time, epoch ms. */
    lastAttemptAt: v.optional(v.number()),
    /** Successful delivery time, epoch ms. */
    deliveredAt: v.optional(v.number()),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
  })
    .index("by_event_id", ["eventId"])
    .index("by_request", ["requestId"])
    .index("by_status", ["status"])
    .index("by_event_type", ["eventType"]),

  /**
   * Inbound overdue-reminder write-backs (n8n -> Convex).
   *
   * One row per loan per calendar day (UTC) acts as the idempotency record:
   * a retried workflow batch or duplicate POST cannot create a second
   * reminder log for the same loan on the same day.
   */
  reminderLogs: defineTable({
    /** Overdue loan that was reminded. */
    loanId: v.id("loans"),
    /** UTC calendar day the reminder was recorded for, `YYYY-MM-DD`. */
    remindedOn: dayStringValidator,
    /** Outcome reported by the automation runner. */
    status: v.union(v.literal("sent"), v.literal("failed")),
    /** Delivery channel; "mock" in development. */
    channel: v.string(),
    /** Optional provider message id for future real channels. */
    messageId: v.optional(v.string()),
    /** Creation time, epoch ms. */
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_loan_and_day", ["loanId", "remindedOn"])
    .index("by_day", ["remindedOn"]),
});
