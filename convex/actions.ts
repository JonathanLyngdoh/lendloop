import { action } from "./_generated/server";
import { v } from "convex/values";

/**
 * ACTIONS — side effects.
 *
 * Convex splits backend code into three kinds (https://docs.convex.dev/functions):
 *  - queries     (convex/tools.ts)     read-only, transactional, cacheable
 *  - mutations   (convex/requests.ts)  read+write, transactional
 *  - actions     (this file)           arbitrary side effects; NOT transactional;
 *                                      call external APIs; reach queries/mutations
 *                                      via ctx.runQuery / ctx.runMutation.
 *
 * Milestone 1 only needs to prove the separation exists. `ping` is a trivial
 * action placeholder; real actions (e.g. sending notifications, syncing
 * profile data from Clerk, geocoding neighborhood labels) arrive in later
 * milestones.
 */
export const ping = action({
  args: { echo: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    return {
      ok: true,
      echo: args.echo ?? null,
      at: Date.now(),
    };
  },
});
