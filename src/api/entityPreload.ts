import { createAsyncValue } from "./asyncValue";
import * as provider from "./providers/entity";
import type { Tile } from "./formatters/ItemFormatter";

export function entityPreload({ params, intent }) {
  const [entity] = createAsyncValue(() => ({ ...params }), provider.getInfo);

  if (intent === "preload") {
    return;
  }

  const [credits] = createAsyncValue<any, Tile[]>(
    () => ({ ...params }),
    provider.getCredits
  );
  const [recommendations] = createAsyncValue<any, Tile[]>(
    () => ({ ...params }),
    provider.getRecommendations
  );

  return { entity, credits, recommendations };
}
