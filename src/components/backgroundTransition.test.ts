import { describe, expect, it } from "vitest";
import {
  createBackgroundController,
  type BackgroundAnimation,
  type BackgroundLayer,
  type BackgroundMask
} from "./backgroundTransition";

interface MockAnim extends BackgroundAnimation {
  finish(): void;
  stopped: boolean;
  targetAlpha: number;
}

function createMockLayer(name: string) {
  let currentSrc: string | null = null;
  let drawnTexture: string | null = null;
  let imageState: "none" | "loading" | "loaded" | "failed" = "none";
  const animations: MockAnim[] = [];

  const layer: BackgroundLayer & {
    name: string;
    drawnTexture: string | null;
    animations: MockAnim[];
    finishLoad(src?: string): void;
    failLoad(): void;
    freeTexture(): void;
  } = {
    name,
    alpha: 0,
    color: 0xffffffff,
    zIndex: 0,
    get src() {
      return currentSrc;
    },
    set src(v: string | Blob | null | undefined) {
      const next = typeof v === "string" ? v : null;
      if (next === currentSrc) return;
      currentSrc = next;
      if (!next) {
        drawnTexture = null;
        imageState = "none";
      } else {
        // Mirrors @solidtv/renderer spec 9.4: drawnTexture stays on the old
        // image while the new src is loading, while imageState becomes 'loading'.
        imageState = "loading";
      }
    },
    lng: {
      get imageState() {
        return imageState;
      }
    },
    get drawnTexture() {
      return drawnTexture;
    },
    animations,
    animate(props) {
      let resolveStop!: () => void;
      const done = new Promise<void>((r) => {
        resolveStop = r;
      });
      const anim: MockAnim = {
        stopped: false,
        targetAlpha: props.alpha ?? layer.alpha ?? 0,
        start() {
          animations.push(anim);
          return anim;
        },
        stop() {
          if (!anim.stopped) {
            anim.stopped = true;
            resolveStop();
          }
          return anim;
        },
        waitUntilStopped() {
          return done;
        },
        finish() {
          if (!anim.stopped) {
            layer.alpha = anim.targetAlpha;
            anim.stopped = true;
            resolveStop();
          }
        }
      };
      return anim;
    },
    finishLoad(src?: string) {
      const loaded = src ?? currentSrc;
      if (loaded === currentSrc && loaded) {
        drawnTexture = loaded;
        imageState = "loaded";
      }
    },
    failLoad() {
      imageState = "failed";
    },
    freeTexture() {
      drawnTexture = null;
      if (currentSrc) imageState = "loading";
    }
  };

  return layer;
}

