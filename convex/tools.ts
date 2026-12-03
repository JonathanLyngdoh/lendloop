import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import {
  LIMITS,
  requireAuth,
  getOrCreateUser,
  findUserBySubject,
  assertOwnerOrAdmin,
  cleanText,
  validateCents,
  validatePhotoCount,
} from "./lib/access";

/**
 * Tool (listing) backend functions.
 *
 * Authorization is always enforced server-side using `ctx.auth.getUserIdentity()`.
 * Client-supplied user IDs are never trusted.
 */

/**
 * Resolve Convex storage ids into bearer URLs.
 *
 * Convex does not accept `${deploymentUrl}/api/storage/${storageId}` directly:
 * URLs must be generated with `storage.getUrl`, which returns an opaque,
 * revocable URL. The result is index-aligned with the input so callers can
 * pair each URL with its storage id.
 */
async function resolvePhotoUrls(
  ctx: QueryCtx,
  storageIds: string[],
): Promise<(string | null)[]> {
  return Promise.all(storageIds.map((id) => ctx.storage.getUrl(id)));
}

/** Safe projection for public tool listings. */
async function toPublicTool(
  ctx: QueryCtx,
  tool: {
    _id: string;
    _creationTime: number;
    name: string;
    description: string;
    category: string;
    condition: string;
    photoStorageIds: string[];
    ownerName?: string;
    locationLabel?: string;
    dailyRateCents?: number;
    available: boolean;
    visibility: "public" | "private";
  },
) {
  return {
    _id: tool._id,
    _creationTime: tool._creationTime,
    name: tool.name,
    description: tool.description,
    category: tool.category,
    condition: tool.condition,
    photoStorageIds: tool.photoStorageIds,
    photoUrls: await resolvePhotoUrls(ctx, tool.photoStorageIds),
    ownerName: tool.ownerName,
    locationLabel: tool.locationLabel,
    dailyRateCents: tool.dailyRateCents,
    available: tool.available,
    visibility: tool.visibility,
  };
}

/** Safe projection for owner's own tools (includes all fields). */
async function toOwnerTool(
  ctx: QueryCtx,
  tool: {
    _id: string;
    _creationTime: number;
    name: string;
    description: string;
    category: string;
    condition: string;
    photoStorageIds: string[];
    ownerId: string;
    ownerName?: string;
    locationLabel?: string;
    dailyRateCents?: number;
    available: boolean;
    visibility: "public" | "private";
    createdAt: number;
    updatedAt: number;
  },
) {
  return {
    ...(await toPublicTool(ctx, tool)),
    ownerId: tool.ownerId,
    createdAt: tool.createdAt,
    updatedAt: tool.updatedAt,
  };
}

/**
 * List all public, available tools. Optionally filter by category.
 *
 * No authentication required. Safe for public landing pages.
 */
export const listPublic = query({
  args: {
    category: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(args.limit ?? 50, 100);
    let query = ctx.db
      .query("tools")
      .withIndex("by_visibility_and_category", (q) =>
        q.eq("visibility", "public").eq("category", args.category ?? ""),
      )
      .filter((q) => q.eq(q.field("available"), true));

    // If no category filter, query the simpler index
    if (args.category === undefined) {
      query = ctx.db
        .query("tools")
        .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
        .filter((q) => q.eq(q.field("available"), true));
    }

    const tools = await query.take(limit);
    return await Promise.all(tools.map((tool) => toPublicTool(ctx, tool)));
  },
});

/**
 * Get a single public tool by id. Returns null if not public or not found.
 */
export const getPublic = query({
  args: { id: v.id("tools") },
  handler: async (ctx, args) => {
    const tool = await ctx.db.get(args.id);
    if (tool === null || tool.visibility !== "public") return null;
    return await toPublicTool(ctx, tool);
  },
});

/**
 * List all tools owned by the authenticated user (public or private).
 * Requires authentication.
 */
export const listMine = query({
  args: {},
  handler: async (ctx: QueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) {
      throw new ConvexError({
        code: "NOT_AUTHENTICATED",
        message: "listMine requires a signed-in user",
      });
    }
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
      .collect();
    return await Promise.all(tools.map((tool) => toOwnerTool(ctx, tool)));
  },
});

