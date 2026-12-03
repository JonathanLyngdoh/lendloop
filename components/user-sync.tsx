"use client";

import { useEffect } from "react";
import { useMutation } from "convex/react";
import { useUser } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";

/**
 * Lazily mirrors the signed-in Clerk user into the `users` table.
 *
 * The backend trusts only the verified JWT subject, so this component never
 * sends an id. Every other write also calls `getOrCreateUser`, which makes
 * this a best-effort bootstrap rather than a security boundary.
 */
export function UserSync() {
  const { isSignedIn } = useUser();
  const syncMe = useMutation(api.users.syncMe);

  useEffect(() => {
    if (!isSignedIn) return;
    void syncMe({}).catch(() => {
      // Sync is best-effort; any later write will lazily create the row.
    });
  }, [isSignedIn, syncMe]);

  return null;
}
