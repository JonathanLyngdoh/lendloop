"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { AdminTools } from "@/components/admin-tools";
import { AdminLoans } from "@/components/admin-loans";
import { AdminUsers } from "@/components/admin-users";
import { ShieldCheckIcon } from "lucide-react";
import { ConvexErrorBoundary } from "@/components/convex-error-boundary";

export function AdminPanelClient() {
  return (
    <ConvexErrorBoundary>
      <AdminPanelClientInner />
    </ConvexErrorBoundary>
  );
}

function AdminPanelClientInner() {
  const me = useQuery(api.users.getMeOrNull, {});

  if (!me || me.role !== "admin") {
    return null;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2.5 mb-4">
        <ShieldCheckIcon className="h-5 w-5 text-primary" />
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          Admin Panel
        </h2>
      </div>

      <AdminTools />
      <AdminLoans />
      <AdminUsers />
    </div>
  );
}
