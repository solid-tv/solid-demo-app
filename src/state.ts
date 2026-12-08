import { createSignal } from "solid-js";
// Written from component bodies and from key handlers (a row's
// onSelectedChanged), both owned scopes.
export const [globalBackground, setGlobalBackground] = createSignal<string>("", { ownedWrite: true });
