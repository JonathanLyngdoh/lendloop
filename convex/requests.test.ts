import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob("./**/*.*s");

function setup() {
  return convexTest({ schema, modules });
}

type Test = ReturnType<typeof setup>;
type Identity = { subject: string; name?: string; email?: string };

const alice = { subject: "user_alice", name: "Alice", email: "alice@example.com" };
const bob = { subject: "user_bob", name: "Bob", email: "bob@example.com" };
const carol = { subject: "user_carol", name: "Carol", email: "carol@example.com" };
const dave = { subject: "user_dave", name: "Dave", email: "dave@example.com" };
const admin = { subject: "user_admin", name: "Admin", email: "admin@example.com" };

function offsetDay(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function seedTool(
  t: Test,
  owner: Identity = alice,
  overrides: Partial<{
    visibility: "public" | "private";
    name: string;
  }> = {},
) {
  return t.withIdentity(owner).mutation(api.tools.create, {
    name: overrides.name ?? "Cordless drill",
    description: "18V drill with two batteries and a charger.",
    category: "Power tools",
    condition: "good",
    photoStorageIds: [],
    visibility: overrides.visibility ?? "public",
  });
}

async function requestAs(
  t: Test,
  identity: Identity,
  toolId: Awaited<ReturnType<typeof seedTool>>,
  startOffset = 3,
  endOffset = 5,
) {
  return t.withIdentity(identity).mutation(api.requests.createBorrowRequest, {
    toolId,
    requestedStartDate: offsetDay(startOffset),
    requestedEndDate: offsetDay(endOffset),
  });
}

describe("borrow requests", () => {
  it("requires authentication to request a tool", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    await expect(
      t.mutation(api.requests.createBorrowRequest, {
        toolId,
        requestedStartDate: offsetDay(3),
        requestedEndDate: offsetDay(5),
      }),
    ).rejects.toMatchObject({ data: { code: "NOT_AUTHENTICATED" } });
  });

  it("forbids borrowing your own tool", async () => {
    const t = setup();
    const toolId = await seedTool(t, alice);
    await expect(
      requestAs(t, alice, toolId),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  });

  it("rejects private and unavailable tools", async () => {
    const t = setup();
    const privateTool = await seedTool(t, alice, { visibility: "private" });
    await expect(
      requestAs(t, bob, privateTool),
    ).rejects.toMatchObject({ data: { code: "NOT_AVAILABLE" } });

    const availableTool = await seedTool(t, alice);
    await t.withIdentity(alice).mutation(api.tools.update, {
      id: availableTool,
      available: false,
    });
    await expect(
      requestAs(t, bob, availableTool),
    ).rejects.toMatchObject({ data: { code: "NOT_AVAILABLE" } });
  });

  it("validates the requested date range", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    await expect(
      requestAs(t, bob, toolId, -2, 2),
    ).rejects.toMatchObject({ data: { code: "INVALID_DATE_RANGE" } });

    await expect(
      requestAs(t, bob, toolId, 5, 3),
    ).rejects.toMatchObject({ data: { code: "INVALID_DATE_RANGE" } });

    await expect(
      requestAs(t, bob, toolId, 3, 40),
    ).rejects.toMatchObject({ data: { code: "INVALID_DATE_RANGE" } });

    await expect(
      t.withIdentity(bob).mutation(api.requests.createBorrowRequest, {
        toolId,
        requestedStartDate: "2026-02-30",
        requestedEndDate: "2026-03-02",
      }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
  });

  it("creates a pending request attributed to the verified caller", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);

    const request = await t.run(async (ctx) => ctx.db.get(requestId));
    expect(request?.status).toBe("pending");
    expect(request?.borrowerId).toBe(bob.subject);
    expect(request?.borrowerName).toBe("Bob");
    expect(request?.toolId).toBe(toolId);
    expect(request?.requestedStartDate).toBe(offsetDay(3));
    expect(request?.requestedEndDate).toBe(offsetDay(5));
  });

  it("prevents duplicate pending requests from the same borrower", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    await requestAs(t, bob, toolId);

    await expect(requestAs(t, bob, toolId, 8, 10)).rejects.toMatchObject({
      data: { code: "CONFLICT" },
    });
  });

  it("lists incoming requests only for the tool owner", async () => {
    const t = setup();
    const aliceTool = await seedTool(t, alice);
    const carolTool = await seedTool(t, carol);
    await requestAs(t, bob, aliceTool);
    await requestAs(t, bob, carolTool);

    const incoming = await t.withIdentity(alice).query(api.requests.listIncoming, {});
    expect(incoming).toHaveLength(1);
    expect(incoming[0].toolId).toBe(aliceTool);
    expect(incoming[0].borrowerId).toBe(bob.subject);

    const withTools = await t
      .withIdentity(alice)
      .query(api.requests.listIncomingWithTools, {});
    expect(withTools[0].toolName).toBe("Cordless drill");

    const mine = await t.withIdentity(bob).query(api.requests.listMineWithTools, {});
    expect(mine).toHaveLength(2);
    expect(mine.map((request) => request.toolName)).toContain("Cordless drill");
  });

  it("lets only the tool owner approve, creating an active loan", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);

    await expect(
      t.withIdentity(bob).mutation(api.requests.approveRequest, { requestId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    const loanId = await t
      .withIdentity(alice)
      .mutation(api.requests.approveRequest, { requestId });

    const { request, loan, tool } = await t.run(async (ctx) => ({
      request: await ctx.db.get(requestId),
      loan: await ctx.db.get(loanId),
      tool: await ctx.db.get(toolId),
    }));

    expect(request?.status).toBe("approved");
    expect(request?.respondedAt).toBeTypeOf("number");
    expect(loan?.status).toBe("active");
    expect(loan?.borrowerId).toBe(bob.subject);
    expect(loan?.lenderId).toBe(alice.subject);
    expect(loan?.startDate).toBe(offsetDay(3));
    expect(loan?.dueDate).toBe(offsetDay(5));
    expect(tool?.available).toBe(false);

    await expect(
      t.withIdentity(alice).mutation(api.requests.approveRequest, { requestId }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("prevents overlapping pending requests from different borrowers at creation time", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // First request succeeds
    await requestAs(t, bob, toolId, 3, 5);

    // Second request from different borrower with overlapping dates should FAIL at creation time
    await expect(requestAs(t, carol, toolId, 4, 6)).rejects.toMatchObject({
      data: { code: "CONFLICT", message: "These dates have already been requested by another neighbor. Please choose different dates." },
    });

    // Non-overlapping range from different borrower should be accepted
    const carolRequest = await requestAs(t, carol, toolId, 8, 10);
    expect(carolRequest).toBeTruthy();

    // Original borrower's duplicate protection still works
    await expect(requestAs(t, bob, toolId, 8, 10)).rejects.toMatchObject({
      data: { code: "CONFLICT", message: "You already have a pending or approved request for this tool." },
    });
  });

  it("prevents new requests when tool has active loan (global unavailability)", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Create a request, approve it to create an active loan
    const bobRequest = await requestAs(t, bob, toolId, 3, 5);
    await t.withIdentity(alice).mutation(api.requests.approveRequest, {
      requestId: bobRequest,
    });

    // Now try to create a request - tool is unavailable, so should fail with NOT_AVAILABLE
    await expect(requestAs(t, carol, toolId, 4, 6)).rejects.toMatchObject({
      data: { code: "NOT_AVAILABLE", message: "Tool is not available for borrowing." },
    });

    // Non-overlapping range also fails because tool is globally unavailable
    await expect(requestAs(t, dave, toolId, 10, 12)).rejects.toMatchObject({
      data: { code: "NOT_AVAILABLE" },
    });
  });

  it("rejects same-day boundary overlap (inclusive date ranges)", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Bob requests Dec 5-8
    await requestAs(t, bob, toolId, 5, 8);

    // Carol requests Dec 8-10 (overlaps on Dec 8) - should be rejected
    await expect(requestAs(t, carol, toolId, 8, 10)).rejects.toMatchObject({
      data: { code: "CONFLICT", message: "These dates have already been requested by another neighbor. Please choose different dates." },
    });

    // Carol requests Dec 9-10 (starts after Bob's end) - should be accepted
    const carolRequest = await requestAs(t, carol, toolId, 9, 10);
    expect(carolRequest).toBeTruthy();
  });

  it("accepts request before an existing pending range (non-overlapping)", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Carol requests Dec 10-12
    await requestAs(t, carol, toolId, 10, 12);

    // Bob requests Dec 5-8 (ends before Carol's start) - should be accepted
    const bobRequest = await requestAs(t, bob, toolId, 5, 8);
    expect(bobRequest).toBeTruthy();
  });

  it("declined request no longer blocks dates for other borrowers", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Bob requests Dec 5-8
    const bobRequest = await requestAs(t, bob, toolId, 5, 8);

    // Carol tries overlapping Dec 6-9 - should be rejected
    await expect(requestAs(t, carol, toolId, 6, 9)).rejects.toMatchObject({
      data: { code: "CONFLICT" },
    });

    // Owner declines Bob's request
    await t.withIdentity(alice).mutation(api.requests.declineRequest, { requestId: bobRequest });

    // Now Carol can request overlapping dates
    const carolRequest = await requestAs(t, carol, toolId, 6, 9);
    expect(carolRequest).toBeTruthy();
  });

  it("cancelled request no longer blocks dates for other borrowers", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Bob requests Dec 5-8
    const bobRequest = await requestAs(t, bob, toolId, 5, 8);

    // Carol tries overlapping Dec 6-9 - should be rejected
    await expect(requestAs(t, carol, toolId, 6, 9)).rejects.toMatchObject({
      data: { code: "CONFLICT" },
    });

    // Bob cancels his own request
    await t.withIdentity(bob).mutation(api.requests.cancelRequest, { requestId: bobRequest });

    // Now Carol can request overlapping dates
    const carolRequest = await requestAs(t, carol, toolId, 6, 9);
    expect(carolRequest).toBeTruthy();
  });

  it("concurrent overlapping submissions - only one can succeed (serialization test)", async () => {
    const t = setup();
    const toolId = await seedTool(t);

    // Simulate concurrent submissions by creating two requests sequentially
    // In Convex, mutations are transactional, so the second one will see the first
    // This tests the serialization guarantee within a single test run

    // First borrower submits
    const bobRequest = await requestAs(t, bob, toolId, 5, 8);
    expect(bobRequest).toBeTruthy();

    // Second borrower submits overlapping - should fail
    await expect(requestAs(t, carol, toolId, 6, 9)).rejects.toMatchObject({
      data: { code: "CONFLICT", message: "These dates have already been requested by another neighbor. Please choose different dates." },
    });
  });

  it("lets the owner decline a pending request", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);

    await expect(
      t.withIdentity(carol).mutation(api.requests.declineRequest, { requestId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.requests.declineRequest, { requestId });
    const request = await t.run(async (ctx) => ctx.db.get(requestId));
    expect(request?.status).toBe("declined");
    expect(request?.respondedAt).toBeTypeOf("number");
  });

  it("lets only the borrower cancel a pending request", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);

    await expect(
      t.withIdentity(alice).mutation(api.requests.cancelRequest, { requestId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(bob).mutation(api.requests.cancelRequest, { requestId });
    const request = await t.run(async (ctx) => ctx.db.get(requestId));
    expect(request?.status).toBe("cancelled");

    await expect(
      t.withIdentity(bob).mutation(api.requests.cancelRequest, { requestId }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("lets only the lender mark a loan returned, restoring availability", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);
    const loanId = await t
      .withIdentity(alice)
      .mutation(api.requests.approveRequest, { requestId });

    await expect(
      t.withIdentity(bob).mutation(api.requests.markReturned, { loanId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.requests.markReturned, { loanId });

    const { loan, tool } = await t.run(async (ctx) => ({
      loan: await ctx.db.get(loanId),
      tool: await ctx.db.get(toolId),
    }));
    expect(loan?.status).toBe("returned");
    expect(loan?.returnedAt).toBeTypeOf("number");
    expect(tool?.available).toBe(true);

    await expect(
      t.withIdentity(alice).mutation(api.requests.markReturned, { loanId }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("allows cancelling a future loan but not one that has started", async () => {
    const t = setup();

    const futureTool = await seedTool(t);
    const futureRequest = await requestAs(t, bob, futureTool, 4, 6);
    const futureLoan = await t
      .withIdentity(alice)
      .mutation(api.requests.approveRequest, { requestId: futureRequest });

    await expect(
      t.withIdentity(bob).mutation(api.requests.cancelLoan, { loanId: futureLoan }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.requests.cancelLoan, {
      loanId: futureLoan,
    });
    const cancelled = await t.run(async (ctx) => ctx.db.get(futureLoan));
    expect(cancelled?.status).toBe("cancelled");
    expect((await t.run(async (ctx) => ctx.db.get(futureTool)))?.available).toBe(true);

    const startedTool = await seedTool(t, alice, { name: "Started tool" });
    const startedRequest = await requestAs(t, carol, startedTool, 0, 2);
    const startedLoan = await t
      .withIdentity(alice)
      .mutation(api.requests.approveRequest, { requestId: startedRequest });

    await expect(
      t.withIdentity(alice).mutation(api.requests.cancelLoan, {
        loanId: startedLoan,
      }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("limits request and loan reads to participants", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);

    expect(
      (await t.withIdentity(bob).query(api.requests.getRequest, { id: requestId }))._id,
    ).toBe(requestId);
    expect(
      (await t.withIdentity(alice).query(api.requests.getRequest, { id: requestId }))._id,
    ).toBe(requestId);
    await expect(
      t.withIdentity(carol).query(api.requests.getRequest, { id: requestId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    const loanId = await t
      .withIdentity(alice)
      .mutation(api.requests.approveRequest, { requestId });

    await expect(
      t.withIdentity(carol).query(api.requests.getLoan, { id: loanId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    const myLoans = await t.withIdentity(bob).query(api.requests.listMyLoansWithTools, {});
    expect(myLoans).toHaveLength(1);
    expect(myLoans[0].toolName).toBe("Cordless drill");

    const lentLoans = await t
      .withIdentity(alice)
      .query(api.requests.listLoansILendWithTools, {});
    expect(lentLoans).toHaveLength(1);
    expect(lentLoans[0].borrowerId).toBe(bob.subject);
  });

  it("restricts the admin loan view to admins", async () => {
    const t = setup();
    const toolId = await seedTool(t);
    const requestId = await requestAs(t, bob, toolId);
    await t.withIdentity(alice).mutation(api.requests.approveRequest, { requestId });

    await expect(
      t.withIdentity(bob).query(api.requests.adminListAll, {}),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(admin).mutation(internal.users.bootstrapAdmin, {});
    const allLoans = await t.withIdentity(admin).query(api.requests.adminListAll, {});
    expect(allLoans).toHaveLength(1);
    expect(allLoans[0].status).toBe("active");
  });
});