/**
 * Get a single tool owned by the authenticated user.
 * Requires authentication and ownership (or admin).
 */
export const getMine = query({
  args: { id: v.id("tools") },
  handler: async (ctx: QueryCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const tool = await ctx.db.get(args.id);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "User not found." });
    }
    assertOwnerOrAdmin(user, tool.ownerId);
    return await toOwnerTool(ctx, tool);
  },
});

/**
 * Create a new tool listing for the authenticated user.
 * Requires authentication.
 */
export const create = mutation({
  args: {
    name: v.string(),
    description: v.string(),
    category: v.string(),
    condition: v.union(
      v.literal("new"),
      v.literal("like_new"),
      v.literal("good"),
      v.literal("fair"),
      v.literal("worn"),
    ),
    photoStorageIds: v.array(v.string()),
    locationLabel: v.optional(v.string()),
    dailyRateCents: v.optional(v.number()),
    visibility: v.union(v.literal("public"), v.literal("private")),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    // Validate all inputs
    const name = cleanText(args.name, LIMITS.toolName, "Name");
    const description = cleanText(args.description, LIMITS.toolDescription, "Description");
    const category = cleanText(args.category, LIMITS.toolCategory, "Category");
    const locationLabel = args.locationLabel
      ? cleanText(args.locationLabel, LIMITS.locationLabel, "Location", { required: false })
      : undefined;
    const dailyRateCents = validateCents(args.dailyRateCents);
    const photoStorageIds = validatePhotoCount(args.photoStorageIds);

    // Build the tool document - name, description, category are guaranteed non-undefined by cleanText with required=true
    const now = Date.now();
    const toolData = {
      name: name!,
      description: description!,
      category: category!,
      condition: args.condition as "new" | "like_new" | "good" | "fair" | "worn",
      photoStorageIds,
      ownerId: identity.subject,
      ownerName: user.name,
      locationLabel,
      dailyRateCents,
      available: true,
      visibility: args.visibility,
      createdAt: now,
      updatedAt: now,
    };

    const toolId = await ctx.db.insert("tools", toolData);

    return toolId;
  },
});

/**
 * Update an existing tool listing owned by the authenticated user.
 * Requires authentication and ownership (or admin).
 */
export const update = mutation({
  args: {
    id: v.id("tools"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    condition: v.optional(
      v.union(
        v.literal("new"),
        v.literal("like_new"),
        v.literal("good"),
        v.literal("fair"),
        v.literal("worn"),
      ),
    ),
    photoStorageIds: v.optional(v.array(v.string())),
    locationLabel: v.optional(v.union(v.string(), v.null())),
    dailyRateCents: v.optional(v.union(v.number(), v.null())),
    available: v.optional(v.boolean()),
    visibility: v.optional(v.union(v.literal("public"), v.literal("private"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    const tool = await ctx.db.get(args.id);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    assertOwnerOrAdmin(user, tool.ownerId);

    // Validate and prepare updates
    const updates: Partial<import("./_generated/dataModel").Doc<"tools">> = {
      updatedAt: Date.now(),
    };

    if (args.name !== undefined) updates.name = cleanText(args.name, LIMITS.toolName, "Name");
    if (args.description !== undefined)
      updates.description = cleanText(args.description, LIMITS.toolDescription, "Description");
    if (args.category !== undefined)
      updates.category = cleanText(args.category, LIMITS.toolCategory, "Category");
    if (args.condition !== undefined) updates.condition = args.condition;
    if (args.photoStorageIds !== undefined)
      updates.photoStorageIds = validatePhotoCount(args.photoStorageIds);
    if (args.locationLabel !== undefined) {
      updates.locationLabel =
        args.locationLabel === null
          ? undefined
          : cleanText(args.locationLabel, LIMITS.locationLabel, "Location", {
              required: false,
            });
    }
    if (args.dailyRateCents !== undefined) {
      updates.dailyRateCents =
        args.dailyRateCents === null ? undefined : validateCents(args.dailyRateCents);
    }
    if (args.available !== undefined) updates.available = args.available;
    if (args.visibility !== undefined) updates.visibility = args.visibility;

    await ctx.db.patch(args.id, updates);
    return { success: true };
  },
});

/**
 * Delete a tool listing owned by the authenticated user (or admin).
 * Requires authentication and ownership (or admin).
 *
 * Listings with loan history are protected: mark them unavailable instead so
 * historical loans keep a valid reference. Pending requests and uploaded
 * photos are cleaned up with the listing.
 */
export const remove = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    const tool = await ctx.db.get(args.id);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    assertOwnerOrAdmin(user, tool.ownerId);

    // Preserve loan history: listings with any loan record can be hidden by
    // marking them unavailable, but not hard-deleted.
    const anyLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.id))
      .first();
    if (anyLoan !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This listing has loan history and cannot be deleted. Mark it unavailable instead.",
      });
    }

    // Delete pending borrow requests for this tool
    const pendingRequests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool_and_status", (q) => q.eq("toolId", args.id).eq("status", "pending"))
      .collect();
    for (const req of pendingRequests) {
      await ctx.db.delete(req._id);
    }

    // Delete the listing's uploaded photos from storage
    for (const storageId of tool.photoStorageIds) {
      await ctx.storage.delete(storageId);
    }

    // Delete the tool
    await ctx.db.delete(args.id);
    return { success: true };
  },
});

