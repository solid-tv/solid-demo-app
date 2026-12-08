import * as s from "solid-js";
import * as lng from "@solidtv/solid";
import {setGlobalBackground} from "../state";

function fadeIn(el: lng.ElementNode) {
  el.alpha = 0;
  el
    .animate({alpha: 1}, {duration: 250, easing: 'ease-in-out'})
    .start();
}
function fadeOut(el: lng.ElementNode) {
  return el
    .animate({alpha: 0}, {duration: 250, easing: 'ease-in-out'})
    .start()
    .waitUntilStopped();
}

export default function SuspensePage() {

  setGlobalBackground("#000000")

  let lastCount = 0;

  // Solid 2.0 has no createResource: an async memo suspends the Loading
  // boundary above its reader. Bumping `version` (from the onEnter key
  // handler, hence ownedWrite) refetches, and `on` puts the boundary back on
  // its fallback while it does.
  const [version, setVersion] = s.createSignal(0, { ownedWrite: true });
  const data = s.createMemo(async () => {
    version();
    await new Promise(r => setTimeout(r, 1600));
    return ++lastCount
  })

  // Count will persist even after refetch. A ref callback has no owner in
  // Solid 2.0, so what it set up lives here.
  let elm: lng.ElementNode | undefined;
  const [count, setCount] = s.createSignal(0);

  s.onSettled(() => {
    const interval = setInterval(() => {
      setCount(prev => prev + 1);
    }, 200);

    return () => {
      clearInterval(interval)
      elm?.destroy();
    };
  });

  s.createEffect(count, (c) => {
    console.log("count", c);
  })

  return <>
    <view forwardFocus={0}>
      <s.Loading on={version()} fallback={<>
        <view
          onCreate={fadeIn}
          onDestroy={fadeOut}
          display="flex"
          center
        >
          <text>Loading...</text>
        </view>
      </>}>
        <view
          autofocus
          preserve
          onCreate={fadeIn}
          onRender={fadeIn}
          onRemove={fadeOut}
          onEnter={() => {setVersion(v => v + 1)}}
          display="flex"
          center
          ref={(e) => { elm = e; }}
        >
          <text>Hello World{'!'.repeat(data() ?? 0)} (Press Enter to refetch)</text>
        </view>
      </s.Loading>
    </view>
  </>
};
