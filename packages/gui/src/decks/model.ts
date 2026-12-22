// Editing a deck in the deck builder (pure functions: tested in Node). A deck is a DeckFile: printing -> copies, per
// section. The builder sets no limits for now (no class, copy or size checks): the engine checks decks when a game starts
// with deck restrictions on (CR 6.1).
import type { CardDefinition } from "@sve/core";
import type { DeckFile } from "./format";

export type DeckSection = "main" | "evolve";

/** Where a card goes: evolved cards, advanced cards and evolve spells into the evolve deck (CR 6.1.1.3), the rest main. */
export function sectionOf(def: Pick<CardDefinition, "evolved" | "advanced">): DeckSection {
  return def.evolved || def.advanced ? "evolve" : "main";
}

/** Cards that can go into a deck: not leaders, not tokens (CR 9.1.2: they are created, never in a deck), not back faces. */
export function isDeckCard(def: Pick<CardDefinition, "type" | "token" | "frontFace">): boolean {
  return def.type !== "leader" && !def.token && def.frontFace === undefined;
}

/** One more copy; a new card goes after the others, a copy next to its own (the section keeps the order cards came in). */
export function addCard(deck: DeckFile, section: DeckSection, printing: string): DeckFile {
  const cards = { ...deck[section] };
  cards[printing] = (cards[printing] ?? 0) + 1;
  return { ...deck, [section]: cards };
}

/** Takes back a removal: one more copy; a card the section has no more of goes to the place it had (`at`, counted in cards). */
export function putCardBack(deck: DeckFile, section: DeckSection, printing: string, at: number): DeckFile {
  if ((deck[section][printing] ?? 0) > 0) return addCard(deck, section, printing);
  const cards = Object.entries(deck[section]);
  cards.splice(at, 0, [printing, 1]);
  return { ...deck, [section]: Object.fromEntries(cards) };
}

/** One copy fewer (the entry goes when none is left). */
export function removeCard(deck: DeckFile, section: DeckSection, printing: string): DeckFile {
  const n = deck[section][printing] ?? 0;
  if (n === 0) return deck;
  const cards = { ...deck[section] };
  if (n === 1) delete cards[printing];
  else cards[printing] = n - 1;
  return { ...deck, [section]: cards };
}

/** Every copy of the section, in order (one entry per card shown). */
export function copiesOf(deck: DeckFile, section: DeckSection): string[] {
  return Object.entries(deck[section]).flatMap(([printing, n]) => Array<string>(n).fill(printing));
}

const TYPE_ORDER: Record<string, number> = { follower: 0, spell: 1, amulet: 2 };

export type DeckOrder = "type" | "cost";

/**
 * The deck sorted like a deck list: by type (followers, spells, amulets), then cost, then number; or by cost, then type.
 * `defOf` gives a printing's definition (unknown printings go last, in their order).
 */
export function sortDeck(deck: DeckFile, defOf: (printing: string) => Pick<CardDefinition, "id" | "type" | "cost"> | undefined, by: DeckOrder = "type"): DeckFile {
  const sorted = (cards: Record<string, number>): Record<string, number> => {
    const key = (printing: string): [number, number, string] => {
      const def = defOf(printing);
      if (!def) return [9, 99, printing];
      const type = TYPE_ORDER[def.type] ?? 3;
      const cost = def.cost ?? 99;
      return by === "type" ? [type, cost, def.id] : [cost, type, def.id];
    };
    const entries = Object.entries(cards).sort(([a], [b]) => {
      const [ta, ca, ia] = key(a);
      const [tb, cb, ib] = key(b);
      return ta - tb || ca - cb || ia.localeCompare(ib) || a.localeCompare(b);
    });
    return Object.fromEntries(entries);
  };
  return { ...deck, main: sorted(deck.main), evolve: sorted(deck.evolve) };
}

/**
 * One more copy, as addCard, except that a card new to a section kept in cost order or in type order goes to its place in
 * that order: on a phone few of the deck's cards show at once, and the last place is far from the cards of its cost.
 */
export function addInOrder(deck: DeckFile, section: DeckSection, printing: string, defOf: Parameters<typeof sortDeck>[1]): DeckFile {
  const next = addCard(deck, section, printing);
  if ((deck[section][printing] ?? 0) > 0) return next;
  const now = Object.keys(deck[section]);
  const order = (["cost", "type"] as const).find((by) => Object.keys(sortDeck(deck, defOf, by)[section]).every((p, i) => p === now[i]));
  return order ? { ...next, [section]: sortDeck(next, defOf, order)[section] } : next;
}

export function clearDeck(deck: DeckFile): DeckFile {
  return { ...deck, main: {}, evolve: {} };
}

/** How many copies of a definition the deck has (any printing of it, both sections). */
export function copiesOfDefinition(deck: DeckFile, printings: readonly string[]): number {
  let n = 0;
  for (const p of printings) n += (deck.main[p] ?? 0) + (deck.evolve[p] ?? 0);
  return n;
}

/**
 * The printing one copy fewer of a card takes out: `printing` if the deck has it, else the last of the card's other printings
 * it has; undefined when it has none.
 */
export function printingToTake(deck: DeckFile, section: DeckSection, printings: readonly string[], printing: string): string | undefined {
  const has = (p: string) => (deck[section][p] ?? 0) > 0;
  return has(printing) ? printing : [...printings].reverse().find(has);
}

/** A file name for a new deck from its name: letters, digits and "-" / "_" / spaces kept, ".json" added. */
export function fileNameFor(name: string): string {
  const base = name
    .trim()
    .replace(/[^\p{L}\p{N} _-]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${base || "deck"}.json`;
}
