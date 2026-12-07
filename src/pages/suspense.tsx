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

// Solid 2.0 renamed Suspense to Loading, and createResource is gone: a memo
// that returns a promise takes its place, and a read of it waits under the
// nearest <Loading>.
export default function SuspensePage() {

  setGlobalBackground("#000000")

  let lastCount = 0;

  // ownedWrite: set from onEnter, which the focus manager runs inside its owner.
  const [request, setRequest] = s.createSignal(0, {ownedWrite: true});

  const data = s.createMemo(async () => {
    request();
    await new Promise(r => setTimeout(r, 1600));
    return ++lastCount
  })

  // Count will persist even after refetch
  const [count, setCount] = s.createSignal(0);
  let content: lng.ElementNode | undefined;

  // A ref callback has no owner in Solid 2.0, so what the 1.x page set up in
  // one is set up here, once the page has settled.
  s.onSettled(() => {
    const interval = setInterval(() => {
      setCount(prev => prev + 1);
    }, 200);

    return () => {
      clearInterval(interval)
      // `preserve` keeps the element when it leaves the tree, so it is
      // destroyed by hand when the page goes.
      content?.destroy();
    };
  });

  s.createEffect(count, (value) => {
    console.log("count", value);
  });

  return <>
    <view forwardFocus={0}>
      {/* `on`: a boundary that has shown its content keeps it while the data
          is fetched again, unless what it names here changed. */}
      <s.Loading on={request()} fallback={<>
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
          ref={content}
          onCreate={fadeIn}
          onRender={fadeIn}
          onRemove={fadeOut}
          onEnter={() => {setRequest(r => r + 1)}}
          display="flex"
          center
        >
          <text>Hello World{'!'.repeat(data() ?? 0)} (Press Enter to refetch)</text>
        </view>
      </s.Loading>
    </view>
  </>
};
