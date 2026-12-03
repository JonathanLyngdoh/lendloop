"use client";

import { useCallback, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RefreshCwIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function ConnectionErrorState({
  title,
  description,
  onRetry,
  retrying = false,
  children,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retrying?: boolean;
  children?: ReactNode;
}) {
  const defaultTitle = "We're having trouble connecting";
  const defaultDescription =
    "LendLoop can't reach its backend right now. Your session is still signed in - try again in a moment.";

  const handleRetry = useCallback(() => {
    onRetry?.();
  }, [onRetry]);

  return (
    <Card className="rounded-2xl border border-border bg-card">
      <CardContent className="p-8 sm:p-12 text-center">
        <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <RefreshCwIcon className="size-10 animate-spin" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
          {title ?? defaultTitle}
        </h2>
        <p className="mt-3 text-sm text-muted-foreground max-w-md mx-auto sm:mt-4 sm:text-base">
          {description ?? defaultDescription}
        </p>
        {onRetry && (
          <Button
            key="retry"
            type="button"
            className="mt-6 min-h-10 w-full sm:w-auto"
            onClick={handleRetry}
            disabled={retrying}
          >
            {retrying ? (
              <>
                <RefreshCwIcon className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                Reconnecting...
              </>
            ) : (
              <>
                <RefreshCwIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                Try again
              </>
            )}
          </Button>
        )}
        {children && <div className="mt-6">{children}</div>}
      </CardContent>
    </Card>
  );
}