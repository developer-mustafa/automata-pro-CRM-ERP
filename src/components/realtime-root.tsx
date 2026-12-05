"use client";

import { useState, type ReactNode } from "react";
import { createRealtimeClient } from "@neon/realtime/client";
import { drizzleParsers } from "@neon/realtime-drizzle/client";
import { RealtimeProvider } from "@neon/realtime-react";

interface RealtimeRootProps {
  realtimeUrl: string | null;
  children: ReactNode;
}

/**
 * Client-side Neon Realtime WebSocket boundary.
 * Creates the multiplexed client inside `useState` so SSR never opens a socket
 * and client hydration keeps a single stable connection across navigations.
 */
export function RealtimeRoot({ realtimeUrl, children }: RealtimeRootProps) {
  const [client] = useState(() => {
    if (!realtimeUrl) {
      return null;
    }
    return createRealtimeClient({
      url: realtimeUrl,
      parsers: { ...drizzleParsers },
    });
  });

  if (!client) {
    return <>{children}</>;
  }

  return <RealtimeProvider client={client}>{children}</RealtimeProvider>;
}
