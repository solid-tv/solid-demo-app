import { ElementNode, IntrinsicNodeStyleProps } from "@solidtv/solid";
import { Column, Row } from "@solidtv/solid/primitives";
import { createSignal, onSettled } from "solid-js";
import styles from "../styles";
import { setGlobalBackground } from "../state";

const FlexGrow = () => {
  const RowStyles = {
    display: "flex",
    justifyContent: "flexStart",
    width: 1600,
    height: 110,
    color: "#FFF"
  } satisfies IntrinsicNodeStyleProps;

  const rowTitle = {
    fontSize: 44,
    marginTop: 25,
    marginBottom: -20,
    skipFocus: true
  };

  const red = "#ff0000ff";
  const darkorange = "#ff8c00ff";
  const green = "#00ff00ff";

  function Block(props) {
    const styles = {
      width: props.flexGrow ? 0 : 200, // Allow flexible width if flexGrow exists
      height: 100,
      y: 5
    };

    return <view {...props} style={styles} />;
  }

  // ownedWrite: set from key and focus handlers, which SolidTV's focus manager
  // runs inside its owner; Solid 2.0 rejects such a write otherwise.
  const [columnY, setColumnY] = createSignal(50, { ownedWrite: true });
  function onFocus(this: ElementNode) {
    this.children[this.selected || 0].setFocus();
    setColumnY(150 + (this.y || 0) * -1);
  }

  onSettled(() => {
    setGlobalBackground("#333333");
  });

  const gap = 50;

  return (
    <>
      <Column
        x={160}
        y={columnY()}
        gap={30}
        height={850}
        width={RowStyles.width}
        style={styles.Column}
      >
        <text style={rowTitle}>Flex Start RTL</text>
        <Row gap={gap} direction={"rtl"} style={RowStyles} onFocus={onFocus}>
          <Block flexGrow={1} autofocus color={red} />
          <Block flexGrow={2} color={darkorange} />
          <Block color={green} />
        </Row>

        <text style={rowTitle}>Flex End with Flex Grow</text>
        <Row gap={gap} style={RowStyles} onFocus={onFocus}>
          <Block color={green} />
          <Block flexGrow={1} color={red} />
          <Block flexGrow={2} color={darkorange} />
        </Row>

        <text style={rowTitle}>Space Between with Flex Grow</text>
        <Row
          gap={gap}
          justifyContent={"spaceBetween"}
          style={RowStyles}
          onFocus={onFocus}
        >
          <Block flexGrow={1} color={red} />
          <Block flexGrow={1} flexOrder={-1} color={darkorange} />
          <Block flexGrow={2} color={green} />
        </Row>
      </Column>
    </>
  );
};

export default FlexGrow;
