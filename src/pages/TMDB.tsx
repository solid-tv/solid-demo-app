import { createEffect, createSignal, untrack } from "solid-js";
import { ElementNode, activeElement } from "@solidtv/solid";
import { LazyRow, LazyColumn, useFocusStack, VirtualRow } from "@solidtv/solid/primitives";
import { Hero, TitleRow, AssetPanel } from "../components";
import styles from "../styles";
import { setGlobalBackground } from "../state";
import ContentBlock from "../components/ContentBlock";
import { debounce } from "@solid-primitives/scheduled";

const TMDB = (props) => {
  const [heroContent, setHeroContent] = createSignal({});
  // ownedWrite: set from key handlers, which SolidTV's focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [openPanel, setOpenPanel] = createSignal(false, { ownedWrite: true });
  const { storeFocus, restoreFocus } = useFocusStack();
  let contentBlock,
    solidLogo,
    firstRun = true;

  const delayedBackgrounds = debounce(setGlobalBackground, 800);
  const delayedHero = debounce((content: {}) => setHeroContent(content || {}), 600);

  createEffect(
    activeElement,
    (elm) => {
      if (!elm) return;
      const item = elm.item || ({} as any);

      if (firstRun) {
        item.backdrop && setGlobalBackground(item.backdrop);
        item.heroContent && setHeroContent(item.heroContent);
        firstRun = false;
      } else {
        item.backdrop && delayedBackgrounds(item.backdrop);
        item.heroContent && delayedHero(item.heroContent);
      }
    },
    { defer: true }
  );

  function onRowChanged(this: ElementNode, selectedIndex, column, row, lastIndex) {
    if (selectedIndex === lastIndex) return;

    const values = selectedIndex === 0 ? { y: 300, alpha: 1 } : { y: 200, alpha: 0 };
    contentBlock.animate(values, { duration: 300, easing: "ease-in-out" }).start();

    const values2 = selectedIndex === 0 ? { y: 80, alpha: 1 } : { y: 0, alpha: 0 };
    solidLogo.animate(values2, { duration: 300, easing: "ease-in-out" }).start();
  }

  return (
    <view forwardFocus={2} autofocus>
      <view ref={solidLogo} width={300} height={150} x={162} y={80} zIndex={105}>
        <text x={80} fontSize={28} color={0xf6f6f699}>
          Built With:
        </text>
        <view y={32} src="./assets/solidWord.png" width={280} height={52} />

        <view x={0} y={110} src="./assets/tmdb.png" width={80} height={41} />
        <text x={90} y={110} contain="width" width={160} fontSize={12} color={0xf6f6f699}>
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </text>
      </view>

      <ContentBlock ref={contentBlock} y={300} x={162} content={heroContent()} />
      <LazyColumn
        y={500}
        upCount={3}
        each={props.data.rows}
        id="BrowseColumn"
        onSelectedChanged={onRowChanged}
        onEnter={() => setOpenPanel(true)}
        autofocus={props.data.rows[0].items()}
        gap={40}
        throttleInput={250}
        width={1760}
        style={styles.Column}
      >
        {(row) =>
          // Read once: the rows are a fixed list, so a row's type never
          // changes. untrack marks that as deliberate (a list callback is not
          // a tracking scope in Solid 2.0).
          untrack(row).type === "Hero" ? (
            <LazyRow
              gap={80}
              upCount={2}
              bufferSize={1}
              scroll="center"
              centerScroll
              each={row().items()}
              y={50}
              height={row().height}
            >
              {(item) => <Hero item={item()} />}
            </LazyRow>
          ) : (
            <TitleRow row={row()} title={row().title} height={row().height} items={row().items()} />
          )
        }
      </LazyColumn>
      <AssetPanel
        onFocus={storeFocus}
        close={() => {
          setOpenPanel(false);
          restoreFocus();
          return true;
        }}
        open={openPanel()}
        item={heroContent()}
      />
    </view>
  );
};

export default TMDB;
