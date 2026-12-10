import assert from "node:assert/strict";
import { test } from "node:test";
import type { GalleryItem } from "../lib/keystones";
import { moveTo, relayout, reverseOrder, sortByName } from "../components/admin/ArrangeGrid";
import { vaultRows } from "../components/nfc/plate";

const item = (alt: string, extra: Partial<GalleryItem> = {}): GalleryItem => ({ src: alt, alt, width: 4, height: 3, ...extra });
const names = (items: GalleryItem[]) => items.map((g) => g.alt);
const order = (items: GalleryItem[]) => vaultRows(items).flatMap((r) => (r.wide ? [items[r.index].alt] : r.indices.map((i) => items[i].alt)));

test("moving items puts them at the spot and shifts the rest", () => {
  const items = ["a", "b", "c", "d", "e"].map((n) => item(n));
  assert.deepEqual(names(moveTo(items, ["e"], 0)), ["e", "a", "b", "c", "d"]);
  assert.deepEqual(names(moveTo(items, ["a"], 2)), ["b", "c", "a", "d", "e"]);
  // A selection keeps its own order and moves as a block.
  assert.deepEqual(names(moveTo(items, ["d", "b"], 0)), ["b", "d", "a", "c", "e"]);
  assert.deepEqual(names(moveTo(items, ["a", "b"], 99)), ["c", "d", "e", "a", "b"]);
});

test("members see exactly the order set, full-width items included", () => {
  const items = relayout([item("a"), item("wide", { wide: true }), item("b"), item("c"), item("d")]);
  // Never arranged, a lone item before a full-width one would move it down; arranged rows keep the order.
  assert.deepEqual(order(items), ["a", "wide", "b", "c", "d"]);
  const rows = vaultRows(items);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].wide, true);
});

test("sorting by name puts numbers in order", () => {
  const items = ["IMG_10", "img_2", "IMG_1"].map((n) => item(n));
  assert.deepEqual(names(sortByName(items)), ["IMG_1", "img_2", "IMG_10"]);
  assert.deepEqual(names(sortByName(items, -1)), ["IMG_10", "img_2", "IMG_1"]);
  assert.deepEqual(names(reverseOrder(items)), ["IMG_1", "img_2", "IMG_10"]);
});
