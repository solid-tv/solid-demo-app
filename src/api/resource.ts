import { createEffect, createSignal, type Accessor } from "solid-js";

export type Resource<T> = [Accessor<T | undefined>, { mutate: (value: T) => void }];

/**
 * Solid 2.0 removed createResource. Its replacement, an async memo, holds a
 * read until the data arrives: under a <Loading> boundary, or with none, the
 * whole navigation. These pages are written to render at once and fill in:
 * each read is `undefined` until its fetch lands, as a 1.x resource read was.
 * So this keeps that shape, as the SolidTV migration guide suggests: a signal
 * written when the promise resolves.
 *
 * With a `source`, the fetch runs again when it changes, and the last value
 * stays readable meanwhile.
 */
export function createResource<T>(fetcher: () => Promise<T>): Resource<T>;
export function createResource<S, T>(source: Accessor<S>, fetcher: (source: S) => Promise<T>): Resource<T>;
export function createResource<S, T>(
  sourceOrFetcher: Accessor<S> | (() => Promise<T>),
  fetcher?: (source: S) => Promise<T>
): Resource<T> {
  // ownedWrite: `mutate` is called from key handlers, which SolidTV's focus
  // manager runs inside its owner.
  const [value, setValue] = createSignal<T | undefined>(undefined, { ownedWrite: true });
  // Wrapped: a function handed to a setter is called as an updater.
  const mutate = (next: T) => void setValue(() => next);

  if (fetcher === undefined) {
    (sourceOrFetcher as () => Promise<T>)().then(mutate);
  } else {
    createEffect(sourceOrFetcher as Accessor<S>, (source) => {
      let current = true;
      fetcher(source).then((next) => current && mutate(next));
      // A fetch that a newer one overtook, or whose owner is gone, is dropped.
      return () => {
        current = false;
      };
    });
  }

  return [value, { mutate }];
}
