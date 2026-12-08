import { createEffect, createSignal, type Accessor, type Setter } from "solid-js";

/**
 * What this app used Solid 1.x `createResource` for, which Solid 2.0 removed:
 * the value reads `undefined` until the fetch resolves, and never suspends, so
 * no `<Loading>` boundary is involved. The setter takes the place of the
 * resource's `mutate`, and like it may be called from a key handler.
 *
 * With a `source`, it fetches again whenever the source changes (skipping a
 * `null`, `undefined` or `false` source) and keeps the last value meanwhile;
 * a response that a newer fetch has overtaken is dropped. The source form
 * creates an effect, so it needs an owner.
 */
export function createAsyncValue<T>(fetcher: () => Promise<T>): [Accessor<T | undefined>, Setter<T | undefined>];
export function createAsyncValue<S, T>(
  source: () => S | null | undefined | false,
  fetcher: (source: S) => Promise<T>
): [Accessor<T | undefined>, Setter<T | undefined>];
export function createAsyncValue(source: () => any, fetcher?: (source: any) => Promise<any>) {
  const [value, setValue] = createSignal<any>(undefined, { ownedWrite: true });
  if (!fetcher) {
    // A function result goes through `() => v`: a bare function would be
    // called as an updater.
    source().then((v) => setValue(() => v));
    return [value, setValue];
  }
  createEffect(source, (s) => {
    if (s === null || s === undefined || s === false) return;
    let current = true;
    fetcher(s).then((v) => {
      if (current) setValue(() => v);
    });
    return () => {
      current = false;
    };
  });
  return [value, setValue];
}