function createMockMask(): BackgroundMask & { animations: MockAnim[] } {
  const animations: MockAnim[] = [];
  const mask: BackgroundMask & { animations: MockAnim[] } = {
    alpha: 1,
    animations,
    animate(props) {
      let resolveStop!: () => void;
      const done = new Promise<void>((r) => {
        resolveStop = r;
      });
      const anim: MockAnim = {
        stopped: false,
        targetAlpha: props.alpha ?? mask.alpha ?? 1,
        start() {
          animations.push(anim);
          return anim;
        },
        stop() {
          if (!anim.stopped) {
            anim.stopped = true;
            resolveStop();
          }
          return anim;
        },
        waitUntilStopped() {
          return done;
        },
        finish() {
          if (!anim.stopped) {
            mask.alpha = anim.targetAlpha;
            anim.stopped = true;
            resolveStop();
          }
        }
      };
      return anim;
    }
  };
  return mask;
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("createBackgroundController", () => {
  it("never shows the stale previous image on a slow network when switching A -> B -> C", async () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550, easing: "ease-in-out" }
    });

    // 1. Load Poster A into bg1
    ctrl.change("https://img/A.jpg");
    expect(bg1.src).toBe("https://img/A.jpg");
    expect(bg1.alpha).toBe(0); // hidden until loaded

    bg1.finishLoad();
    ctrl.onLoaded(bg1);
    expect(bg1.alpha).toBe(1);
    expect(bg1.zIndex).toBe(1);
    expect(bg2.alpha).toBe(0);

    // 2. Switch to Poster B (slow network: B hasn't loaded yet)
    ctrl.change("https://img/B.jpg");
    expect(bg2.src).toBe("https://img/B.jpg");
    expect(bg1.alpha).toBe(1); // A stays visible
    expect(bg2.alpha).toBe(0); // B stays invisible while loading
    expect(bg2.animations).toHaveLength(0);

    // B finishes loading -> fades in over A
    bg2.finishLoad();
    ctrl.onLoaded(bg2);
    expect(bg1.zIndex).toBe(0);
    expect(bg1.alpha).toBe(1);
    expect(bg2.zIndex).toBe(1);
    expect(bg2.animations).toHaveLength(1);
    expect(bg2.animations[0].targetAlpha).toBe(1);

    bg2.animations[0].finish();
    await flushMicrotasks();
    expect(bg2.alpha).toBe(1);
    expect(bg1.alpha).toBe(0);
    expect(bg1.drawnTexture).toBe("https://img/A.jpg"); // bg1 still holds stale texture A

    // 3. Switch to Poster C (slow network: bg1 still has stale texture A!)
    ctrl.change("https://img/C.jpg");
    expect(bg1.src).toBe("https://img/C.jpg");
    expect(bg1.drawnTexture).toBe("https://img/A.jpg"); // stale A is still on bg1!
    // Crucial: bg1 MUST stay invisible (alpha = 0) while C is downloading,
    // and bg2 MUST keep showing B at alpha = 1!
    expect(bg1.alpha).toBe(0);
    expect(bg1.animations).toHaveLength(0);
    expect(bg2.alpha).toBe(1);

    // C finishes loading -> bg1 now draws C and fades in smoothly over B
    bg1.finishLoad();
    ctrl.onLoaded(bg1);
    expect(bg1.drawnTexture).toBe("https://img/C.jpg");
    expect(bg1.zIndex).toBe(1);
    expect(bg2.zIndex).toBe(0);
    expect(bg1.animations).toHaveLength(1);

    bg1.animations[0].finish();
    await flushMicrotasks();
    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);
  });

  it("handles rapid poster switches while an image is still loading and ignores stale loaded events", async () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    // Show A on bg1
    ctrl.change("https://img/A.jpg");
    bg1.finishLoad();
    ctrl.onLoaded(bg1);
    expect(bg1.alpha).toBe(1);

    // Request B (slow), then before B loads, request C
    ctrl.change("https://img/B.jpg");
    expect(bg2.src).toBe("https://img/B.jpg");

    ctrl.change("https://img/C.jpg");
    expect(bg2.src).toBe("https://img/C.jpg");
    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);

    // Simulate a stale loaded event from B arriving while C is still loading
    ctrl.onLoaded(bg2);
    expect(bg2.animations).toHaveLength(0);
    expect(bg2.alpha).toBe(0);
    expect(bg1.alpha).toBe(1);

    // Now C finishes loading -> fades in cleanly
    bg2.finishLoad("https://img/C.jpg");
    ctrl.onLoaded(bg2);
    expect(bg2.animations).toHaveLength(1);
    bg2.animations[0].finish();
    await flushMicrotasks();
    expect(bg2.alpha).toBe(1);
    expect(bg1.alpha).toBe(0);
  });

  it("transitions immediately when returning to an image already loaded on the staging layer (A -> B -> A)", async () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    ctrl.change("https://img/A.jpg");
    bg1.finishLoad();
    ctrl.onLoaded(bg1);

    ctrl.change("https://img/B.jpg");
    bg2.finishLoad();
    ctrl.onLoaded(bg2);
    bg2.animations[0].finish();
    await flushMicrotasks();

    // Return to A: bg1 still has src === A and imageState === 'loaded', so
    // the renderer will NOT emit another loaded event — controller must fade immediately.
    ctrl.change("https://img/A.jpg");
    expect(bg1.animations).toHaveLength(1);
    expect(bg1.zIndex).toBe(1);
    expect(bg2.zIndex).toBe(0);

    bg1.animations[0].finish();
    await flushMicrotasks();
    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);
  });

  it("cancels a pending load when switching back to the currently displayed image", () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    ctrl.change("https://img/A.jpg");
    bg1.finishLoad();
    ctrl.onLoaded(bg1);

    ctrl.change("https://img/B.jpg");
    ctrl.change("https://img/A.jpg"); // back to A before B finishes

    bg2.finishLoad();
    ctrl.onLoaded(bg2);
    expect(bg2.animations).toHaveLength(0);
    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);
  });

  it("waits for an in-progress cross-fade to hide the staging layer before overwriting its src", async () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    // Show A
    ctrl.change("https://img/A.jpg");
    bg1.finishLoad();
    ctrl.onLoaded(bg1);

    // Start fading B in over A (bg1 is still visible underneath at alpha = 1)
    ctrl.change("https://img/B.jpg");
    bg2.finishLoad();
    ctrl.onLoaded(bg2);
    expect(bg1.alpha).toBe(1);
    expect(bg2.animations).toHaveLength(1);

    // Request C mid-fade: bg1 must NOT have its src overwritten while still visible!
    ctrl.change("https://img/C.jpg");
    expect(bg1.src).toBe("https://img/A.jpg");

    // Once B's fade finishes, bg1 hides to alpha = 0 and starts loading C
    bg2.animations[0].finish();
    await flushMicrotasks();
    expect(bg1.alpha).toBe(0);
    expect(bg1.src).toBe("https://img/C.jpg");

    bg1.finishLoad();
    ctrl.onLoaded(bg1);
    expect(bg1.animations).toHaveLength(1);
  });

  it("transitions cleanly between solid colors and images without flashing white", async () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    // Set solid dark background
    ctrl.change(0x1e293bff);
    expect(bg1.color).toBe(0x1e293bff);
    expect(bg1.src).toBe("");
    expect(bg1.alpha).toBe(1);
    expect(heroMask.alpha).toBe(0);

    // Switch to image A: bg1 must keep its solid color (no white flash!) while bg2 loads
    ctrl.change("https://img/A.jpg");
    expect(bg1.color).toBe(0x1e293bff);
    expect(bg1.alpha).toBe(1);
    expect(bg2.color).toBe(0xffffffff);
    expect(bg2.alpha).toBe(0);
    expect(heroMask.alpha).toBe(0);

    // Image A loads -> bg2 and heroMask fade in smoothly
    bg2.finishLoad();
    ctrl.onLoaded(bg2);
    expect(bg2.animations).toHaveLength(1);
    expect(heroMask.animations).toHaveLength(1);

    bg2.animations[0].finish();
    heroMask.animations[0].finish();
    await flushMicrotasks();
    expect(bg2.alpha).toBe(1);
    expect(heroMask.alpha).toBe(1);
    expect(bg1.alpha).toBe(0);

    // Switching back to a solid color while an image is loading cancels the pending image
    ctrl.change("https://img/B.jpg");
    ctrl.change(0x000000ff);
    bg1.finishLoad();
    ctrl.onLoaded(bg1);
    expect(bg1.color).toBe(0x000000ff);
    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);
    expect(heroMask.alpha).toBe(0);
  });

  it("keeps the current background intact if the new image fails to load", () => {
    const bg1 = createMockLayer("bg1");
    const bg2 = createMockLayer("bg2");
    const heroMask = createMockMask();
    const ctrl = createBackgroundController({
      getLayers: () => ({ bg1, bg2, heroMask }),
      animationSettings: { duration: 550 }
    });

    ctrl.change("https://img/A.jpg");
    bg1.finishLoad();
    ctrl.onLoaded(bg1);

    ctrl.change("https://img/broken.jpg");
    bg2.failLoad();
    ctrl.onFailed(bg2);

    expect(bg1.alpha).toBe(1);
    expect(bg2.alpha).toBe(0);
    expect(bg2.animations).toHaveLength(0);
  });
});
