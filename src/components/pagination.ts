import { createEffect, createSignal } from "solid-js";
import { createAsyncValue } from "../api/asyncValue";

export function createInfiniteScroll(fetcher: (page: number) => Promise<any>) {
  const [pages, setPages] = createSignal<any[]>([]);
  // Written from onEndReached, which a key press calls.
  const [page, setPage] = createSignal(1, { ownedWrite: true });
  const [end, setEnd] = createSignal(false);

  const [contents] = createAsyncValue(page, fetcher);

  createEffect(contents, (content) => {
    if (!content) return;
    if (content.length === 0) setEnd(true);
    setPages((p) => [...p, ...content]);
  });

  return {
    pages,
    page,
    setPage,
    setPages,
    end,
    setEnd
  };
}
