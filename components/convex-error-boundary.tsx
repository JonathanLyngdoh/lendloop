"use client";

import * as React from "react";
import { useCallback, useState, type ReactNode } from "react";
import { ConnectionErrorState } from "@/components/connection-error-state";
import { Card } from "@/components/ui/card";

/**
 * Returns `true` when `error` looks like a Convex connectivity / transport
 * failure rather than a Convex application error (auth, validation, etc.).
 *
 * Convex application errors surface as `ConvexError` objects with a `code`
 * property (e.g. `NOT_AUTHENTICATED`, `FORBIDDEN`, `VALIDATION`,
 * `CONFLICT`, `NOT_FOUND`). Connectivity failures surface as plain `Error`
 * objects or Convex client transport errors without an application `code`.
 *
 * Genuine application errors are NOT swallowed by this boundary — they are
 * rethrown so they surface appropriately rather than being masked behind a
 * generic "try again" screen.
 */
function isConnectivityError(error: unknown): boolean {
  if (error === null || error === undefined) return false;

  const e = error as { code?: string; data?: { code?: string } };
  if (e.code && typeof e.code === "string") return false;
  if (e.data?.code && typeof e.data.code === "string") return false;

  // Anything else (network, transport, unknown) is treated as connectivity.
  return true;
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (
    error: unknown,
    errorInfo: { componentStack: string },
  ) => void;
}

interface State {
  hasError: boolean;
  error: unknown;
}

/**
 * ConvexErrorBoundary
 *
 * Catches render-phase errors thrown by Convex queries/mutations in its
 * descendants and renders a branded connection-error state instead of a raw
 * Next.js error page.
 *
 * Error classification:
 *  - Connectivity / "backend unreachable" errors → show ConnectionErrorState
 *    with a Retry button. These are network errors, Convex deployment errors,
 *    or Convex client transport errors.
 *  - NOT_AUTHENTICATED / FORBIDDEN / VALIDATION / CONFLICT / NOT_FOUND →
 *    rethrown as genuine application errors so they are not masked.
 *
 * Recovery:
 *  - Clicking "Try again" clears the boundary's error state, causing
 *    descendants to re-render and Convex's useQuery/useMutation hooks to
 *    re-subscribe and re-fetch. No page reload or sign-out/sign-in required.
 *    This satisfies recovery without infinite retry loops: the boundary only
 *    clears once per click, and Convex's own client handles its transport
 *    reconnection with exponential backoff.
 *
 * Note: React error boundaries only catch errors during render, not in event
 * handlers. Mutation errors thrown inside click handlers must be caught at
 * the call site (see components/* for try/catch on mutations).
 */
export function ConvexErrorBoundary({
  children,
  fallback,
  onError,
}: Props) {
  const [state, setState] = useState<State>({
    hasError: false,
    error: null,
  });

  const reset = useCallback(() => {
    setState({ hasError: false, error: null });
  }, []);

  if (state.hasError) {
    // Rethrow genuine application errors so they are not masked.
    if (!isConnectivityError(state.error)) {
      throw state.error;
    }

    const element =
      fallback ??
      (<ConnectionErrorState
        title="We’re having trouble connecting"
        description={
          "LendLoop can’t reach its backend right now. Your session is " +
          "still signed in — click “Try again” to reconnect."
        }
        onRetry={reset}
      />);
    return <Card className="w-full">{element}</Card>;
  }

  return (
    <ErrorBoundary
      onSetError={(err, info) => {
        setState({ hasError: true, error: err });
        onError?.(err, info);
      }}
    >
      {children}
    </ErrorBoundary>
  );
}

/**
 * Class-based React error boundary. React does not export a hook-based error
 * boundary, so a class component is used to catch render-phase errors from
 * Convex useQuery/useMutation calls.
 */
class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: { componentStack: "" },
    };
  }

  static getDerivedStateFromError(
    error: unknown,
  ): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(
    error: unknown,
    errorInfo: { componentStack: string },
  ): void {
    this.setState({ errorInfo });
    this.props.onSetError(error, errorInfo);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null; // The parent ConvexErrorBoundary renders the fallback.
    }
    return this.props.children;
  }
}

type ErrorBoundaryProps = {
  children: ReactNode;
  onSetError: (
    error: unknown,
    errorInfo: { componentStack: string },
  ) => void;
};

type ErrorBoundaryState = {
  hasError: boolean;
  error: unknown;
  errorInfo?: { componentStack: string };
};