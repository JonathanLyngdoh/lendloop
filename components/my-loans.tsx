"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircleIcon, XCircleIcon, ArrowRightIcon, RotateCcwIcon, CreditCardIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Loan = {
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
  toolName: string;
  toolPhotoStorageId?: string;
  toolPhotoUrl?: string | null;
};

const STATUS_CONFIG = {
  active: { label: "Active", icon: ArrowRightIcon, color: "text-blue-600 border-blue-200 bg-blue-50" },
  returned: { label: "Returned", icon: CheckCircleIcon, color: "text-emerald-600 border-emerald-200 bg-emerald-50" },
  cancelled: { label: "Cancelled", icon: XCircleIcon, color: "text-rose-600 border-rose-200 bg-rose-50" },
};

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function LoanCard({ loan, onMarkReturned, isLender }: { loan: Loan; onMarkReturned?: () => void; isLender: boolean }) {
  const config = STATUS_CONFIG[loan.status];
  const isActive = loan.status === "active";

  return (
    <Card className="rounded-2xl border border-border/60 bg-card ll-card-hover">
      <CardContent className="p-4 sm:p-6">
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="relative aspect-square w-14 shrink-0 overflow-hidden rounded-xl bg-muted sm:w-16">
            {loan.toolPhotoUrl ? (
              <Image
                src={loan.toolPhotoUrl}
                alt={loan.toolName}
                fill
                unoptimized
                sizes="64px"
                className="object-cover object-center"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                <svg className="size-6 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h4 className="min-w-0 truncate font-medium text-foreground">{loan.toolName}</h4>
              <Badge variant="outline" className={cn("shrink-0 gap-1.5", config.color)}>
                <config.icon className="h-3 w-3" />
                {config.label}
              </Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {formatDate(loan.startDate)} — {formatDate(loan.dueDate)}
            </p>
            <p className="text-xs text-muted-foreground">
              {isLender ? "Borrower: " : "Lender: "}
              {isLender ? loan.borrowerName : loan.lenderName || "Neighbor"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Created {new Date(loan.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>

        {isActive && isLender && onMarkReturned && (
          <div className="mt-3">
            <Button
              variant="outline"
              size="sm"
              className="min-h-9 w-full border-emerald-200 text-xs font-medium text-emerald-600 hover:bg-emerald-50 sm:w-auto"
              onClick={onMarkReturned}
            >
              <RotateCcwIcon className="mr-1.5 h-3 w-3" />
              Mark returned
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MyLoans() {
  const [tab, setTab] = useState<"borrowing" | "lending">("borrowing");
  const [statusFilter, setStatusFilter] = useState<"active" | "returned" | "cancelled" | "all">("all");

  const myLoans = useQuery(
    api.requests.listMyLoansWithTools,
    { status: statusFilter === "all" ? undefined : statusFilter }
  );
  const lentLoans = useQuery(
    api.requests.listLoansILendWithTools,
    { status: statusFilter === "all" ? undefined : statusFilter }
  );
  const markReturnedMutation = useMutation(api.requests.markReturned);

  const loans = tab === "borrowing" ? myLoans : lentLoans;
  const isLender = tab === "lending";

  if (loans === undefined) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Loans</h2>
            <p className="text-sm text-muted-foreground">Track your active and past loans</p>
          </div>
        </div>
        <div className="grid gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  const handleMarkReturned = async (loanId: string) => {
    try {
      await markReturnedMutation({ loanId: loanId as Id<"loans"> });
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } };
      alert(e.data?.message || "Failed to mark loan as returned");
    }
  };

  const sectionHeader = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Loans</h2>
        <p className="text-sm text-muted-foreground">Track your active and past loans</p>
      </div>
    </div>
  );

  const emptyState = (
    <Card className="rounded-2xl border-2 border-dashed bg-card/50 p-8 text-center sm:p-16">
      <CardContent>
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-xl bg-accent text-primary">
          <CreditCardIcon className="size-6" aria-hidden="true" />
        </div>
        <h3 className="text-lg font-semibold text-foreground">
          {statusFilter !== "all" ? `No ${statusFilter} loans` : `No ${isLender ? "lending" : "borrowing"} activity yet`}
        </h3>
        <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
          {statusFilter !== "all" ? `No ${statusFilter} loans found.` : `Your ${isLender ? "lending" : "borrowing"} activity will appear here.`}
        </p>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      {sectionHeader}

      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button
          variant={tab === "borrowing" ? "default" : "outline"}
          onClick={() => setTab("borrowing")}
          className="min-h-10 px-4 text-sm font-medium sm:px-6"
        >
          Borrowing
        </Button>
        <Button
          variant={tab === "lending" ? "default" : "outline"}
          onClick={() => setTab("lending")}
          className="min-h-10 px-4 text-sm font-medium sm:px-6"
        >
          Lending
        </Button>
      </div>

      {loans.length === 0 ? emptyState : (
        <>
          <SelectFilter value={statusFilter} onChange={setStatusFilter} />
          <div className="space-y-3">
            {loans.map((loan) => (
              <LoanCard
                key={loan._id}
                loan={loan}
                isLender={isLender}
                onMarkReturned={loan.status === "active" && isLender ? () => handleMarkReturned(loan._id) : undefined}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SelectFilter({
  value,
  onChange,
}: {
  value: "all" | "active" | "returned" | "cancelled";
  onChange: (v: "all" | "active" | "returned" | "cancelled") => void;
}) {
  const options = [
    { label: "All", value: "all" },
    { label: "Active", value: "active" },
    { label: "Returned", value: "returned" },
    { label: "Cancelled", value: "cancelled" },
  ] as const;
  return (
    <select
      value={value}
      onChange={(e) =>
        onChange(
          e.target.value as "all" | "active" | "returned" | "cancelled",
        )
      }
      className="flex h-9 w-full items-center rounded-lg border border-input bg-background px-3 text-sm font-medium ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
