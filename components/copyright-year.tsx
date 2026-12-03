"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Renders the current year on the client only, after hydration. Reading the
 * clock during prerender is rejected by Next's Cache Components, so the server
 * snapshot is empty and the real year is filled in on the client.
 */
export function CopyrightYear() {
  const year = useSyncExternalStore(
    subscribe,
    () => new Date().getFullYear(),
    () => null,
  );

  return <>{year ?? ""}</>;
}
