import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import {
  requireAuth,
  getOrCreateUser,
  findUserBySubject,
  assertAdmin,
  cleanText,
} from "./lib/access";

/**
 * User synchronization and admin bootstrapping.
 *
 * Identity is always sourced from the verified Clerk JWT via
 * `ctx.auth.getUserIdentity()`. The `users` table is the authoritative
 * source for roles and trusted-lender status; nothing from the browser
 * can set these fields.
 */

/** Safe projection for the current user's own profile. */
function toOwnProfile(user: {
  _id: string;
  _creationTime: number;
  clerkSubject: string;
  name: string;
  email?: string;
  role: "user" | "admin";
  trustedLender: boolean;
  createdAt: number;
  updatedAt: number;
}) {
  return {
    _id: user._id,
    clerkSubject: user.clerkSubject,
    name: user.name,
    email: user.email,
    role: user.role,
    trustedLender: user.trustedLender,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Safe projection for public display (no email, no role internals). */
function toPublicProfile(user: {
  _id: string;
  _creationTime: number;
  name: string;
  role: "user" | "admin";
  trustedLender: boolean;
  createdAt: number;
}) {
  return {
    _id: user._id,
    name: user.name,
    role: user.role,
    trustedLender: user.trustedLender,
    createdAt: user.createdAt,
  };
}

/**
 * Ensure the authenticated caller has a `users` row, creating one lazily from
 * the verified Clerk identity. Safe to call on every dashboard load.
 *
 * New rows always start as role `user` and `trustedLender: false`; privileges
 * can only be granted by an admin mutation.
 */
export const syncMe = mutation({
  args: {},
  handler: async (ctx: MutationCtx) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);
    return toOwnProfile(user);
  },
});

/**
 * Get the current authenticated user's profile.
 *
 * Returns `null` when the caller has not been synced yet (their first write
 * has not happened). Queries cannot create rows, so callers should invoke
 * `users.syncMe` once on load and then read this.
 */
export const getMe = query({
  args: {},
  handler: async (ctx: QueryCtx) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null) return null;
    return toOwnProfile(user);
  },
});

/**
 * Get the current authenticated user's profile, but return `null` silently if
 * the request is unauthenticated. This variant is safe for UI components that
 * may render briefly during sign‑out before Clerk redirects.
 */
export const getMeOrNull = query({
  args: {},
  handler: async (ctx: QueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null) return null;
    return toOwnProfile(user);
  },
});

/**
 * Update the current user's display name. Requires authentication.
 */
export const updateMe = mutation({
  args: { name: v.string() },
  handler: async (ctx: MutationCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    const name = cleanText(args.name, 60, "Name");
    await ctx.db.patch(user._id, { name, updatedAt: Date.now() });
    return { success: true };
  },
});

/**
 * Get any user's public profile by Clerk subject. No authentication required.
 * Used for displaying owner names on tool cards.
 */
export const getBySubject = query({
  args: { clerkSubject: v.string() },
  handler: async (ctx: QueryCtx, args) => {
    const user = await findUserBySubject(ctx, args.clerkSubject);
    if (user === null) return null;
    return toPublicProfile(user);
  },
});

/**
 * Admin: list all users in the system. Requires admin role.
 */
export const adminListAll = query({
  args: { limit: v.optional(v.number()), offset: v.optional(v.number()) },
  handler: async (ctx: QueryCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found." });
    }
    assertAdmin(user);

    const limit = Math.min(args.limit ?? 50, 200);
    const offset = args.offset ?? 0;
    const users = await ctx.db.query("users").order("desc").take(limit + offset);
    return users.slice(offset).map(toOwnProfile);
  },
});

/**
 * Admin: set a user's role. Requires admin role.
 *
 * The target user is identified by their Clerk subject. The admin cannot
 * demote themselves — that would leave the system without an admin.
 */
export const adminSetRole = mutation({
  args: {
    clerkSubject: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
  },
  handler: async (ctx: MutationCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const admin = await getOrCreateUser(ctx, identity);
    assertAdmin(admin);

    // Prevent self-demotion
    if (admin.clerkSubject === args.clerkSubject && args.role !== "admin") {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You cannot remove your own admin privileges.",
      });
    }

    const target = await findUserBySubject(ctx, args.clerkSubject);
    if (target === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found." });
    }

    await ctx.db.patch(target._id, { role: args.role, updatedAt: Date.now() });
    return { success: true };
  },
});

/**
 * Admin: toggle a user's "Trusted Lender" status. Requires admin role.
 */
export const adminSetTrustedLender = mutation({
  args: {
    clerkSubject: v.string(),
    trustedLender: v.boolean(),
  },
  handler: async (ctx: MutationCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const admin = await getOrCreateUser(ctx, identity);
    assertAdmin(admin);

    const target = await findUserBySubject(ctx, args.clerkSubject);
    if (target === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found." });
    }

    await ctx.db.patch(target._id, {
      trustedLender: args.trustedLender,
      updatedAt: Date.now(),
    });
    return { success: true };
  },
});

/**
 * Bootstrap the first admin account.
 *
 * This is an INTERNAL mutation: it cannot be called from the browser at all.
 * Run it once from a trusted machine, passing the identity of the account
 * that should become the first admin:
 *
 *   npx convex run users:bootstrapAdmin --identity '{"subject":"user_...","email":"you@example.com"}'
 *
 * It succeeds only while no admin exists yet; afterwards use `adminSetRole`
 * from the admin panel.
 */
export const bootstrapAdmin = internalMutation({
  args: {},
  handler: async (ctx: MutationCtx) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    // Check if any admin already exists
    const existingAdmin = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .first();

    if (existingAdmin !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "An admin already exists. Use adminSetRole instead.",
      });
    }

    // Create or update the caller as admin
    const user = await getOrCreateUser(ctx, identity);
    if (user.role === "admin") {
      throw new ConvexError({
        code: "CONFLICT",
        message: "You are already an admin.",
      });
    }

    await ctx.db.patch(user._id, { role: "admin", updatedAt: Date.now() });
    return { success: true, message: "You are now an administrator." };
  },
});