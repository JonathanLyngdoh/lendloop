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
const admin = { subject: "user_admin", name: "Admin", email: "admin@example.com" };

const baseTool = {
  name: "Cordless drill",
  description: "18V drill with two batteries and a charger.",
  category: "Power tools",
  condition: "good" as "new" | "like_new" | "good" | "fair" | "worn",
  photoStorageIds: [] as string[],
  visibility: "public" as "public" | "private",
};

type CreateArgs = typeof baseTool & {
  locationLabel?: string;
  dailyRateCents?: number;
};

async function createTool(
  t: Test,
  identity: Identity,
  overrides: Partial<CreateArgs> = {},
) {
  return t.withIdentity(identity).mutation(api.tools.create, {
    ...baseTool,
    ...overrides,
  });
}

function offsetDay(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe("tools", () => {
  it("requires authentication to create a listing", async () => {
    const t = setup();
    await expect(t.mutation(api.tools.create, { ...baseTool })).rejects.toMatchObject({
      data: { code: "NOT_AUTHENTICATED" },
    });
  });

  it("creates a listing owned by the verified caller with trimmed fields", async () => {
    const t = setup();
    const toolId = await createTool(t, alice, {
      name: "  Cordless drill  ",
      description: "  Works great.  ",
      category: "  Power tools  ",
      locationLabel: "  North side  ",
      dailyRateCents: 500,
    });

    const tool = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(tool).not.toBeNull();
    expect(tool?.ownerId).toBe(alice.subject);
    expect(tool?.ownerName).toBe("Alice");
    expect(tool?.name).toBe("Cordless drill");
    expect(tool?.description).toBe("Works great.");
    expect(tool?.category).toBe("Power tools");
    expect(tool?.locationLabel).toBe("North side");
    expect(tool?.dailyRateCents).toBe(500);
    expect(tool?.available).toBe(true);
    expect(tool?.visibility).toBe("public");
  });

  it("validates listing input", async () => {
    const t = setup();

    await expect(createTool(t, alice, { name: "   " })).rejects.toMatchObject({
      data: { code: "VALIDATION" },
    });
    await expect(
      createTool(t, alice, { name: "x".repeat(81) }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
    await expect(
      createTool(t, alice, { dailyRateCents: -1 }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
    await expect(
      createTool(t, alice, { dailyRateCents: 10.5 }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
    await expect(
      createTool(t, alice, {
        photoStorageIds: Array.from({ length: 7 }, (_, i) => `storage_${i}`),
      }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
  });

  it("lists only public, available tools publicly", async () => {
    const t = setup();
    await createTool(t, alice, { name: "Public drill" });
    await createTool(t, alice, { name: "Private drill", visibility: "private" });
    const hiddenId = await createTool(t, alice, { name: "Unavailable drill" });
    await t.withIdentity(alice).mutation(api.tools.update, {
      id: hiddenId,
      available: false,
    });

    const publicTools = await t.query(api.tools.listPublic, {});
    expect(publicTools.map((tool) => tool.name)).toEqual(["Public drill"]);

    const privateTool = await createTool(t, alice, {
      name: "Secret",
      visibility: "private",
    });
    expect(await t.query(api.tools.getPublic, { id: privateTool })).toBeNull();
  });

  it("listMine returns only the caller's tools and requires auth", async () => {
    const t = setup();
    await createTool(t, alice, { name: "Alice public" });
    await createTool(t, alice, { name: "Alice private", visibility: "private" });
    await createTool(t, bob, { name: "Bob public" });

    const mine = await t.withIdentity(alice).query(api.tools.listMine, {});
    expect(mine.map((tool) => tool.name).sort()).toEqual([
      "Alice private",
      "Alice public",
    ]);
    expect(mine.every((tool) => tool.ownerId === alice.subject)).toBe(true);

    await expect(t.query(api.tools.listMine, {})).rejects.toMatchObject({
      data: { code: "NOT_AUTHENTICATED" },
    });
  });

  it("getMine enforces ownership, but admins may read any listing", async () => {
    const t = setup();
    const toolId = await createTool(t, alice);
    await t.withIdentity(bob).mutation(api.users.syncMe, {});

    expect((await t.withIdentity(alice).query(api.tools.getMine, { id: toolId }))?._id).toBe(
      toolId,
    );

    await expect(
      t.withIdentity(bob).query(api.tools.getMine, { id: toolId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(admin).mutation(internal.users.bootstrapAdmin, {});
    const asAdmin = await t.withIdentity(admin).query(api.tools.getMine, { id: toolId });
    expect(asAdmin._id).toBe(toolId);
  });

  it("update enforces ownership and applies validated changes", async () => {
    const t = setup();
    const toolId = await createTool(t, alice);
    await t.withIdentity(bob).mutation(api.users.syncMe, {});

    await expect(
      t.withIdentity(bob).mutation(api.tools.update, {
        id: toolId,
        name: "Stolen",
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.tools.update, {
      id: toolId,
      name: "  Hammer drill  ",
      dailyRateCents: 750,
      visibility: "private",
    });
    const updated = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(updated?.name).toBe("Hammer drill");
    expect(updated?.dailyRateCents).toBe(750);
    expect(updated?.visibility).toBe("private");

    // Null explicitly clears optional fields.
    await t.withIdentity(alice).mutation(api.tools.update, {
      id: toolId,
      dailyRateCents: null,
      locationLabel: null,
    });
    const cleared = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(cleared?.dailyRateCents).toBeUndefined();
    expect(cleared?.locationLabel).toBeUndefined();
  });

  it("remove deletes the listing and its pending requests, and is owner-only", async () => {
    const t = setup();
    const toolId = await createTool(t, alice);
    await t.withIdentity(bob).mutation(api.users.syncMe, {});
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 3);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 2);
    await t.withIdentity(bob).mutation(api.requests.createBorrowRequest, {
      toolId,
      requestedStartDate: start.toISOString().slice(0, 10),
      requestedEndDate: end.toISOString().slice(0, 10),
    });

    await expect(
      t.withIdentity(bob).mutation(api.tools.remove, { id: toolId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.tools.remove, { id: toolId });

    const remaining = await t.run(async (ctx) => ({
      tools: await ctx.db.query("tools").collect(),
      requests: await ctx.db.query("borrowRequests").collect(),
    }));
    expect(remaining.tools).toHaveLength(0);
    expect(remaining.requests).toHaveLength(0);
  });

  it("refuses to hard-delete a listing that has loan history", async () => {
    const t = setup();
    const toolId = await createTool(t, alice);
    await t.withIdentity(bob).mutation(api.users.syncMe, {});
    const requestId = await t.withIdentity(bob).mutation(api.requests.createBorrowRequest, {
      toolId,
      requestedStartDate: offsetDay(3),
      requestedEndDate: offsetDay(5),
    });
    await t.withIdentity(alice).mutation(api.requests.approveRequest, { requestId });

    await expect(
      t.withIdentity(alice).mutation(api.tools.remove, { id: toolId }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });

    await t.withIdentity(admin).mutation(internal.users.bootstrapAdmin, {});
    await expect(
      t.withIdentity(admin).mutation(api.tools.adminRemove, { id: toolId }),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("generates upload URLs only for authenticated users", async () => {
    const t = setup();
    await expect(t.mutation(api.tools.generateUploadUrl, {})).rejects.toMatchObject({
      data: { code: "NOT_AUTHENTICATED" },
    });

    const url = await t.withIdentity(alice).mutation(api.tools.generateUploadUrl, {});
    expect(typeof url).toBe("string");
    expect(url.length).toBeGreaterThan(0);
  });

  it("deletePhoto is limited to the owner and to that listing's own photos", async () => {
    const t = setup();
    const storageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["photo"], { type: "image/png" })),
    );
    const toolId = await createTool(t, alice, { photoStorageIds: [storageId] });
    await t.withIdentity(bob).mutation(api.users.syncMe, {});

    await expect(
      t.withIdentity(bob).mutation(api.tools.deletePhoto, { toolId, storageId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    const foreignStorageId = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["other"], { type: "image/png" })),
    );
    await expect(
      t.withIdentity(alice).mutation(api.tools.deletePhoto, {
        toolId,
        storageId: foreignStorageId,
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(alice).mutation(api.tools.deletePhoto, { toolId, storageId });
    const tool = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(tool?.photoStorageIds).toEqual([]);
  });

  it("admin moderation functions require an admin", async () => {
    const t = setup();
    const toolId = await createTool(t, alice);
    await t.withIdentity(bob).mutation(api.users.syncMe, {});

    await expect(
      t.withIdentity(bob).query(api.tools.adminListAll, {}),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(
      t.withIdentity(bob).mutation(api.tools.adminRemove, { id: toolId }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await t.withIdentity(admin).mutation(internal.users.bootstrapAdmin, {});
    const all = await t.withIdentity(admin).query(api.tools.adminListAll, {});
    expect(all).toHaveLength(1);

    await t.withIdentity(admin).mutation(api.tools.adminRemove, { id: toolId });
    expect(await t.run(async (ctx) => ctx.db.get(toolId))).toBeNull();
  });
});

