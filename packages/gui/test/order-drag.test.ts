import { describe, expect, it } from "vitest";
import { moved, placeFor } from "../src/game/decisions/order-drag";

// Where a card dragged up or down the pile of the decision window goes (src/game/decisions/order-drag.ts); the dragging
// itself is tested in the browser (tests/e2e/mulligan.spec.ts).

describe("dragging a card of the pile", () => {
  it("puts a card at a place; the others keep their order", () => {
    const pile = ["a", "b", "c", "d"];
    expect(moved(pile, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moved(pile, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moved(pile, 1, 1)).toEqual(pile);
    expect(pile).toEqual(["a", "b", "c", "d"]);
  });

  it("takes the nearest place among the others", () => {
    // Three rows of 40, 4 apart: the places' tops are 0, 44, 88 and 132.
    const others = [40, 40, 40];
    expect(placeFor(0, others, 4)).toEqual({ index: 0, top: 0 });
    expect(placeFor(21, others, 4)).toEqual({ index: 0, top: 0 });
    expect(placeFor(23, others, 4)).toEqual({ index: 1, top: 44 });
    expect(placeFor(100, others, 4)).toEqual({ index: 2, top: 88 });
    expect(placeFor(132, others, 4)).toEqual({ index: 3, top: 132 });
    expect(placeFor(500, others, 4)).toEqual({ index: 3, top: 132 });
  });

  it("with rows of different heights (a long name takes two lines)", () => {
    // Tops 0, 84 (after the tall row), 128.
    const others = [80, 40];
    expect(placeFor(41, others, 4)).toEqual({ index: 0, top: 0 });
    expect(placeFor(43, others, 4)).toEqual({ index: 1, top: 84 });
    expect(placeFor(107, others, 4)).toEqual({ index: 2, top: 128 });
  });
});
