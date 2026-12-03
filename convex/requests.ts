import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  requireAuth,
  getOrCreateUser,
  findUserBySubject,
  cleanText,
  validateDateRange,
} from "./lib/access";
import { enqueueBorrowRequestEvent } from "./lib/automation";

/**
 * Borrow request + loan backend functions.
 *
 * Lifecycle:
 *  1. User creates a borrow request (pending).
 *  2. Tool owner (lender) approves or declines the request.
 *  3. Approval creates a LOAN in the SAME mutation (transactional).
 *  4. Loan is active until marked returned or cancelled.
 *
 * All authorization is server-side via ctx.auth.getUserIdentity().
 * No user IDs are accepted from the client.
 */

/** Safe projection for borrow requests. */
function toBorrowRequest(req: {
  _id: string;
  _creationTime: number;
  toolId: string;
  borrowerId: string;
  borrowerName?: string;
  requestedStartDate: string;
  requestedEndDate: string;
  message?: string;
  status: "pending" | "approved" | "declined" | "cancelled";
  respondedAt?: number;
  createdAt: number;
  updatedAt: number;
}) {
  return {
    _id: req._id,
    _creationTime: req._creationTime,
    toolId: req.toolId,
    borrowerId: req.borrowerId,
    borrowerName: req.borrowerName,
    requestedStartDate: req.requestedStartDate,
    requestedEndDate: req.requestedEndDate,
    message: req.message,
    status: req.status,
    respondedAt: req.respondedAt,
    createdAt: req.createdAt,
    updatedAt: req.updatedAt,
  };
}

/** Safe projection for loans. */
function toLoan(loan: {
  _id: string;
  _creationTime: number;
  toolId: string;
  requestId: string;
  borrowerId: string;
  borrowerName?: string;
  lenderId: string;
  lenderName?: string;
  startDate: string;
  dueDate: string;
  status: "active" | "returned" | "cancelled";
  returnedAt?: number;
  createdAt: number;
  updatedAt: number;
}) {
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    toolId: loan.toolId,
    requestId: loan.requestId,
    borrowerId: loan.borrowerId,
    borrowerName: loan.borrowerName,
    lenderId: loan.lenderId,
    lenderName: loan.lenderName,
    startDate: loan.startDate,
    dueDate: loan.dueDate,
    status: loan.status,
    returnedAt: loan.returnedAt,
    createdAt: loan.createdAt,
    updatedAt: loan.updatedAt,
  };
}

/**
 * Check if a tool has any overlapping ACTIVE loan for the given date range.
 * Returns the conflicting loan if found, null otherwise.
 */
async function findOverlappingActiveLoan(
  ctx: QueryCtx | MutationCtx,
  toolId: Id<"tools">,
  startDate: string,
  endDate: string,
) {
  // Query active loans for this tool
  const activeLoans = await ctx.db
    .query("loans")
    .withIndex("by_tool_and_status", (q) => q.eq("toolId", toolId).eq("status", "active"))
    .collect();

  for (const loan of activeLoans) {
    // Check date overlap: [startDate, endDate] overlaps [loan.startDate, loan.dueDate]
    if (endDate >= loan.startDate && startDate <= loan.dueDate) {
      return loan;
    }
  }
  return null;
}

/**
 * Check if a tool has any overlapping PENDING request from OTHER borrowers for the given date range.
 * Returns the conflicting request if found, null otherwise.
 * Excludes requests from the specified borrower (to avoid self-conflict with existing duplicate check).
 */
