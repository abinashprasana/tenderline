import { useEffect } from "react";

/** Names the browser tab after the page, so tabs, history and screen readers can tell pages apart. */
export function useTitle(page: string | undefined): void {
  useEffect(() => {
    document.title = page ? `${page} | Tenderline` : "Tenderline: public tenders worth your time";
  }, [page]);
}
