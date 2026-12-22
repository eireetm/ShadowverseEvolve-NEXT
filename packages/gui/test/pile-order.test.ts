import type { CardView, HiddenCardView } from "@sve/core";
import { beforeEach, describe, expect, it } from "vitest";
import type { GameUpdate } from "../src/engine/protocol";
import { nearestPlace } from "../src/game/board/pile-drag";
import { forgetGone, isArrangedZone, listedAsShown, pileOrder, setPileOrder, type ArrangedZone } from "../src/game/board/pile-order";
import { arranged } from "../src/game/hand-order";

// The order this screen shows a cemetery's and a banished zone's cards in, once a person moved them (game/board/pile-order.ts);
// the dragging itself is tested in the browser (tests/e2e/zone-order.spec.ts).

type Piles = Partial<Record<ArrangedZone, string>>;

/** A position whose piles hold these cards ("abc": a, b and c, the last on top). */
function table(mine: Piles, theirs: Piles = {}, more: Partial<GameUpdate> = {}): GameUpdate {
  const cards = (ids = "") => [...ids].map((id) => ({ id, hidden: false, def: "X" }) as unknown as CardView);
  const side = (id: 0 | 1, piles: Piles) => ({ id, cemetery: cards(piles.cemetery), banished: cards(piles.banished) });
  return { seed: "piles", watch: null, view: { players: [side(0, mine), side(1, theirs)] }, ...more } as unknown as GameUpdate;
}

/** A pile as this screen shows it. */
const shown = (update: GameUpdate, player: 0 | 1 = 0, zone: ArrangedZone = "cemetery") =>
  arranged<CardView | HiddenCardView>(update.view.players[player][zone], pileOrder(update, player, zone))
    .map((card) => card.id)
    .join("");

const put = (update: GameUpdate, order: string, player: 0 | 1 = 0, zone: ArrangedZone = "cemetery") => setPileOrder(update, player, zone, [...order]);

let games = 0;
/** Each test plays a game of its own (the orders of the last one are kept). */
let seed = "";
beforeEach(() => {
  seed = `piles-${++games}`;
});

describe("the order a pile is shown in", () => {
  it("only the zones whose order the rules don't track (CR 4.9.2, 4.10.2)", () => {
    expect(["cemetery", "banished"].every((zone) => isArrangedZone(zone as ArrangedZone))).toBe(true);
    for (const zone of ["evolveDeck", "leader", "hand", "ex", "field"] as const) expect(isArrangedZone(zone)).toBe(false);
  });

  it("each pile of each player has its own; the game's own list stays as it is", () => {
    const update = table({ cemetery: "abcd", banished: "xyz" }, { cemetery: "efg" }, { seed });
    put(update, "cadb");
    put(update, "zxy", 0, "banished");
    expect([shown(update), shown(update, 0, "banished"), shown(update, 1), shown(update, 1, "banished")]).toEqual(["cadb", "zxy", "efg", ""]);
    expect(update.view.players[0].cemetery.map((card) => card.id).join("")).toBe("abcd");
  });

  it("a card put there later comes last, on top; the others keep their places when one leaves", () => {
    put(table({ cemetery: "abc" }, {}, { seed }), "cab");
    expect(shown(table({ cemetery: "abcd" }, {}, { seed }))).toBe("cabd");
    expect(shown(table({ cemetery: "bcde" }, {}, { seed }))).toBe("cbde");
  });

  it("answers taken back: a number the game gives again is another card, which comes last", () => {
    put(table({ cemetery: "abcd" }, { cemetery: "xy" }, { seed }), "dcab");
    put(table({ cemetery: "abcd" }, { cemetery: "xy" }, { seed }), "yx", 1);
    // Taken back to before "d" was put there ...
    const back = table({ cemetery: "abc" }, { cemetery: "xy" }, { seed, logReset: true });
    forgetGone(back);
    expect([shown(back), shown(back, 1)]).toEqual(["cab", "yx"]);
    // ... then another card gets its number.
    expect(shown(table({ cemetery: "abcd" }, { cemetery: "xy" }, { seed }))).toBe("cabd");
  });

  it("another game, and a replay being watched, start as the game has their piles", () => {
    const played = table({ cemetery: "abc" }, {}, { seed });
    put(played, "cba");
    const watched = table({ cemetery: "abc" }, {}, { seed, watch: {} as GameUpdate["watch"] });
    const other = table({ cemetery: "abc" }, {}, { seed: `${seed}-next` });
    expect([shown(played), shown(watched), shown(other)]).toEqual(["cba", "abc", "abc"]);
    // (Another game begins: nothing of this one is taken for its own.)
    forgetGone(other);
    put(other, "bca");
    expect([shown(played), shown(other)]).toEqual(["abc", "bca"]);
  });
});

describe("cards to choose from", () => {
  it("those of an arranged pile take their places in its order; the others stay where they are", () => {
    const update = table({ cemetery: "abcd", banished: "xy" }, { cemetery: "ef" }, { seed });
    expect(listedAsShown([..."1abd2"], update).join("")).toBe("1abd2");
    put(update, "dcba");
    expect(listedAsShown([..."1abd2ef"], update).join("")).toBe("1dba2ef");
    expect(listedAsShown([..."a1b2d"], update).join("")).toBe("d1b2a");
    put(update, "fe", 1);
    put(update, "yx", 0, "banished");
    expect(listedAsShown([..."exafby"], update).join("")).toBe("fybeax");
  });
});

describe("where a card dragged among a pile's goes", () => {
  // Two rows: three cards, then two; 100 apart.
  const places = [0, 1, 2, 3, 4].map((i) => ({ x: (i % 3) * 100, y: Math.floor(i / 3) * 150 }));
  it("the nearest row, then the nearest place of it", () => {
    expect(nearestPlace({ x: 10, y: 20 }, places)).toBe(0);
    expect(nearestPlace({ x: 140, y: -60 }, places)).toBe(1);
    expect(nearestPlace({ x: 160, y: 70 }, places)).toBe(2);
    expect(nearestPlace({ x: 60, y: 90 }, places)).toBe(4);
  });
  it("past the end of a short last row: the last place", () => {
    expect(nearestPlace({ x: 200, y: 140 }, places)).toBe(4);
    expect(nearestPlace({ x: 900, y: 900 }, places)).toBe(4);
  });
});
