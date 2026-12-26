import "@fontsource-variable/schibsted-grotesk";
import "@fontsource-variable/geist-mono";
import "./styles.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { setExpiredHandler } from "./api/client";
import { makeQueryClient } from "./api/query-client";
import { makeRouter } from "./router";

const queryClient = makeQueryClient();
const router = makeRouter(queryClient);

setExpiredHandler(() => {
  queryClient.clear();
  const here = router.state.location.href;
  if (!here.startsWith("/sign-in")) void router.navigate({ to: "/sign-in", search: { next: here } });
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
