import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

// Clerk + Convex integration.
// Requires the Convex integration to be activated in the Clerk dashboard
// (https://dashboard.clerk.com/apps/setup/convex, application ID "convex")
// and CLERK_JWT_ISSUER_DOMAIN to be set on the Convex deployment:
//   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-clerk-frontend-api-url>
// See https://docs.convex.dev/auth/clerk
export default {
  providers: [
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
