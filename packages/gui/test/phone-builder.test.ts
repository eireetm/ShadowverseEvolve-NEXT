import { describe, expect, it } from "vitest";
import { DECK_FIT, fitCards, POOL_FIT, scrollToShow } from "../src/decks/phone/layout";

// The phone's deck builder: how many cards fit side by side, and what a list scrolls to (src/decks/phone/layout.ts).
describe("cards side by side", () => {
  it("fits as many as are wide enough, in whole pixels, with their gaps inside the width", () => {
    for (const fit of [DECK_FIT, POOL_FIT.portrait, POOL_FIT.landscape]) {
      for (let width = 240; width <= 900; width += 7) {
        const { columns, card } = fitCards(width, fit);
        expect(Number.isInteger(card)).toBe(true);
        expect(columns).toBeGreaterThanOrEqual(fit.fewest);
        expect(columns * card + (columns - 1) * fit.gap).toBeLessThanOrEqual(width);
        // One more would be narrower than the least; fewer only where the fewest are forced.
        if (columns > fit.fewest) expect(card).toBeGreaterThanOrEqual(fit.least);
        expect((width - columns * fit.gap) / (columns + 1)).toBeLessThan(fit.least);
      }
    }
  });

  it("shows four pool cards beside each other on usual phones, three on the smallest", () => {
    expect([412, 390, 360].map((screen) => fitCards(screen - 20, POOL_FIT.portrait).columns)).toEqual([4, 4, 4]);
    expect(fitCards(320 - 20, POOL_FIT.portrait).columns).toBe(3);
  });

  it("keeps a width for the cards before the list has one", () => {
    expect(fitCards(0, DECK_FIT)).toEqual({ columns: 7, card: 1 });
  });
});

describe("scrolling to a card", () => {
  const list = { height: 200, scrolled: 100 };
  it("stays when the card shows whole", () => {
    expect(scrollToShow(list, { top: 110, height: 70 })).toBe(100);
  });
  it("moves just enough, up or down", () => {
    expect(scrollToShow(list, { top: 60, height: 70 }, 4)).toBe(56);
    expect(scrollToShow(list, { top: 280, height: 70 }, 4)).toBe(154);
    expect(scrollToShow(list, { top: 2, height: 70 }, 4)).toBe(0);
  });
  it("shows the top of a card taller than the list", () => {
    expect(scrollToShow({ height: 50, scrolled: 0 }, { top: 80, height: 120 }, 4)).toBe(76);
  });
});