async function findOverlappingPendingRequest(
  ctx: QueryCtx | MutationCtx,
  toolId: Id<"tools">,
  startDate: string,
  endDate: string,
  excludeBorrowerId: string,
) {
  // Query pending requests for this tool
  const pendingRequests = await ctx.db
    .query("borrowRequests")
    .withIndex("by_tool_and_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .collect();

  for (const req of pendingRequests) {
    // Skip requests from the same borrower (handled by existing duplicate check)
    if (req.borrowerId === excludeBorrowerId) {
      continue;
    }
    // Check date overlap: [startDate, endDate] overlaps [req.requestedStartDate, req.requestedEndDate]
    // Inclusive overlap: newStart <= existingEnd && newEnd >= existingStart
    if (startDate <= req.requestedEndDate && endDate >= req.requestedStartDate) {
      return req;
    }
  }
  return null;
}

/**
 * Create a borrow request. The borrower is the authenticated user.
 * Requires authentication.
 */
export const createBorrowRequest = mutation({
  args: {
    toolId: v.id("tools"),
    requestedStartDate: v.string(),
    requestedEndDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await getOrCreateUser(ctx, identity);

    // Validate date range
    const { start, end } = validateDateRange(args.requestedStartDate, args.requestedEndDate, {
      maxDays: 30,
      allowPastStart: false,
    });

    // Load the tool
    const tool = await ctx.db.get(args.toolId);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    if (tool.visibility !== "public" || !tool.available) {
      throw new ConvexError({
        code: "NOT_AVAILABLE",
        message: "Tool is not available for borrowing.",
      });
    }
    if (tool.ownerId === identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "You cannot borrow your own tool." });
    }

    // Check for duplicate pending/active request by same borrower for same tool
    const existing = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool_and_borrower", (q) =>
        q.eq("toolId", args.toolId).eq("borrowerId", identity.subject),
      )
      .filter((q) =>
        q.or(
          q.eq(q.field("status"), "pending"),
          q.eq(q.field("status"), "approved"),
        ),
      )
      .first();

    if (existing !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "You already have a pending or approved request for this tool.",
      });
    }

    // Check for overlapping active loans (prevent creating requests that could never be approved)
    const overlappingLoan = await findOverlappingActiveLoan(ctx, args.toolId, start, end);
    if (overlappingLoan !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This tool is already booked for the requested dates.",
      });
    }

    // Check for overlapping pending requests from OTHER borrowers
    const overlappingPendingRequest = await findOverlappingPendingRequest(
      ctx,
      args.toolId,
      start,
      end,
      identity.subject,
    );
    if (overlappingPendingRequest !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "These dates have already been requested by another neighbor. Please choose different dates.",
      });
    }

    // Create the request
    const now = Date.now();
    const requestId = await ctx.db.insert("borrowRequests", {
      toolId: args.toolId,
      borrowerId: identity.subject,
      borrowerName: user.name,
      requestedStartDate: start,
      requestedEndDate: end,
      message: args.message ? cleanText(args.message, 500, "Message") : undefined,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });

    // Queue the notification only after the request row committed.
    await enqueueBorrowRequestEvent(ctx, {
      eventType: "borrow_request.created",
      requestId,
      toolId: tool._id,
      toolName: tool.name,
      borrowerName: user.name,
      lenderName: tool.ownerName,
      requestedStartDate: start,
      requestedEndDate: end,
      status: "pending",
      actor: "borrower",
      now,
    });

    return requestId;
  },
});

/**
 * List incoming borrow requests for tools owned by the authenticated user.
 * Requires authentication.
 */
export const listIncoming = query({
  args: {
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const myTools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
      .collect();
    const myToolIds = new Set(myTools.map((tool) => tool._id));

    const requests: Doc<"borrowRequests">[] = [];
    for (const toolId of myToolIds) {
      let query = ctx.db.query("borrowRequests").withIndex("by_tool", (q) => q.eq("toolId", toolId));
      if (args.status !== undefined) {
        query = query.filter((q) => q.eq(q.field("status"), args.status));
      }
      requests.push(...(await query.collect()));
    }

    // Sort by creation time, newest first
    requests.sort((a, b) => b.createdAt - a.createdAt);
    return requests.map(toBorrowRequest);
  },
});

/**
 * List incoming borrow requests with tool details for tools owned by the authenticated user.
 * Requires authentication.
 */
