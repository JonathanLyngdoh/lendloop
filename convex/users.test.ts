import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob("./**/*.*s");

function setup() {
  return convexTest({ schema, modules });
}

const alice = { subject: "user_alice", name: "Alice", email: "alice@example.com" };
const bob = { subject: "user_bob", name: "Bob", email: "bob@example.com" };

describe("users", () => {
  it("rejects unauthenticated reads and writes", async () => {
    const t = setup();
    await expect(t.query(api.users.getMe, {})).rejects.toMatchObject({
      data: { code: "NOT_AUTHENTICATED" },
    });
    await expect(t.mutation(api.users.syncMe, {})).rejects.toMatchObject({
      data: { code: "NOT_AUTHENTICATED" },
    });
  });

  it("getMe returns null before the user has been synced", async () => {
    const t = setup();
    expect(await t.withIdentity(alice).query(api.users.getMe, {})).toBeNull();
  });

  it("syncMe creates a least-privilege user row from the verified identity", async () => {
    const t = setup();
    const profile = await t.withIdentity(alice).mutation(api.users.syncMe, {});

    expect(profile.name).toBe("Alice");
    expect(profile.email).toBe("alice@example.com");
    expect(profile.role).toBe("user");
    expect(profile.trustedLender).toBe(false);

    const me = await t.withIdentity(alice).query(api.users.getMe, {});
    expect(me?.clerkSubject).toBe(alice.subject);
  });

  it("syncMe is idempotent", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, {});
    await t.withIdentity(alice).mutation(api.users.syncMe, {});

    const rows = await t.run(async (ctx) => ctx.db.query("users").collect());
    expect(rows).toHaveLength(1);
  });

  it("updateMe trims the name and validates length", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.updateMe, { name: "  Alicia  " });
    const me = await t.withIdentity(alice).query(api.users.getMe, {});
    expect(me?.name).toBe("Alicia");

    await expect(
      t.withIdentity(alice).mutation(api.users.updateMe, { name: "   " }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });

    await expect(
      t.withIdentity(alice).mutation(api.users.updateMe, { name: "x".repeat(61) }),
    ).rejects.toMatchObject({ data: { code: "VALIDATION" } });
  });

  it("getBySubject never exposes email or privileged internals", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, {});

    const publicProfile = await t.query(api.users.getBySubject, {
      clerkSubject: alice.subject,
    });
    expect(publicProfile?.name).toBe("Alice");
    expect(publicProfile).not.toHaveProperty("email");
    expect(publicProfile).not.toHaveProperty("clerkSubject");

    expect(
      await t.query(api.users.getBySubject, { clerkSubject: "user_missing" }),
    ).toBeNull();
  });

  it("admin functions are forbidden for regular users", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, {});

    await expect(
      t.withIdentity(alice).query(api.users.adminListAll, {}),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });

    await expect(
      t.withIdentity(alice).mutation(api.users.adminSetRole, {
        clerkSubject: bob.subject,
        role: "admin",
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  });

  it("bootstrapAdmin promotes the first caller and refuses a second bootstrap", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(internal.users.bootstrapAdmin, {});

    const me = await t.withIdentity(alice).query(api.users.getMe, {});
    expect(me?.role).toBe("admin");

    await expect(
      t.withIdentity(bob).mutation(internal.users.bootstrapAdmin, {}),
    ).rejects.toMatchObject({ data: { code: "CONFLICT" } });
  });

  it("admins can list users, change roles, and mark trusted lenders", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(internal.users.bootstrapAdmin, {});
    await t.withIdentity(bob).mutation(api.users.syncMe, {});

    const users = await t.withIdentity(alice).query(api.users.adminListAll, {});
    expect(users.map((u) => u.clerkSubject)).toEqual(
      expect.arrayContaining([alice.subject, bob.subject]),
    );

    await t.withIdentity(alice).mutation(api.users.adminSetTrustedLender, {
      clerkSubject: bob.subject,
      trustedLender: true,
    });
    const bobProfile = await t.query(api.users.getBySubject, {
      clerkSubject: bob.subject,
    });
    expect(bobProfile?.trustedLender).toBe(true);

    await t.withIdentity(alice).mutation(api.users.adminSetRole, {
      clerkSubject: bob.subject,
      role: "admin",
    });
    // Bob is now an admin and can read the admin list.
    const asBob = await t.withIdentity(bob).query(api.users.adminListAll, {});
    expect(asBob.length).toBeGreaterThanOrEqual(2);
  });

  it("an admin cannot demote themselves", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(internal.users.bootstrapAdmin, {});

    await expect(
      t.withIdentity(alice).mutation(api.users.adminSetRole, {
        clerkSubject: alice.subject,
        role: "user",
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  });
});

