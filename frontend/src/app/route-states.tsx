import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { LostLetter } from "@/components/illustrations";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useTitle } from "@/lib/title";

/**
 * Shown while the first answer from the server is on its way. A server that has been idle can take up to a
 * minute to start, so after a few seconds it says so instead of leaving people to wonder.
 */
export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="app-backdrop grid min-h-dvh place-items-center px-4">
      <div role="status" className="flex flex-col items-center gap-4 text-center">
        <img src="/art/empty-lamp.webp" alt="" width={210} height={288} className="loading-lamp h-32 w-auto" />
        <p className="font-medium">Getting your desk ready</p>
        <p className="min-h-10 max-w-xs text-sm text-muted">{slow ? "The server is waking up. After a quiet spell that can take up to a minute." : null}</p>
      </div>
    </main>
  );
}

export function NotFound() {
  useTitle("Page not found");
  return (
    <main className="app-backdrop grid min-h-dvh place-items-center px-4">
      <EmptyState
        illustration={<LostLetter />}
        title="This one got lost in the post"
        action={
          <Button asChild variant="primary">
            <Link to="/app">Go to Tenderline</Link>
          </Button>
        }
      >
        The page doesn't exist. The link may be old, or the item was removed.
      </EmptyState>
    </main>
  );
}

export function RouteError({ error }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <main className="grid min-h-[60dvh] place-items-center px-4">
      <ErrorState error={error} onRetry={() => void router.invalidate()} />
    </main>
  );
}
