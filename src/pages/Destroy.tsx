import { createEffect, createSignal, Show, onSettled } from "solid-js";

import { Hero } from "../components";
import { setGlobalBackground } from "../state";

type hero = {
  backdrop: string;
  src: string;
  title: string;
  overview: string;
};

const Destroy = (props) => {
  const [heroContent, setHeroContent] = createSignal<hero>();
  // ownedWrite: set from key handlers, which SolidTV's focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [heroIndex, setHeroIndex] = createSignal(0, { ownedWrite: true });

  onSettled(() => {
    setGlobalBackground("#333");
  });

  createEffect(
    () => [props.data.heroRow.items(), heroIndex()] as const,
    ([heros, index]) => {
      if (heros) setHeroContent(heros[index]);
      // preload next image
      if (heros && index < heros.length - 1) {
        const img = new Image();
        img.crossOrigin = "anonymous"; // Enable CORS
        img.src = heros[index + 1].backdrop;
      }
    }
  );

  function onDown() {
    if (heroIndex() >= 19) return false;
    setHeroIndex((p) => p + 1);
  }

  function onUp() {
    if (heroIndex() === 0) return false;
    setHeroIndex((p) => p - 1);
    return true;
  }

  function animateOut(node) {
    return node
      .animate({ y: 200, alpha: 0 }, { duration: 500, easing: "ease-in-out" })
      .start()
      .waitUntilStopped();
  }

  function animateIn(node) {
    node.alpha = 0;
    node.y = -100;
    return node
      .animate({ y: 0, alpha: 1 }, { duration: 500, easing: "ease-in-out" })
      .start()
      .waitUntilStopped();
  }

  return (
    <view x={300} y={200} onDown={onDown} onUp={onUp}>
      {/* The keyed attribue makes Solid destroy the old content and create a new copy allowing for the animation */}
      <view
        src={"assets/up.svg"}
        width={350}
        height={200}
        x={450}
        y={-200}
        rotation={Math.PI}
      />
      <Show when={heroContent()} keyed>
        <Hero
          id="Hero"
          autofocus
          onDestroy={animateOut}
          onCreate={animateIn}
          item={heroContent()!}
          title={heroContent()!.title}
        />
      </Show>
    </view>
  );
};

export default Destroy;
