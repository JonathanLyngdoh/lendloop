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
import { XIcon, ClockIcon, CheckCircleIcon, XCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type BorrowRequestWithTool = {
  _id: string;
  _creationTime: number;
  toolId: string;
  borrowerId: string;
  borrowerName?: string;
  requestedStartDate: string;
  requestedEndDate: string;
  message?: string;
  status: "pending" | "approved" | "declined" | "cancelled";
  respondedAt?: number;
  createdAt: number;
  updatedAt: number;
  toolName: string;
  toolPhotoStorageId?: string;
  toolPhotoUrl?: string | null;
};

const STATUS_CONFIG = {
  pending: { label: "Pending", icon: ClockIcon, variant: "outline" as const, color: "text-amber-600 border-amber-200 bg-amber-50" },
  approved: { label: "Approved", icon: CheckCircleIcon, variant: "outline" as const, color: "text-emerald-600 border-emerald-200 bg-emerald-50" },
  declined: { label: "Declined", icon: XCircleIcon, variant: "outline" as const, color: "text-rose-600 border-rose-200 bg-rose-50" },
  cancelled: { label: "Cancelled", icon: XIcon, variant: "secondary" as const, color: "text-muted-foreground border-border bg-secondary" },
};

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function RequestCard({ request, onCancel }: { request: BorrowRequestWithTool; onCancel: () => void }) {
  const config = STATUS_CONFIG[request.status];
  const isPending = request.status === "pending";

  return (
    <Card className="rounded-2xl border border-border/60 bg-card ll-card-hover">
      <CardContent className="p-4 sm:p-6">
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="relative aspect-square w-14 shrink-0 overflow-hidden rounded-xl bg-muted sm:w-16">
            {request.toolPhotoUrl ? (
              <Image
                src={request.toolPhotoUrl}
                alt={request.toolName}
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
              <h4 className="min-w-0 truncate font-medium text-foreground">{request.toolName}</h4>
              <Badge variant={config.variant} className={cn("shrink-0 gap-1.5", config.color)}>
                <config.icon className="h-3 w-3" />
                {config.label}
              </Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {formatDate(request.requestedStartDate)} — {formatDate(request.requestedEndDate)}
            </p>
            {request.respondedAt && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Responded {new Date(request.respondedAt).toLocaleDateString()}
              </p>
            )}
          </div>
        </div>

        {request.message && (
          <div className="mt-3 rounded-xl border border-border/50 bg-muted/40 p-3">
            <p className="text-sm italic text-muted-foreground">{`"${request.message}"`}</p>
          </div>
        )}

        {(isPending || request.status === "approved") && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {isPending && (
              <Button
                variant="destructive"
                size="sm"
                className="min-h-9 w-full text-xs font-medium text-rose-600 hover:bg-rose-50 sm:w-auto"
                onClick={onCancel}
              >
                <XIcon className="mr-1.5 h-3 w-3" />
                Cancel request
              </Button>
            )}

            {request.status === "approved" && (
              <Badge variant="outline" className="gap-1.5 border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-600">
                <CheckCircleIcon className="h-3 w-3" />
                Active loan
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MyRequests() {
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "declined" | "cancelled" | "all">("all");

  const requests = useQuery(
    api.requests.listMineWithTools,
    { status: statusFilter === "all" ? undefined : statusFilter }
  ) as BorrowRequestWithTool[] | undefined;
  const cancelMutation = useMutation(api.requests.cancelRequest);

  if (requests === undefined) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Requests</h2>
            <p className="text-sm text-muted-foreground">Borrow requests you&apos;ve made</p>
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

  const handleCancel = async (requestId: string) => {
    try {
      await cancelMutation({ requestId: requestId as Id<"borrowRequests"> });
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } };
      alert(e.data?.message || "Failed to cancel request");
    }
  };

  const sectionHeader = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Requests</h2>
        <p className="text-sm text-muted-foreground">Borrow requests you&apos;ve made</p>
      </div>
      <SelectFilter value={statusFilter} onChange={setStatusFilter} />
    </div>
  );

  if (requests.length === 0) {
    return (
      <div className="space-y-6">
        {sectionHeader}
        <Card className="rounded-2xl border-2 border-dashed bg-card/50 p-8 text-center sm:p-16">
          <CardContent>
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-xl bg-accent text-primary">
              <ClockIcon className="size-6" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              {statusFilter !== "all" ? `No ${statusFilter} requests` : "No borrow requests yet"}
            </h3>
            <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
              {statusFilter !== "all" ? `No ${statusFilter} borrow requests found.` : "Your borrow requests will appear here once you submit one."}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {sectionHeader}
      <div className="space-y-3">
        {requests.map((request) => (
          <RequestCard
            key={request._id}
            request={request}
            onCancel={() => handleCancel(request._id)}
          />
        ))}
      </div>
    </div>
  );
}

function SelectFilter({
  value,
  onChange,
}: {
  value: "all" | "pending" | "approved" | "declined" | "cancelled";
  onChange: (v: "all" | "pending" | "approved" | "declined" | "cancelled") => void;
}) {
  const options = [
    { label: "All", value: "all" },
    { label: "Pending", value: "pending" },
    { label: "Approved", value: "approved" },
    { label: "Declined", value: "declined" },
    { label: "Cancelled", value: "cancelled" },
  ] as const;
  return (
    <select
      value={value}
      onChange={(e) =>
        onChange(
          e.target.value as
            | "all"
            | "pending"
            | "approved"
            | "declined"
            | "cancelled",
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
