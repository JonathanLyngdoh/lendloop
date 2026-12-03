import type { NextConfig } from "next";

/**
 * Allow images served from this app's Convex deployment storage.
 *
 * Listings store Convex storage ids and derive public URLs at read time from
 * NEXT_PUBLIC_CONVEX_URL. Next's image optimizer rejects remote hosts unless
 * they are listed in `images.remotePatterns`, so we derive the host from the
 * same env var instead of hardcoding a deployment name.
 */
function convexStoragePattern() {
  const raw = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!raw) return undefined;

  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;

    return {
      protocol: url.protocol === "https:" ? ("https" as const) : ("http" as const),
      hostname: url.hostname,
      port: url.port,
      pathname: "/api/storage/**",
    };
  } catch {
    return undefined;
  }
}

const convexImagePattern = convexStoragePattern();

const nextConfig: NextConfig = {
  images: {
    remotePatterns: convexImagePattern ? [convexImagePattern] : [],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