export const listIncomingWithTools = query({
  args: {
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const myTools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
      .collect();
    const myToolIds = new Set(myTools.map((tool) => tool._id));

    const requests: Doc<"borrowRequests">[] = [];
    for (const toolId of myToolIds) {
      let query = ctx.db.query("borrowRequests").withIndex("by_tool", (q) => q.eq("toolId", toolId));
      if (args.status !== undefined) {
        query = query.filter((q) => q.eq(q.field("status"), args.status));
      }
      requests.push(...(await query.collect()));
    }

    // Sort by creation time, newest first
    requests.sort((a, b) => b.createdAt - a.createdAt);

    // Fetch tool details for each request
    return await Promise.all(requests.map(async (request) => {
      const tool = (await ctx.db.get(request.toolId)) as Doc<"tools"> | null;
      const toolPhotoStorageId = tool?.photoStorageIds?.[0];
      const toolPhotoUrl = toolPhotoStorageId
        ? await ctx.storage.getUrl(toolPhotoStorageId)
        : null;
      return {
        ...toBorrowRequest(request),
        toolName: tool?.name || "Unknown Tool",
        toolPhotoStorageId,
        toolPhotoUrl,
      };
    }));
  },
});

/**
 * List borrow requests made by the authenticated user with tool details.
 * Requires authentication.
 */
export const listMineWithTools = query({
  args: {
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const requests = await query.collect();
    requests.sort((a, b) => b.createdAt - a.createdAt);

    // Fetch tool details for each request
    return await Promise.all(requests.map(async (request) => {
      const tool = (await ctx.db.get(request.toolId)) as Doc<"tools"> | null;
      const toolPhotoStorageId = tool?.photoStorageIds?.[0];
      const toolPhotoUrl = toolPhotoStorageId
        ? await ctx.storage.getUrl(toolPhotoStorageId)
        : null;
      return {
        ...toBorrowRequest(request),
        toolName: tool?.name || "Unknown Tool",
        toolPhotoStorageId,
        toolPhotoUrl,
      };
    }));
  },
});

/**
 * List borrow requests made by the authenticated user.
 * Requires authentication.
 */
export const listMine = query({
  args: {
    status: v.optional(v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const requests = await query.collect();
    requests.sort((a, b) => b.createdAt - a.createdAt);
    return requests.map(toBorrowRequest);
  },
});

/**
 * Get a single borrow request (if the caller is the borrower or the tool owner).
 * Requires authentication and ownership.
 */
export const getRequest = query({
  args: { id: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const request = await ctx.db.get(args.id);
    if (request === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }

    const tool = await ctx.db.get(request.toolId);
    const isBorrower = request.borrowerId === identity.subject;
    const isOwner = tool?.ownerId === identity.subject;
    if (!isBorrower && !isOwner) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Not your request." });
    }

    return toBorrowRequest(request);
  },
});

/**
 * Approve a borrow request. Creates a LOAN in the same transaction.
 * Only the tool owner (lender) can approve.
 * Requires authentication and ownership.
 */
export const approveRequest = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    await getOrCreateUser(ctx, identity);

    const request = await ctx.db.get(args.requestId);
    if (request === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (request.status !== "pending") {
      throw new ConvexError({ code: "CONFLICT", message: "Request is no longer pending." });
    }

    const tool = await ctx.db.get(request.toolId);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    if (tool.ownerId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the owner can approve this request." });
    }

    // Check for overlapping active loans (concurrency-safe within the mutation)
    const overlappingLoan = await findOverlappingActiveLoan(
      ctx,
      tool._id,
      request.requestedStartDate,
      request.requestedEndDate,
    );
    if (overlappingLoan !== null) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Tool is already booked for the requested dates.",
      });
    }

    // Mark the tool as unavailable for the loan duration
    await ctx.db.patch(tool._id, { available: false, updatedAt: Date.now() });

    // Create the loan
    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      requestId: request._id,
      borrowerId: request.borrowerId,
      borrowerName: request.borrowerName,
      lenderId: tool.ownerId,
      lenderName: tool.ownerName,
      startDate: request.requestedStartDate,
      dueDate: request.requestedEndDate,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    // Mark the request as approved
    await ctx.db.patch(request._id, {
      status: "approved",
      respondedAt: now,
      updatedAt: now,
    });

    await enqueueBorrowRequestEvent(ctx, {
      eventType: "borrow_request.approved",
      requestId: request._id,
      toolId: tool._id,
      toolName: tool.name,
      borrowerName: request.borrowerName,
      lenderName: tool.ownerName,
      requestedStartDate: request.requestedStartDate,
      requestedEndDate: request.requestedEndDate,
      status: "approved",
      actor: "lender",
      loanId,
      now,
    });

    return loanId;
  },
});

