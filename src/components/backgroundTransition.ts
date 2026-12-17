import type { AnimationSettings, ElementNode } from "@solidtv/solid";

export interface BackgroundAnimation {
  start(): BackgroundAnimation;
  stop(): BackgroundAnimation;
  waitUntilStopped(): Promise<void>;
}

export interface BackgroundLayer {
  alpha?: number;
  color?: number | string;
  zIndex?: number;
  src: string | Blob | null | undefined;
  lng?: object;
  animate(
    props: Partial<{ alpha: number }>,
    settings?: Partial<AnimationSettings>
  ): BackgroundAnimation;
}

interface LngImageInfo {
  imageState?: "none" | "loading" | "loaded" | "failed";
  imageLoading?: boolean;
}

function getLngImageInfo(lng: object | undefined): LngImageInfo | undefined {
  return lng as LngImageInfo | undefined;
}

export interface BackgroundMask {
  alpha?: number;
  animate(
    props: Partial<{ alpha: number }>,
    settings?: Partial<AnimationSettings>
  ): BackgroundAnimation;
}

export interface BackgroundControllerOptions {
  getLayers: () => {
    bg1: BackgroundLayer;
    bg2: BackgroundLayer;
    heroMask: BackgroundMask;
  };
  animationSettings: Partial<AnimationSettings>;
}

/**
 * Coordinates cross-fading between two background layers (`bg1` and `bg2`).
 *
 * New images load into the hidden staging layer (`alpha = 0`) while the
 * currently displayed layer stays visible. The cross-fade only starts once
 * the staging layer's image has finished loading, so a slow network never
 * reveals a stale image on the staging layer or pops the new image in after
 * the fade has already started.
 */
