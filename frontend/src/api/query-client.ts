import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError, describeError } from "./errors";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { quiet?: boolean };
  }
}

/** The app's query client: what is retried, and which failures show a message on their own. */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        // 4xx answers will not change on retry; network blips and 5xx get two more tries.
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.state.data !== undefined && !(error instanceof ApiError && error.status === 401)) {
          toast.error(describeError(error), { id: `query-${query.queryHash}` });
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _context, mutation) => {
        if (mutation.options.meta?.quiet) return;
        if (error instanceof ApiError && error.status === 401) return;
        toast.error(describeError(error));
      },
    }),
  });
}