/**
 * Decline a borrow request. Only the tool owner can decline.
 * Requires authentication and ownership.
 */
export const declineRequest = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const request = await ctx.db.get(args.requestId);
    if (request === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (request.status !== "pending") {
      throw new ConvexError({ code: "CONFLICT", message: "Request is no longer pending." });
    }

    const tool = await ctx.db.get(request.toolId);
    if (tool === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Tool not found." });
    }
    if (tool.ownerId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the owner can decline this request." });
    }

    const now = Date.now();
    await ctx.db.patch(request._id, {
      status: "declined",
      respondedAt: now,
      updatedAt: now,
    });

    await enqueueBorrowRequestEvent(ctx, {
      eventType: "borrow_request.declined",
      requestId: request._id,
      toolId: tool._id,
      toolName: tool.name,
      borrowerName: request.borrowerName,
      lenderName: tool.ownerName,
      requestedStartDate: request.requestedStartDate,
      requestedEndDate: request.requestedEndDate,
      status: "declined",
      actor: "lender",
      now,
    });

    return { success: true };
  },
});

/**
 * Cancel a borrow request. Only the borrower can cancel their own request.
 * Requires authentication and ownership.
 */
export const cancelRequest = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const request = await ctx.db.get(args.requestId);
    if (request === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (request.status !== "pending") {
      throw new ConvexError({ code: "CONFLICT", message: "Only pending requests can be cancelled." });
    }
    if (request.borrowerId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the borrower can cancel this request." });
    }

    const tool = await ctx.db.get(request.toolId);

    const now = Date.now();
    await ctx.db.patch(request._id, {
      status: "cancelled",
      respondedAt: now,
      updatedAt: now,
    });

    if (tool !== null) {
      await enqueueBorrowRequestEvent(ctx, {
        eventType: "borrow_request.cancelled",
        requestId: request._id,
        toolId: tool._id,
        toolName: tool.name,
        borrowerName: request.borrowerName,
        lenderName: tool.ownerName,
        requestedStartDate: request.requestedStartDate,
        requestedEndDate: request.requestedEndDate,
        status: "cancelled",
        actor: "borrower",
        now,
      });
    }

    return { success: true };
  },
});

/**
 * List loans where the authenticated user is the borrower.
 * Requires authentication.
 */
export const listMyLoans = query({
  args: { status: v.optional(v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled"))) },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const loans = await query.collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);
    return loans.map(toLoan);
  },
});

/**
 * List loans where the authenticated user is the lender.
 * Requires authentication.
 */
export const listLoansILend = query({
  args: { status: v.optional(v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled"))) },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const loans = await query.collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);
    return loans.map(toLoan);
  },
});

/**
 * Get a single loan (if the caller is the borrower or lender).
 * Requires authentication and ownership.
 */
export const getLoan = query({
  args: { id: v.id("loans") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const loan = await ctx.db.get(args.id);
    if (loan === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
    }
    if (loan.borrowerId !== identity.subject && loan.lenderId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Not your loan." });
    }
    return toLoan(loan);
  },
});

/**
 * Mark a loan as returned. Only the lender (tool owner) can do this.
 * Requires authentication and ownership.
 */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const loan = await ctx.db.get(args.loanId);
    if (loan === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
    }
    if (loan.lenderId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the lender can mark this loan returned." });
    }
    if (loan.status !== "active") {
      throw new ConvexError({ code: "CONFLICT", message: "Only active loans can be marked returned." });
    }

    // Mark loan as returned
    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    // Mark the tool as available again
    const tool = await ctx.db.get(loan.toolId);
    if (tool !== null) {
      await ctx.db.patch(tool._id, { available: true, updatedAt: now });
    }

    return { success: true };
  },
});

