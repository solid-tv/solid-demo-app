import { globalBackground } from "../state.js";
import {
  type AnimationSettings,
  type ElementNode,
  type IntrinsicNodeStyleProps
} from "@solidtv/solid";
import { createEffect, onCleanup, onSettled } from "solid-js";
import { createBackgroundController } from "./backgroundTransition.js";

export default function Background() {
  const params = new URLSearchParams(window.location.search);
  const disableBG = params.get("disableBG") === "true";

  let bg1!: ElementNode;
  let bg2!: ElementNode;
  let heroMask!: ElementNode;

  const animationSettings = {
    duration: 550,
    easing: "ease-in-out"
  } satisfies Partial<AnimationSettings>;

  const bgStyles = {
    alpha: 0,
    color: 0xffffffff
  } satisfies IntrinsicNodeStyleProps;

  const controller = createBackgroundController({
    getLayers: () => ({ bg1, bg2, heroMask }),
    animationSettings
  });

  const bgEvents = {
    loaded(node: ElementNode) {
      controller.onLoaded(node);
    },
    failed(node: ElementNode) {
      controller.onFailed(node);
    },
    freed(node: ElementNode) {
      controller.onFreed(node);
    }
  };

  onSettled(() => {
    if (disableBG) {
      heroMask.src = "";
      heroMask.colorLeft = "#000000";
      heroMask.colorRight = "#00000000";
      return;
    }
  });

  onCleanup(() => {
    controller.dispose();
  });

  function changeBackgrounds(img: string | number) {
    if (disableBG) {
      heroMask.src = "";
      heroMask.colorLeft = "#000000";
      heroMask.colorRight = "#00000000";
      return;
    }

    controller.change(img);
  }

  createEffect(
    globalBackground,
    (img: string | number) => {
      changeBackgrounds(img);
    },
    { defer: true }
  );

  return (
    <>
      <view width={1920} height={1080} zIndex={-5}>
        <view
          ref={bg1}
          style={bgStyles}
          zIndex={0}
          textureOptions={{ preload: true }}
          onEvent={bgEvents}
        />
        <view
          ref={bg2}
          style={bgStyles}
          zIndex={0}
          textureOptions={{ preload: true }}
          onEvent={bgEvents}
        />
        <view
          ref={heroMask}
          src="./assets/hero-mask-inverted.png"
          color={0x000000ff}
          width={1920}
          height={1080}
          zIndex={2}
        />
        {/* <view
          ref={heroMask}
          effects={{
            radialGradient: {
              colors: ["#000000FF", "#00000000", 0x000000ff],
              stops: [0, 0.4, 1.0],
              height: 720,
              width: 1920,
              pivot: [0.8, 0],
            },
          }}
        /> */}
      </view>
    </>
  );
}
