import { createEffect, createSignal } from "solid-js";

export function createInfiniteScroll(fetcher: (page: number) => Promise<any>) {
  // ownedWrite: the grid asks for the next page from onEndReached, a key
  // handler, which SolidTV's focus manager runs inside its owner; Solid 2.0
  // rejects such a write otherwise.
  const owned = { ownedWrite: true };
  const [pages, setPages] = createSignal<any[]>([], owned);
  const [page, setPage] = createSignal(1, owned);
  const [end, setEnd] = createSignal(false, owned);

  // In place of createResource plus createComputed: fetch each page as the
  // page number changes, and append it when it arrives.
  createEffect(page, (index) => {
    fetcher(index).then((content) => {
      if (!content) return;
      if (content.length === 0) setEnd(true);
      setPages((p) => [...p, ...content]);
    });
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
