import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  MAX_CLOCK_SKEW_SECONDS,
  buildInboundSignatureBase,
  buildOutboundSignatureBase,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualHex,
  verifyInboundSignature,
} from "./lib/hmac";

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

const WEBHOOK_SECRET = "unit-test-webhook-secret";
const SHARED_SECRET = "unit-test-shared-secret";
const WEBHOOK_URL = "https://n8n.example.test/webhook/lendloop-borrow-events";

beforeEach(() => {
  process.env.N8N_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.N8N_SHARED_SECRET = SHARED_SECRET;
});

afterEach(() => {
  delete process.env.N8N_WEBHOOK_SECRET;
  delete process.env.N8N_SHARED_SECRET;
  delete process.env.N8N_BORROW_WEBHOOK_URL;
  delete process.env.LENDLOOP_CONVEX_SITE_URL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function offsetDay(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function seedTool(t: Test, owner: Identity = alice) {
  return t.withIdentity(owner).mutation(api.tools.create, {
    name: "Cordless drill",
    description: "18V drill with two batteries and a charger.",
    category: "Power tools",
    condition: "good",
    photoStorageIds: [],
    visibility: "public",
  });
}

/** Insert a loan directly so tests can control past due dates precisely. */
async function seedLoan(
  t: Test,
  options: {
    dueOffsetDays: number;
    status?: "active" | "returned" | "cancelled";
    name?: string;
  },
) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const toolId = await ctx.db.insert("tools", {
      name: options.name ?? "Overdue ladder",
      description: "A ladder for the overdue reminder test.",
      category: "Ladders",
      condition: "good",
      photoStorageIds: [],
      ownerId: alice.subject,
      ownerName: "Alice",
      available: false,
      visibility: "public",
      createdAt: now,
      updatedAt: now,
    });
    const requestId = await ctx.db.insert("borrowRequests", {
      toolId,
      borrowerId: bob.subject,
      borrowerName: "Bob",
      requestedStartDate: offsetDay(-10),
      requestedEndDate: offsetDay(options.dueOffsetDays),
      status: "approved",
      respondedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const loanId = await ctx.db.insert("loans", {
      toolId,
      requestId,
      borrowerId: bob.subject,
      borrowerName: "Bob",
      lenderId: alice.subject,
      lenderName: "Alice",
      startDate: offsetDay(-10),
      dueDate: offsetDay(options.dueOffsetDays),
      status: options.status ?? "active",
      createdAt: now,
      updatedAt: now,
    });
    return { toolId, requestId, loanId };
  });
}

/** Insert a pending outbound event directly (no scheduler) for delivery tests. */
async function seedEvent(
  t: Test,
  eventType = "borrow_request.created",
): Promise<{ eventId: string; payload: string }> {
  const seeded = await seedLoan(t, { dueOffsetDays: 3 });
  return t.run(async (ctx) => {
    const eventId = `evt_test_${Math.random().toString(36).slice(2, 12)}`;
    const payload = JSON.stringify({
      event: eventType,
      occurredAt: new Date().toISOString(),
      requestId: seeded.requestId,
      toolId: seeded.toolId,
      toolName: "Overdue ladder",
      status: "pending",
      actor: "borrower",
      requestedStartDate: offsetDay(-10),
      requestedEndDate: offsetDay(3),
      borrowerName: "Bob",
      lenderName: "Alice",
    });
    await ctx.db.insert("automationEvents", {
      eventId,
      eventType,
      requestId: seeded.requestId,
      toolId: seeded.toolId,
      payload,
      status: "pending",
      attempts: 0,
      createdAt: Date.now(),
    });
    return { eventId, payload };
  });
}

async function signInbound(args: {
  method: string;
  path: string;
  body: string;
  timestamp?: number;
  secret?: string;
}) {
  const timestamp = String(args.timestamp ?? Math.floor(Date.now() / 1000));
  const bodyHash = await sha256Hex(args.body);
  const signature = await hmacSha256Hex(
    args.secret ?? SHARED_SECRET,
    buildInboundSignatureBase(timestamp, args.method, args.path, bodyHash),
  );
  return {
    "content-type": "application/json",
    "x-lendloop-timestamp": timestamp,
    "x-lendloop-signature": `sha256=${signature}`,
  };
}

async function fetchJson(t: Test, path: string, init: RequestInit) {
  const response = await t.fetch(path, init);
  const body = await response.json();
  return { response, body };
}

type OverdueResponse = {
  date: string;
  loans: Array<{
    loanId: string;
    toolName: string;
    borrowerName: string;
    dueDate: string;
    daysOverdue: number;
  }>;
};

type ReminderResponse = {
  date: string;
  processed: number;
  duplicates: number;
  rejected: Array<{ loanId: string; reason: string }>;
};

type EventRecord = {
  _id: Id<"automationEvents">;
  eventId: string;
  eventType: string;
  requestId: Id<"borrowRequests">;
  toolId: Id<"tools">;
  loanId?: Id<"loans">;
  payload: string;
  status: "pending" | "delivered" | "failed" | "skipped";
  attempts: number;
  lastError?: string;
};

async function listEvents(t: Test): Promise<EventRecord[]> {
  return await t.run(async (ctx) =>
    (await ctx.db.query("automationEvents").collect()) as EventRecord[],
  );
}

describe("HMAC primitives", () => {
  it("matches a known HMAC-SHA256 vector", async () => {
    const digest = await hmacSha256Hex(
      "key",
      "The quick brown fox jumps over the lazy dog",
    );
    expect(digest).toBe(
      "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
    );
  });

  it("compares digests in constant time and rejects malformed input", () => {
    expect(timingSafeEqualHex("deadbeef", "deadbeef")).toBe(true);
    expect(timingSafeEqualHex("deadbeef", "deadbeee")).toBe(false);
    expect(timingSafeEqualHex("xyz", "deadbeef")).toBe(false);
    expect(timingSafeEqualHex("abc", "abcd")).toBe(false);
  });

  it("accepts a valid inbound signature and rejects tampering or staleness", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ hello: "world" });
    const bodyHash = await sha256Hex(body);
    const signature = await hmacSha256Hex(
      SHARED_SECRET,
      buildInboundSignatureBase(timestamp, "POST", "/automation/overdue-reminders", bodyHash),
    );

    await expect(
      verifyInboundSignature({
        secret: SHARED_SECRET,
        method: "POST",
        pathname: "/automation/overdue-reminders",
        timestamp,
        signature: `sha256=${signature}`,
        rawBody: body,
      }),
    ).resolves.toEqual({ ok: true, timestamp: Number(timestamp) });

    await expect(
      verifyInboundSignature({
        secret: SHARED_SECRET,
        method: "POST",
        pathname: "/automation/overdue-reminders",
        timestamp,
        signature: `sha256=${signature}`,
        rawBody: `${body} `,
      }),
    ).resolves.toEqual({ ok: false, reason: "invalid_signature" });

    await expect(
      verifyInboundSignature({
        secret: SHARED_SECRET,
        method: "POST",
        pathname: "/automation/overdue-reminders",
        timestamp: String(Number(timestamp) - MAX_CLOCK_SKEW_SECONDS - 1),
        signature: `sha256=${signature}`,
        rawBody: body,
      }),
    ).resolves.toEqual({ ok: false, reason: "stale_timestamp" });

    await expect(
      verifyInboundSignature({
        secret: SHARED_SECRET,
        method: "GET",
        pathname: "/automation/overdue-loans",
        timestamp,
        signature: "sha256=not-hex",
        rawBody: "",
      }),
    ).resolves.toEqual({ ok: false, reason: "invalid_signature" });
  });
});