/**
 * Get an upload URL for a tool photo. The client uploads directly to Convex storage.
 * Requires authentication.
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuth(await ctx.auth.getUserIdentity());
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Delete one of the owner's photos.
 *
 * Requires authentication, ownership of the listing (or admin), and that the
 * storage id actually belongs to that listing, so a signed-in user cannot
 * delete another lender's file by guessing/knowing its id.
 */
export const deletePhoto = mutation({
  args: { toolId: v.id("tools"), storageId: v.string() },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    const tool = await ctx.db.get(args.toolId);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    assertOwnerOrAdmin(user, tool.ownerId);

    if (!tool.photoStorageIds.includes(args.storageId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "That photo does not belong to this listing.",
      });
    }

    await ctx.db.patch(tool._id, {
      photoStorageIds: tool.photoStorageIds.filter((id) => id !== args.storageId),
      updatedAt: Date.now(),
    });
    await ctx.storage.delete(args.storageId);
    return { success: true };
  },
});

/**
 * Admin: list all tools in the system (for moderation).
 * Requires admin role.
 */
export const adminListAll = query({
  args: {
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx: QueryCtx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null || user.role !== "admin") {
      throw new ConvexError({ code: "FORBIDDEN", message: "Admin only." });
    }

    const limit = Math.min(args.limit ?? 50, 200);
    const offset = args.offset ?? 0;
    const tools = await ctx.db.query("tools").order("desc").take(limit + offset);
    return await Promise.all(
      tools.slice(offset).map((tool) => toOwnerTool(ctx, tool)),
    );
  },
});

/**
 * Admin: remove any tool.
 * Requires admin role.
 */
export const adminRemove = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null || user.role !== "admin") {
      throw new ConvexError({ code: "FORBIDDEN", message: "Admin only." });
    }

    const tool = await ctx.db.get(args.id);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }

    // Preserve loan history: listings with any loan record can be hidden by
    // marking them unavailable, but not hard-deleted.
    const anyLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.id))
      .first();
    if (anyLoan !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This listing has loan history and cannot be deleted. Mark it unavailable instead.",
      });
    }

    // Delete pending borrow requests for this tool
    const pendingRequests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool_and_status", (q) => q.eq("toolId", args.id).eq("status", "pending"))
      .collect();
    for (const req of pendingRequests) {
      await ctx.db.delete(req._id);
    }

    // Delete the listing's uploaded photos from storage
    for (const storageId of tool.photoStorageIds) {
      await ctx.storage.delete(storageId);
    }

    await ctx.db.delete(args.id);
    return { success: true };
  },
});