/**
 * Cancel a loan. Only the lender can cancel, and only if the loan hasn't started yet.
 * Requires authentication and ownership.
 */
export const cancelLoan = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    const loan = await ctx.db.get(args.loanId);
    if (loan === null) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
    }
    if (loan.lenderId !== identity.subject) {
      throw new ConvexError({ code: "FORBIDDEN", message: "Only the lender can cancel this loan." });
    }
    if (loan.status !== "active") {
      throw new ConvexError({ code: "CONFLICT", message: "Only active loans can be cancelled." });
    }

    // Check if loan has already started (startDate <= today)
    const today = new Date().toISOString().slice(0, 10);
    if (loan.startDate <= today) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Cannot cancel a loan that has already started. Mark it returned instead.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "cancelled",
      updatedAt: now,
    });

    // Mark the tool as available again
    const tool = await ctx.db.get(loan.toolId);
    if (tool !== null) {
      await ctx.db.patch(tool._id, { available: true, updatedAt: now });
    }

    return { success: true };
  },
});

/**
 * Admin: list all loans in the system. Requires admin role.
 */
export const adminListAll = query({
  args: {
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
    status: v.optional(v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());
    const user = await findUserBySubject(ctx, identity.subject);
    if (user === null || user.role !== "admin") {
      throw new ConvexError({ code: "FORBIDDEN", message: "Admin only." });
    }

    let query = ctx.db.query("loans").order("desc");
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const limit = Math.min(args.limit ?? 50, 200);
    const offset = args.offset ?? 0;
    // Use paginate with cursor (simplified)
    const loans = await query.take(limit + offset);
    return loans.slice(offset).map(toLoan);
  },
});

/**
 * List loans where the authenticated user is the borrower, with tool details.
 * Requires authentication.
 */
export const listMyLoansWithTools = query({
  args: {
    status: v.optional(v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const loans = await query.collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);

    // Fetch tool details for each loan
    return await Promise.all(loans.map(async (loan) => {
      const tool = (await ctx.db.get(loan.toolId)) as Doc<"tools"> | null;
      const toolPhotoStorageId = tool?.photoStorageIds?.[0];
      const toolPhotoUrl = toolPhotoStorageId
        ? await ctx.storage.getUrl(toolPhotoStorageId)
        : null;
      return {
        ...toLoan(loan),
        toolName: tool?.name || "Unknown Tool",
        toolPhotoStorageId,
        toolPhotoUrl,
      };
    }));
  },
});

/**
 * List loans where the authenticated user is the lender, with tool details.
 * Requires authentication.
 */
export const listLoansILendWithTools = query({
  args: {
    status: v.optional(v.union(v.literal("active"), v.literal("returned"), v.literal("cancelled"))),
  },
  handler: async (ctx, args) => {
    const identity = await requireAuth(await ctx.auth.getUserIdentity());

    let query = ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", identity.subject));
    if (args.status !== undefined) {
      query = query.filter((q) => q.eq(q.field("status"), args.status));
    }
    const loans = await query.collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);

    // Fetch tool details for each loan
    return await Promise.all(loans.map(async (loan) => {
      const tool = (await ctx.db.get(loan.toolId)) as Doc<"tools"> | null;
      const toolPhotoStorageId = tool?.photoStorageIds?.[0];
      const toolPhotoUrl = toolPhotoStorageId
        ? await ctx.storage.getUrl(toolPhotoStorageId)
        : null;
      return {
        ...toLoan(loan),
        toolName: tool?.name || "Unknown Tool",
        toolPhotoStorageId,
        toolPhotoUrl,
      };
    }));
  },
});