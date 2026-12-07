import { createEffect, createSignal, For, onSettled, untrack } from "solid-js";
import { type ElementNode } from "@solidtv/solid";
import { Column, Row } from "@solidtv/solid/primitives";
import styles from "./gridStyles";
import { setGlobalBackground } from "../state";
import { createInfiniteItems } from "@solidtv/solid/primitives";

interface ProductsResponse {
  limit: number;
  products: any[]; // You can replace 'any' with the actual type of your products
  skip: number;
  total: number;
}

interface Product {
  brand: string;
  category: string;
  description: string;
  discountPercentage: number;
  id: number;
  images: string[];
  price: number;
  rating: number;
  stock: number;
  thumbnail: string;
  title: string;
}

function ProductRow(props) {
  return (
    <view
      y={props.y}
      autofocus={props.autofocus}
      style={styles.ProductRow}
      forwardStates
    >
      <text style={styles.ProductText}>{props.item.id}</text>
      <text style={styles.ProductText}>{props.item.title}</text>
      <text style={styles.ProductText}>{props.item.price}</text>
    </view>
  );
}

const Grid = () => {
  let totalProducts = 100;
  // ownedWrite: set from onSelectedChanged, which SolidTV's focus manager runs
  // inside its owner; Solid 2.0 rejects such a write otherwise.
  const [columnY, setcolumnY] = createSignal(0, { ownedWrite: true });
  const [rowIndex, setRowIndex] = createSignal(0, { ownedWrite: true });
  const [items, setItems] = createSignal<Product[]>([]);
  const [products, { setPage }] = createInfiniteItems<Product>((page) => {
    return fetch(`https://dummyjson.com/products?limit=20&skip=${20 * page}`)
      .then((res) => res.json())
      .then((data: ProductsResponse) => {
        totalProducts = data.total;
        return data.products;
      });
  });

  const EXTRA = 8;
  // When rowIndex changes we create a sub array for the UI
  createEffect(
    () => [products(), rowIndex()] as const,
    ([products, index]) => {
      // Not tracked: only the two above run this again.
      if (untrack(items).length - EXTRA > index) return;

      setItems(products.slice(0, index + EXTRA));
      if (index > products.length - 5) {
        // Load more products
        setPage((p) => p + 1);
      }
    },
    { defer: true }
  );

  onSettled(() => {
    setGlobalBackground("#000000");
  });

  function changeRow(selectedIndex, elm, active, lastSelectedIndex) {
    setcolumnY((active.y || 0) * -1 + 50);
    setRowIndex(selectedIndex);
  }

  return (
    <view clipping style={styles.itemsContainer}>
      <Column plinko y={columnY()} scroll="none" onSelectedChanged={changeRow}>
        <For each={items()} keyed={false}>
          {(item, i) => (
            <ProductRow y={i * 50} item={item()} autofocus={i === 0} />
          )}
        </For>
      </Column>
    </view>
  );
};

export default Grid;
