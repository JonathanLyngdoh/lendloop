"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircleIcon, XCircleIcon, ArrowRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const STATUS_CONFIG = {
  active: { label: "Active", icon: ArrowRightIcon, color: "text-blue-600 border-blue-200 bg-blue-50" },
  returned: { label: "Returned", icon: CheckCircleIcon, color: "text-emerald-600 border-emerald-200 bg-emerald-50" },
  cancelled: { label: "Cancelled", icon: XCircleIcon, color: "text-rose-600 border-rose-200 bg-rose-50" },
};

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

type AdminLoan = {
  _id: string;
  _creationTime: number;
  toolId: string;
  requestId: string;
  borrowerId: string;
  borrowerName?: string;
  lenderId: string;
  lenderName?: string;
  startDate: string;
  dueDate: string;
  status: "active" | "returned" | "cancelled";
  returnedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export function AdminLoans() {
  const loans = useQuery(api.requests.adminListAll, {}) as AdminLoan[] | undefined;

  if (loans === undefined) {
    return (
      <Card className="rounded-2xl border border-border bg-card">
        <CardHeader>
          <CardTitle className="text-lg font-semibold tracking-tight">All Loans</CardTitle>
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

  return (
    <Card className="rounded-2xl border border-border bg-card">
      <CardHeader>
        <CardTitle className="text-lg font-semibold tracking-tight">All Loans</CardTitle>
        <CardDescription>
          Overview of every loan across LendLoop.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loans.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-muted-foreground">No loans in the system.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {loans.map((loan) => {
              const config = STATUS_CONFIG[loan.status];
              return (
                <div
                  key={loan._id}
                  className="flex flex-col gap-2 rounded-xl border bg-background/30 p-3 ll-card-hover sm:flex-row sm:items-center sm:justify-between sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">Loan #{loan._id.slice(-8)}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {loan.borrowerName || "Borrower"} ↔ {loan.lenderName || "Lender"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(loan.startDate)} - {formatDate(loan.dueDate)}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge variant="outline" className={cn("gap-1.5 text-xs font-medium", config.color)}>
                      <config.icon className="h-3 w-3" />
                      {config.label}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
