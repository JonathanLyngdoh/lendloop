import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Clerk Frontend API URL (issuer domain), e.g.
    // https://verb-noun-00.clerk.accounts.dev
    // Set on the Convex deployment with:
    //   npx convex env set CLERK_JWT_ISSUER_DOMAIN <clerk-frontend-api-url>
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
  },
});

export default app;
