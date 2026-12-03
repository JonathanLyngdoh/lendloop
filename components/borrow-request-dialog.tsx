"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Loader2, CalendarIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

function todayString(offsetDays = 1): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function BorrowRequestDialogTrigger({
  toolId,
  toolName,
  children,
}: {
  toolId: Id<"tools">;
  toolName: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <BorrowRequestDialogContent toolId={toolId} toolName={toolName} onClose={() => setOpen(false)} />
    </Dialog>
  );
}

export function BorrowRequestDialogContent({
  toolId,
  toolName,
  onClose,
}: {
  toolId: Id<"tools">;
  toolName: string;
  onClose: () => void;
}) {
  const createRequest = useMutation(api.requests.createBorrowRequest);
  const [startDate, setStartDate] = useState(todayString(1));
  const [endDate, setEndDate] = useState(todayString(3));
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await createRequest({
        toolId,
        requestedStartDate: startDate,
        requestedEndDate: endDate,
        message: message.trim() || undefined,
      });
      setSuccess(true);
    } catch (err: unknown) {
      const e = err as { data?: { message?: string } };
      setError(e.data?.message || "Failed to send borrow request");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <DialogContent className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-8">
      <DialogHeader className="pr-8">
        <DialogTitle>Request to borrow</DialogTitle>
        <DialogDescription>{toolName}</DialogDescription>
      </DialogHeader>

      {success ? (
        <div className="mt-6 space-y-4">
          <Alert role="status">
            <AlertTitle>Request sent</AlertTitle>
            <AlertDescription>
              Your request is pending. The owner will approve or decline it.
            </AlertDescription>
          </Alert>
          <Button className="min-h-10 w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="startDate">Start date</Label>
              <div className="relative">
                <CalendarIcon
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="startDate"
                  type="date"
                  className="pl-9 text-sm"
                  value={startDate}
                  min={todayString(0)}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="endDate">End date</Label>
              <div className="relative">
                <CalendarIcon
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="endDate"
                  type="date"
                  className="pl-9 text-sm"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="message">Message (optional)</Label>
            <Textarea
              id="message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Let the owner know when you&apos;ll pick it up or how you&apos;ll use it."
              maxLength={500}
              rows={3}
              className="text-sm"
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Maximum borrow length is 30 days.
          </p>

          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-10 w-full px-6 sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="min-h-10 w-full px-6 sm:w-auto">
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending…
                </>
              ) : (
                "Send request"
              )}
            </Button>
          </div>
        </form>
      )}
    </DialogContent>
  );
}

export default BorrowRequestDialogTrigger;