export function createBackgroundController(options: BackgroundControllerOptions) {
  let activeBg: BackgroundLayer | undefined;
  let displayedBg: string | number | undefined;
  let requestId = 0;

  let pendingBg: BackgroundLayer | undefined;
  let pendingSrc: string | undefined;
  let pendingRequestId = 0;

  let activeAnim: BackgroundAnimation | undefined;
  let heroMaskAnim: BackgroundAnimation | undefined;
  let layerToHideAfterFade: BackgroundLayer | undefined;

  const loadedSrc = new WeakMap<BackgroundLayer, string>();

  function isImageLoaded(node: BackgroundLayer, src: string): boolean {
    if (node.src !== src) return false;
    const lngNode = getLngImageInfo(node.lng);
    if (lngNode && "imageState" in lngNode && lngNode.imageState !== undefined) {
      return lngNode.imageState === "loaded";
    }
    if (lngNode && "imageLoading" in lngNode && lngNode.imageLoading !== undefined) {
      return !lngNode.imageLoading && loadedSrc.get(node) === src;
    }
    return loadedSrc.get(node) === src;
  }

  function isImageFailed(node: BackgroundLayer, src: string): boolean {
    if (node.src !== src) return false;
    return getLngImageInfo(node.lng)?.imageState === "failed";
  }

  function clearPending() {
    pendingBg = undefined;
    pendingSrc = undefined;
    pendingRequestId = 0;
  }

  function stopAnimations() {
    activeAnim?.stop();
    activeAnim = undefined;
    heroMaskAnim?.stop();
    heroMaskAnim = undefined;
    layerToHideAfterFade = undefined;
  }

  function transitionTo(target: BackgroundLayer, img: string, id: number) {
    if (id !== requestId) return;

    const { heroMask } = options.getLayers();
    const prevBg = activeBg;

    clearPending();

    if (!prevBg) {
      // Initial image: show immediately once loaded so startup is not delayed.
      target.zIndex = 1;
      target.alpha = 1;
      heroMask.alpha = 1;
      activeBg = target;
      displayedBg = img;
      return;
    }

    // Place the newly loaded layer above the current one and fade it in so
    // the combined opacity stays at 100% throughout the cross-fade.
    prevBg.zIndex = 0;
    target.zIndex = 1;
    target.alpha = 0;

    heroMaskAnim?.stop();
    if ((heroMask.alpha ?? 1) < 1) {
      heroMaskAnim = heroMask.animate({ alpha: 1 }, options.animationSettings).start();
    } else {
      heroMask.alpha = 1;
      heroMaskAnim = undefined;
    }

    activeBg = target;
    displayedBg = img;
    layerToHideAfterFade = prevBg;

    const anim = target.animate({ alpha: 1 }, options.animationSettings).start();
    activeAnim = anim;
    void anim.waitUntilStopped().then(() => {
      if (activeAnim !== anim) return;
      activeAnim = undefined;
      if (layerToHideAfterFade) {
        layerToHideAfterFade.alpha = 0;
        layerToHideAfterFade = undefined;
      }
    });
  }

  function loadIntoStaging(img: string, id: number) {
    if (id !== requestId) return;

    const { bg1, bg2 } = options.getLayers();
    const target = activeBg === bg1 ? bg2 : bg1;

    target.color = 0xffffffff;
    target.zIndex = 0;
    target.alpha = 0;

    const wasSameSrc = target.src === img;
    if (wasSameSrc) {
      if (isImageLoaded(target, img)) {
        transitionTo(target, img, id);
        return;
      }
      if (isImageFailed(target, img)) {
        clearPending();
        return;
      }
      // Same src is already in-flight loading; wait for its loaded event.
      pendingBg = target;
      pendingSrc = img;
      pendingRequestId = id;
      return;
    }

    loadedSrc.delete(target);
    pendingBg = target;
    pendingSrc = img;
    pendingRequestId = id;
    target.src = img;
  }

  function change(img: string | number) {
    if (img === "") return;

    const { bg1, bg2, heroMask } = options.getLayers();

    if (typeof img !== "string") {
      requestId++;
      clearPending();
      stopAnimations();
      loadedSrc.delete(bg1);
      bg1.color = img;
      bg1.src = "";
      bg1.zIndex = 1;
      bg1.alpha = 1;
      bg2.zIndex = 0;
      bg2.alpha = 0;
      heroMask.alpha = 0;
      activeBg = bg1;
      displayedBg = img;
      return;
    }

    if (img === displayedBg) {
      // Already showing this image; cancel any superseded pending load.
      requestId++;
      clearPending();
      return;
    }

    const id = ++requestId;
    clearPending();

    // If a fade-in is currently running, the staging layer is still visible
    // underneath it until that fade finishes. Wait for the fade to complete
    // (and hide the staging layer) before swapping its src.
    if (activeAnim && layerToHideAfterFade) {
      const waitingAnim = activeAnim;
      void waitingAnim.waitUntilStopped().then(() => {
        if (id !== requestId) return;
        loadIntoStaging(img, id);
      });
      return;
    }

    loadIntoStaging(img, id);
  }

  function onLoaded(node: BackgroundLayer) {
    const lngNode = getLngImageInfo(node.lng);
    const isStale =
      (lngNode &&
        "imageState" in lngNode &&
        lngNode.imageState !== undefined &&
        lngNode.imageState !== "loaded") ||
      lngNode?.imageLoading === true;
    if (isStale) return;

    if (typeof node.src === "string" && node.src) {
      loadedSrc.set(node, node.src);
    }
    if (
      node !== pendingBg ||
      pendingRequestId !== requestId ||
      pendingSrc === undefined
    ) {
      return;
    }
    if (node.src !== pendingSrc) {
      return;
    }
    transitionTo(node, pendingSrc, pendingRequestId);
  }

  function onFailed(node: BackgroundLayer) {
    loadedSrc.delete(node);
    if (node === pendingBg && pendingRequestId === requestId) {
      clearPending();
    }
  }

  function onFreed(node: BackgroundLayer) {
    loadedSrc.delete(node);
  }

  function dispose() {
    requestId++;
    clearPending();
    stopAnimations();
  }

  return {
    change,
    onLoaded,
    onFailed,
    onFreed,
    dispose
  };
}

export type ElementBackgroundLayer = ElementNode;
