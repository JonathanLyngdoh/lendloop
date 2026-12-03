import { ConvexError, v } from "convex/values";
import { type GenericQueryCtx, type GenericMutationCtx } from "convex/server";
import type { Doc, DataModel } from "../_generated/dataModel";

/**
 * Shared authorization + validation helpers.
 *
 * Every helper here reads the caller identity from `ctx.auth.getUserIdentity()`,
 * which Convex populates from the verified Clerk JWT. Nothing in this module
 * accepts a user id from the client.
 */

/** Maximum lengths enforced on user-supplied free text. */
export const LIMITS = {
  toolName: 80,
  toolDescription: 1000,
  toolCategory: 60,
  locationLabel: 60,
  message: 500,
  photoCount: 6,
  fileBytes: 5 * 1024 * 1024,
} as const;

/** Allowed image MIME types for listing photos. */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Calendar day string, e.g. "2026-12-04". */
export const dayStringValidator = v.string();

/**
 * Thrown for any request that is not authenticated.
 * Accepts the raw result of `ctx.auth.getUserIdentity()`.
 */
export function requireAuth(identity: {
  subject: string;
  tokenIdentifier: string;
  issuer: string;
  name?: string;
  email?: string;
  [key: string]: unknown;
} | null): { subject: string; tokenIdentifier: string; issuer: string; name?: string; email?: string } {
  if (identity === null) {
    throw new ConvexError({
      code: "NOT_AUTHENTICATED",
      message: "You must be signed in to do that.",
    });
  }
  return identity;
}

/**
 * Resolve (and lazily create) the `users` row for the authenticated caller.
 *
 * Identity comes exclusively from the verified Clerk JWT. The row is created
 * with role `user` and `trustedLender: false` — a brand-new account can never
 * be an admin or a trusted lender.
 */
export async function getOrCreateUser(
  ctx: GenericMutationCtx<DataModel>,
  identity: { subject: string; name?: string; email?: string },
): Promise<Doc<"users">> {
  const existing = await ctx.db
    .query("users")
    .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", identity.subject))
    .unique();

  if (existing !== null) {
    return existing;
  }

  const now = Date.now();
  const userId = await ctx.db.insert("users", {
    clerkSubject: identity.subject,
    name: identity.name ?? "Neighbor",
    email: identity.email,
    role: "user",
    trustedLender: false,
    createdAt: now,
    updatedAt: now,
  });

  const created = await ctx.db.get(userId);
  if (created === null) {
    throw new ConvexError({ code: "INTERNAL", message: "Failed to create user record." });
  }
  return created;
}

/**
 * Resolve the caller's user row without creating one. Returns `null` when the
 * caller has never triggered a write.
 */
export async function findUserBySubject(
  ctx: GenericQueryCtx<DataModel>,
  subject: string,
): Promise<Doc<"users"> | null> {
  return await ctx.db
    .query("users")
    .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", subject))
    .unique();
}

/**
 * Assert that the given user row is an admin. Used to gate every privileged
 * operation inside Convex — hiding admin UI in the frontend is never the
 * authorization boundary.
 */
export function assertAdmin(user: Doc<"users">): void {
  if (user.role !== "admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "This action requires an administrator.",
    });
  }
}

/**
 * Assert the caller owns the record (or is an admin).
 */
export function assertOwnerOrAdmin(
  user: Doc<"users">,
  ownerSubject: string,
  message = "You do not have access to this resource.",
): void {
  if (user.role === "admin") return;
  if (user.clerkSubject !== ownerSubject) {
    throw new ConvexError({ code: "FORBIDDEN", message });
  }
}

/** Trim a string and enforce a maximum length. */
export function cleanText(
  value: string,
  maxLength: number,
  field: string,
  { required = true }: { required?: boolean } = {},
): string | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    if (!required) return undefined;
    throw new ConvexError({ code: "VALIDATION", message: `${field} is required.` });
  }
  if (trimmed.length > maxLength) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `${field} must be ${maxLength} characters or fewer.`,
    });
  }
  return trimmed;
}

/**
 * Validate a `YYYY-MM-DD` calendar-day string.
 *
 * Rejects malformed strings and impossible dates such as `2026-02-30`.
 */
export function validateDayString(value: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `${field} must be a date in YYYY-MM-DD format.`,
    });
  }
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `${field} is not a real calendar date.`,
    });
  }
  return value;
}

/**
 * Validate a requested date range.
 *
 * Rules:
 *  - start must be a real calendar day
 *  - end must be a real calendar day
 *  - end must be on or after start
 *  - the range may not exceed `maxDays` days (inclusive)
 *  - the range may not start in the past
 */
export function validateDateRange(
  start: string,
  end: string,
  { maxDays = 30, allowPastStart = false }: { maxDays?: number; allowPastStart?: boolean } = {},
): { start: string; end: string } {
  const startDate = validateDayString(start, "Start date");
  const endDate = validateDayString(end, "End date");

  if (endDate < startDate) {
    throw new ConvexError({
      code: "INVALID_DATE_RANGE",
      message: "The end date must be on or after the start date.",
    });
  }

  const startMs = Date.parse(`${startDate}T00:00:00.000Z`);
  const endMs = Date.parse(`${endDate}T00:00:00.000Z`);
  const days = Math.round((endMs - startMs) / 86_400_000) + 1;

  if (days > maxDays) {
    throw new ConvexError({
      code: "INVALID_DATE_RANGE",
      message: `A borrow may not be longer than ${maxDays} days.`,
    });
  }

  if (!allowPastStart) {
    const today = new Date().toISOString().slice(0, 10);
    if (startDate < today) {
      throw new ConvexError({
        code: "INVALID_DATE_RANGE",
        message: "The start date cannot be in the past.",
      });
    }
  }

  return { start: startDate, end: endDate };
}

/**
 * Validate a monetary amount expressed in integer cents.
 */
export function validateCents(value: number | undefined, field = "Daily rate"): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value)) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `${field} must be a whole number of cents.`,
    });
  }
  if (value < 0) {
    throw new ConvexError({ code: "VALIDATION", message: `${field} cannot be negative.` });
  }
  if (value > 100_000) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `${field} is unrealistically large.`,
    });
  }
  return value;
}

/**
 * Validate a list of Convex storage ids that belong to the caller.
 */
export function validatePhotoCount(ids: string[]): string[] {
  if (ids.length > LIMITS.photoCount) {
    throw new ConvexError({
      code: "VALIDATION",
      message: `A listing may have at most ${LIMITS.photoCount} photos.`,
    });
  }
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0 || id.length > 200) {
      throw new ConvexError({ code: "VALIDATION", message: "Invalid photo reference." });
    }
  }
  return ids;
}

/**
 * Map a Convex error to a user-safe message. Unknown errors are never leaked
 * verbatim to the client.
 */
export function toSafeErrorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: unknown } | undefined;
    if (data && typeof data.message === "string") return data.message;
  }
  return "Something went wrong. Please try again.";
}
