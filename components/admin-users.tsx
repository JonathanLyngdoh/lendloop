"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ShieldCheckIcon, ShieldOffIcon, UserCheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type AdminUser = {
  _id: string;
  _creationTime: number;
  clerkSubject: string;
  name: string;
  email?: string;
  role: "user" | "admin";
  trustedLender: boolean;
  createdAt: number;
  updatedAt: number;
};

export function AdminUsers() {
  const users = useQuery(api.users.adminListAll, {}) as AdminUser[] | undefined;
  const setRoleMutation = useMutation(api.users.adminSetRole);
  const setTrustedLenderMutation = useMutation(api.users.adminSetTrustedLender);

  if (users === undefined) {
    return (
      <Card className="rounded-2xl border border-border bg-card">
        <CardHeader>
          <CardTitle className="text-lg font-semibold tracking-tight">User Management</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const handleSetRole = async (clerkSubject: string, role: "user" | "admin") => {
    try {
      await setRoleMutation({ clerkSubject, role });
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } };
      alert(e.data?.message || "Failed to update role");
    }
  };

  const handleSetTrustedLender = async (clerkSubject: string, trustedLender: boolean) => {
    try {
      await setTrustedLenderMutation({ clerkSubject, trustedLender });
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } };
      alert(e.data?.message || "Failed to update trusted lender status");
    }
  };

  return (
    <Card className="rounded-2xl border border-border bg-card">
      <CardHeader>
        <CardTitle className="text-lg font-semibold tracking-tight">User Management</CardTitle>
        <CardDescription>
          Manage roles and Trusted Lender designations.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {users.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-muted-foreground">No users in the system.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {users.map((user) => (
              <div
                key={user._id}
                className="flex flex-col gap-3 rounded-xl border bg-background/30 p-3 ll-card-hover sm:flex-row sm:items-center sm:justify-between sm:p-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-foreground">{user.name}</p>
                      {user.role === "admin" && (
                        <Badge variant="default" className="text-xs">
                          <UserCheckIcon className="mr-1 h-2 w-2" />
                          Admin
                        </Badge>
                      )}
                      {user.trustedLender && (
                        <Badge variant="secondary" className="text-xs">
                          <ShieldCheckIcon className="mr-1 h-2 w-2" />
                          Trusted Lender
                        </Badge>
                      )}
                    </div>
                    <p className="max-w-full truncate text-sm text-muted-foreground sm:max-w-[240px]">
                      {user.email || user.clerkSubject}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                  {user.role !== "admin" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSetRole(user.clerkSubject, "admin")}
                      className="min-h-9 px-3 text-xs"
                    >
                      Make Admin
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleSetTrustedLender(user.clerkSubject, !user.trustedLender)}
                    className={cn(
                      "min-h-9 gap-1 px-3 text-xs",
                      user.trustedLender ? "border-emerald-200 text-emerald-600" : "border-border text-muted-foreground",
                    )}
                  >
                    {user.trustedLender ? (
                      <>
                        <ShieldOffIcon className="h-3 w-3" />
                        Revoke Trusted
                      </>
                    ) : (
                      <>
                        <ShieldCheckIcon className="h-3 w-3" />
                        Trust Lender
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
