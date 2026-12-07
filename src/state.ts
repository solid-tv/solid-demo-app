import { createSignal } from "solid-js";
// ownedWrite: pages set the background from key handlers and while they set
// up, both of which run inside an owner; Solid 2.0 rejects such a write
// otherwise.
export const [globalBackground, setGlobalBackground] = createSignal<string>("", { ownedWrite: true });
