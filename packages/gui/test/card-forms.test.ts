import { createEngine, type CardDefinition } from "@sve/core";
import { ALL_CARDS, ALL_SCRIPTS } from "@sve/core/sets";
import { describe, expect, it } from "vitest";
import { Catalog } from "../src/app/catalog";
import { otherForms } from "../src/game/card/card-forms";

// The card panel's "View evolved" / "View before evolving" (src/game/card/card-forms.ts), worked out from the card list,
// against what the card scripts let each follower evolve into (CR 5.16.1.1.1, 12.2.2): a new follower that evolves into a
// card of another name is listed here until it is in EVOLVES_INTO.

const engine = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const cards = engine.db.all();
const catalog = new Catalog(cards.map((def) => ({ ...def, status: engine.implementationStatus(def.id) })));

/** The evolved cards a follower's evolve abilities reach, as the engine looks for them in the evolve deck. */
function reached(card: CardDefinition): string[] | null {
  const evolves = (engine.scripts[card.id]?.abilities ?? []).flatMap((a) => (a.kind === "activated" && a.evolve ? [a] : []));
  if (evolves.length === 0) return null;
  const fits = (name: string) =>
    evolves.some((a) => (a.evolveInto !== undefined ? a.evolveInto.includes(name) : a.evolveNameIncludes !== undefined ? name.includes(a.evolveNameIncludes) : name === card.name));
  return cards
    .filter((c) => c.evolved && c.type !== "spell" && fits(c.name))
    .map((c) => c.id)
    .sort();
}

describe("a card's other forms", () => {
  it("are, for every follower that can evolve, the evolved cards its evolve abilities reach", () => {
    const wrong: string[] = [];
    let checked = 0;
    for (const card of cards) {
      if (card.evolved) continue;
      const expected = reached(card);
      if (!expected) continue;
      checked++;
      const found = [...otherForms(catalog, card.id)].sort();
      if (found.join() !== expected.join()) wrong.push(`${card.id} ${card.name}: evolves into ${expected.join(", ") || "nothing"}, the panel says ${found.join(", ") || "nothing"}`);
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(700);
  });

  it("lead back: every evolved follower names the card it comes from", () => {
    const lost = cards.filter((c) => c.evolved && c.type !== "spell" && otherForms(catalog, c.id).length === 0).map((c) => `${c.id} ${c.name}`);
    expect(lost).toEqual([]);
    for (const card of cards) for (const form of otherForms(catalog, card.id)) expect(otherForms(catalog, form)).toContain(card.id);
  });

  it("each face of a double-faced card, and none for a spell or a token that shares a name", () => {
    expect(otherForms(catalog, "BP08-002")).toEqual(["BP08-003", "BP08-003_back"]);
    expect(otherForms(catalog, "BP08-003_back")).toEqual(["BP08-002"]);
    expect(otherForms(catalog, "BP03-056")).toEqual(["BP03-057", "BP03-058", "BP04-061", "BP04-062"]);
    // Mimi: a follower (CP04-103) and its evolved card, and a spell token (BP01-T12).
    expect(otherForms(catalog, "CP04-103")).toEqual(["CP04-104"]);
    expect(otherForms(catalog, "CP04-104")).toEqual(["CP04-103"]);
    expect(otherForms(catalog, "BP01-T12")).toEqual([]);
    // An evolved amulet comes from a follower too (BP08-089).
    expect(otherForms(catalog, "BP08-090")).toEqual(["BP08-089"]);
    // Carrot, an evolved spell: no one's form.
    expect(otherForms(catalog, "CP01-085")).toEqual([]);
  });
});