describe("borrow request automation events", () => {
  beforeEach(() => {
    // Keep enqueued delivery actions from firing while these tests inspect the
    // event rows; they are exercised separately below.
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("records one minimal event after a successful request", async () => {
    const t = setup();
    await t.withIdentity(bob).mutation(api.users.syncMe, {});
    await t.withIdentity(alice).mutation(api.users.syncMe, {});
    const toolId = await seedTool(t);

    const requestId = await t.withIdentity(bob).mutation(api.requests.createBorrowRequest, {
      toolId,
      requestedStartDate: offsetDay(3),
      requestedEndDate: offsetDay(5),
    });

    const events = await listEvents(t);
    expect(events).toHaveLength(1);
    const event = events[0];
    expect(event.eventType).toBe("borrow_request.created");
    expect(event.requestId).toBe(requestId);
    expect(event.status).toBe("pending");
    expect(event.attempts).toBe(0);

    const payload = JSON.parse(event.payload) as Record<string, unknown>;
    expect(payload).toMatchObject({
      event: "borrow_request.created",
      status: "pending",
      actor: "borrower",
      toolName: "Cordless drill",
      borrowerName: "Bob",
      lenderName: "Alice",
      requestedStartDate: offsetDay(3),
      requestedEndDate: offsetDay(5),
    });
    // Data minimisation: no email, user id, or message text.
    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("borrowerId");
    expect(payload).not.toHaveProperty("lenderId");
    expect(payload).not.toHaveProperty("message");
    expect(JSON.stringify(payload)).not.toContain("@example.com");
  });

  it("records approved, declined, and cancelled events with the right actor", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, {});
    for (const identity of [bob, carol, dave]) {
      await t.withIdentity(identity).mutation(api.users.syncMe, {});
    }
    const toolId = await seedTool(t);

    const bobRequest = await t.withIdentity(bob).mutation(api.requests.createBorrowRequest, {
      toolId,
      requestedStartDate: offsetDay(3),
      requestedEndDate: offsetDay(5),
    });
    const loanId = await t.withIdentity(alice).mutation(api.requests.approveRequest, {
      requestId: bobRequest,
    });

    const carolTool = await seedTool(t, alice);
    const carolRequest = await t.withIdentity(carol).mutation(api.requests.createBorrowRequest, {
      toolId: carolTool,
      requestedStartDate: offsetDay(8),
      requestedEndDate: offsetDay(9),
    });
    await t.withIdentity(alice).mutation(api.requests.declineRequest, {
      requestId: carolRequest,
    });

    // A different tool so the declined/approved dates do not block this one.
    const secondTool = await seedTool(t, alice);
    const daveRequest = await t.withIdentity(dave).mutation(api.requests.createBorrowRequest, {
      toolId: secondTool,
      requestedStartDate: offsetDay(3),
      requestedEndDate: offsetDay(4),
    });
    await t.withIdentity(dave).mutation(api.requests.cancelRequest, {
      requestId: daveRequest,
    });

    const events = await listEvents(t);
    const byType = new Map(events.map((event) => [event.eventType, event]));
    expect(byType.get("borrow_request.created")).toBeDefined();
    expect(byType.get("borrow_request.approved")?.loanId).toBe(loanId);

    const approved = JSON.parse(byType.get("borrow_request.approved")!.payload) as Record<
      string,
      unknown
    >;
    expect(approved.actor).toBe("lender");
    expect(approved.status).toBe("approved");
    expect(approved.loanId).toBe(loanId);

    const declined = JSON.parse(byType.get("borrow_request.declined")!.payload) as Record<
      string,
      unknown
    >;
    expect(declined.actor).toBe("lender");
    expect(declined.status).toBe("declined");

    const cancelled = JSON.parse(byType.get("borrow_request.cancelled")!.payload) as Record<
      string,
      unknown
    >;
    expect(cancelled.actor).toBe("borrower");
    expect(cancelled.status).toBe("cancelled");
  });

  it("does not record an event when a mutation fails", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, {});
    const toolId = await seedTool(t);

    await expect(
      t.withIdentity(alice).mutation(api.requests.createBorrowRequest, {
        toolId,
        requestedStartDate: offsetDay(3),
        requestedEndDate: offsetDay(5),
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    expect(await listEvents(t)).toHaveLength(0);
  });
});

describe("outbound delivery to n8n", () => {
  it("signs the stored payload and marks the event delivered", async () => {
    const t = setup();
    process.env.N8N_BORROW_WEBHOOK_URL = WEBHOOK_URL;
    const event = await seedEvent(t);

    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response("ok", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await t.action(internal.automation.deliverBorrowEvent, {
      eventId: event.eventId,
    });
    expect(result).toMatchObject({ ok: true, delivered: true, statusCode: 200 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(WEBHOOK_URL);

    const headers = calls[0].init.headers as Record<string, string>;
    const body = String(calls[0].init.body);
    expect(body).toBe(event.payload);
    expect(headers["x-lendloop-idempotency-key"]).toBe(event.eventId);
    expect(headers["x-lendloop-event"]).toBe("borrow_request.created");

    const expectedSignature = await hmacSha256Hex(
      WEBHOOK_SECRET,
      buildOutboundSignatureBase(
        headers["x-lendloop-timestamp"],
        headers["x-lendloop-idempotency-key"],
        body,
      ),
    );
    expect(headers["x-lendloop-signature"]).toBe(`sha256=${expectedSignature}`);

    const delivered = (await listEvents(t)).find(
      (stored) => stored.eventId === event.eventId,
    )!;
    expect(delivered.status).toBe("delivered");
    expect(delivered.attempts).toBe(1);
    expect(delivered.lastError).toBeUndefined();

    // Duplicate delivery is a no-op.
    const second = await t.action(internal.automation.deliverBorrowEvent, {
      eventId: event.eventId,
    });
    expect(second).toMatchObject({ ok: true, reason: "already_processed" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a failed delivery and records a sanitized error", async () => {
    const t = setup();
    process.env.N8N_BORROW_WEBHOOK_URL = WEBHOOK_URL;
    const event = await seedEvent(t);

    const failingFetch = vi.fn(async () => new Response("boom", { status: 500 }));
    vi.stubGlobal("fetch", failingFetch);

    const first = await t.action(internal.automation.deliverBorrowEvent, {
      eventId: event.eventId,
    });
    expect(first).toMatchObject({ ok: false, attempts: 1, final: false });

    let stored = (await listEvents(t)).find((row) => row.eventId === event.eventId)!;
    expect(stored.status).toBe("pending");
    expect(stored.attempts).toBe(1);
    expect(stored.lastError).toBe("HTTP 500");
    expect(stored.lastError).not.toContain(WEBHOOK_URL);

    const successFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", successFetch);
    const second = await t.action(internal.automation.deliverBorrowEvent, {
      eventId: event.eventId,
    });
    expect(second).toMatchObject({ ok: true, delivered: true });

    stored = (await listEvents(t)).find((row) => row.eventId === event.eventId)!;
    expect(stored.status).toBe("delivered");
    expect(stored.attempts).toBe(2);
  });

  it("marks a configured-less event skipped instead of retrying forever", async () => {
    const t = setup();
    const event = await seedEvent(t);

    const result = await t.action(internal.automation.deliverBorrowEvent, {
      eventId: event.eventId,
    });
    expect(result).toMatchObject({ ok: true, reason: "not_configured" });

    const stored = (await listEvents(t)).find((row) => row.eventId === event.eventId)!;
    expect(stored.status).toBe("skipped");
    expect(stored.lastError).toBe("not_configured");
  });
});

describe("inbound overdue-loan endpoint", () => {
  it("rejects missing, malformed, stale, and wrong-secret signatures", async () => {
    const t = setup();
    const path = "/automation/overdue-loans";

    expect((await t.fetch(path, { method: "GET" })).status).toBe(401);

    const valid = await signInbound({ method: "GET", path, body: "" });
    const withoutSignature = { ...valid };
    delete (withoutSignature as Record<string, string>)["x-lendloop-signature"];
    expect((await t.fetch(path, { method: "GET", headers: withoutSignature })).status).toBe(401);

    const malformed = { ...valid, "x-lendloop-signature": "sha256=nope" };
    expect((await t.fetch(path, { method: "GET", headers: malformed })).status).toBe(401);

    const stale = await signInbound({
      method: "GET",
      path,
      body: "",
      timestamp: Math.floor(Date.now() / 1000) - MAX_CLOCK_SKEW_SECONDS - 5,
    });
    expect((await t.fetch(path, { method: "GET", headers: stale })).status).toBe(401);

    const wrongSecret = await signInbound({
      method: "GET",
      path,
      body: "",
      secret: "not-the-secret",
    });
    expect((await t.fetch(path, { method: "GET", headers: wrongSecret })).status).toBe(401);

    // A signature for a different path is not reusable.
    const wrongPath = await signInbound({
      method: "GET",
      path: "/automation/overdue-reminders",
      body: "",
    });
    expect((await t.fetch(path, { method: "GET", headers: wrongPath })).status).toBe(401);
  });

  it("fails closed when no shared secret is configured", async () => {
    const t = setup();
    delete process.env.N8N_SHARED_SECRET;
    expect((await t.fetch("/automation/overdue-loans", { method: "GET" })).status).toBe(503);
  });

  it("returns only active, overdue, unreminded loans with minimal fields", async () => {
    const t = setup();
    const overdue = await seedLoan(t, { dueOffsetDays: -2, name: "Overdue ladder" });
    const notYetDue = await seedLoan(t, { dueOffsetDays: 3, name: "Future saw" });
    const returned = await seedLoan(t, {
      dueOffsetDays: -4,
      status: "returned",
      name: "Returned drill",
    });
    const cancelled = await seedLoan(t, {
      dueOffsetDays: -4,
      status: "cancelled",
      name: "Cancelled sander",
    });

    const headers = await signInbound({
      method: "GET",
      path: "/automation/overdue-loans",
      body: "",
    });
    const { response, body } = await fetchJson(t, "/automation/overdue-loans", {
      method: "GET",
      headers,
    });
    expect(response.status).toBe(200);

    const data = body as OverdueResponse;
    expect(data.date).toBe(today());
    expect(data.loans).toHaveLength(1);
    expect(data.loans[0]).toMatchObject({
      loanId: overdue.loanId,
      toolName: "Overdue ladder",
      borrowerName: "Bob",
      dueDate: offsetDay(-2),
      daysOverdue: 2,
    });
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("borrowerId");
    expect(serialized).not.toContain("lenderId");
    expect(serialized).not.toContain("@example.com");
    expect(serialized).not.toContain(notYetDue.loanId);
    expect(serialized).not.toContain(returned.loanId);
    expect(serialized).not.toContain(cancelled.loanId);
  });

  it("rejects invalid limit parameters", async () => {
    const t = setup();
    const headers = await signInbound({
      method: "GET",
      path: "/automation/overdue-loans",
      body: "",
    });
    expect(
      (await t.fetch("/automation/overdue-loans?limit=0", { method: "GET", headers })).status,
    ).toBe(400);
    expect(
      (await t.fetch("/automation/overdue-loans?limit=abc", { method: "GET", headers })).status,
    ).toBe(400);
  });
});

describe("inbound reminder write-back", () => {
  it("rejects invalid signatures and tampered bodies", async () => {
    const t = setup();
    const loan = await seedLoan(t, { dueOffsetDays: -1 });
    const body = JSON.stringify({
      reminders: [
        {
          loanId: loan.loanId,
          remindedOn: today(),
          status: "sent",
          channel: "mock",
        },
      ],
    });
    const headers = await signInbound({
      method: "POST",
      path: "/automation/overdue-reminders",
      body,
    });

    expect(
      (await t.fetch("/automation/overdue-reminders", { method: "POST", headers, body })).status,
    ).toBe(200);
    expect(
      (
        await t.fetch("/automation/overdue-reminders", {
          method: "POST",
          headers,
          body: `${body} `,
        })
      ).status,
    ).toBe(401);

    const noAuth = await t.fetch("/automation/overdue-reminders", {
      method: "POST",
      body,
    });
    expect(noAuth.status).toBe(401);
  });

  it("persists a reminder once per loan per day and excludes it afterwards", async () => {
    const t = setup();
    const loan = await seedLoan(t, { dueOffsetDays: -1 });
    const body = JSON.stringify({
      reminders: [
        {
          loanId: loan.loanId,
          remindedOn: today(),
          status: "sent",
          channel: "mock",
          messageId: "mock-1",
        },
      ],
    });
    const headers = await signInbound({
      method: "POST",
      path: "/automation/overdue-reminders",
      body,
    });

    const first = await fetchJson(t, "/automation/overdue-reminders", {
      method: "POST",
      headers,
      body,
    });
    expect(first.response.status).toBe(200);
    expect(first.body).toMatchObject({ processed: 1, duplicates: 0, rejected: [] });

    const logs = await t.run(async (ctx) => ctx.db.query("reminderLogs").collect());
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      loanId: loan.loanId,
      remindedOn: today(),
      status: "sent",
      channel: "mock",
      messageId: "mock-1",
    });
    expect(logs[0].createdAt).toBeTypeOf("number");

    // Retrying the same batch is idempotent.
    const second = await fetchJson(t, "/automation/overdue-reminders", {
      method: "POST",
      headers,
      body,
    });
    expect(second.body).toMatchObject({ processed: 0, duplicates: 1, rejected: [] });
    expect(await t.run(async (ctx) => ctx.db.query("reminderLogs").collect())).toHaveLength(1);

    // The next overdue read no longer includes this loan.
    const getHeaders = await signInbound({
      method: "GET",
      path: "/automation/overdue-loans",
      body: "",
    });
    const overdue = await fetchJson(t, "/automation/overdue-loans", {
      method: "GET",
      headers: getHeaders,
    });
    expect((overdue.body as OverdueResponse).loans).toHaveLength(0);
  });

  it("handles per-loan failures without dropping valid reminders", async () => {
    const t = setup();
    const valid = await seedLoan(t, { dueOffsetDays: -2, name: "Valid ladder" });
    const notOverdue = await seedLoan(t, { dueOffsetDays: 4, name: "Not due" });

    const body = JSON.stringify({
      reminders: [
        {
          loanId: valid.loanId,
          remindedOn: today(),
          status: "sent",
          channel: "mock",
        },
        {
          loanId: notOverdue.loanId,
          remindedOn: today(),
          status: "sent",
          channel: "mock",
        },
        {
          loanId: "not-a-real-id",
          remindedOn: today(),
          status: "sent",
          channel: "mock",
        },
        { loanId: 42, remindedOn: today(), status: "sent", channel: "mock" },
        {
          loanId: valid.loanId,
          remindedOn: "2020-01-01",
          status: "sent",
          channel: "mock",
        },
      ],
    });
    const headers = await signInbound({
      method: "POST",
      path: "/automation/overdue-reminders",
      body,
    });

    const result = await fetchJson(t, "/automation/overdue-reminders", {
      method: "POST",
      headers,
      body,
    });
    expect(result.response.status).toBe(200);
    const data = result.body as ReminderResponse;
    expect(data.processed).toBe(1);
    expect(data.duplicates).toBe(0);
    expect(data.rejected).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ loanId: notOverdue.loanId, reason: "not_overdue" }),
        expect.objectContaining({ loanId: "not-a-real-id", reason: "invalid_loan" }),
        expect.objectContaining({ loanId: "", reason: "invalid_item" }),
        expect.objectContaining({ loanId: valid.loanId, reason: "stale_day" }),
      ]),
    );

    expect(await t.run(async (ctx) => ctx.db.query("reminderLogs").collect())).toHaveLength(1);
  });

  it("rejects malformed JSON and unknown payload shapes", async () => {
    const t = setup();
    const sign = async (body: string) => {
      const headers = await signInbound({
        method: "POST",
        path: "/automation/overdue-reminders",
        body,
      });
      return await t.fetch("/automation/overdue-reminders", {
        method: "POST",
        headers,
        body,
      });
    };

    expect((await sign("{not json")).status).toBe(400);
    expect((await sign(JSON.stringify({ nope: [] }))).status).toBe(400);
    expect(
      (
        await sign(
          JSON.stringify({
            reminders: Array.from({ length: 101 }, () => ({
              loanId: "x",
              remindedOn: today(),
              status: "sent",
              channel: "mock",
            })),
          }),
        )
      ).status,
    ).toBe(400);
  });
});
