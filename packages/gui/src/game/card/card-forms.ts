// A card's other forms, for the card panel's "View evolved" and "View before evolving": the evolved cards a follower evolves
// into, and the follower an evolved card is evolved from. Worked out on this side from the card list alone (only what is
// shown: the engine and its worker have no part in it).
import type { Catalog } from "../../app/catalog";
import type { CatalogCard } from "../../engine/protocol";

/**
 * A follower evolves into the evolved card of its own name (CR 5.16.1.1.1) "unless specified otherwise": the followers whose
 * text names other cards, with the evolved cards meant (each face of a double-faced one, CR 4.6.4). A new set's are listed
 * by test/card-forms.test.ts, which reads the card scripts.
 */
const EVOLVES_INTO: Readonly<Record<string, readonly string[]>> = {
  // "... an evolved follower with Lævateinn Dragon in its name": the one of its own name too.
  "BP03-056": ["BP03-057", "BP03-058", "BP04-061", "BP04-062"],
  "BP08-002": ["BP08-003", "BP08-003_back"],
  "BP09-004": ["BP09-005", "BP09-005_back"],
  "BP09-018": ["BP09-019", "BP09-019_back"],
  "BP09-038": ["BP09-039", "BP09-039_back"],
  "BP09-055": ["BP09-056", "BP09-056_back"],
  "BP09-069": ["BP09-070", "BP09-070_back"],
  "BP09-089": ["BP09-090", "BP09-090_back"],
  "CP03-001": ["CP03-002"],
  "CP03-005": ["CP03-006"],
  "CP03-025": ["CP03-026"],
  "CP03-046": ["CP03-047"],
  "CP03-066": ["CP03-067"],
  "CSD03a-001": ["CSD03a-002"],
  "CSD03b-004": ["CSD03b-005"],
};

const NONE: readonly string[] = [];

/** By card list: each card's other forms (made at the first question). */
const known = new WeakMap<Catalog, ReadonlyMap<string, readonly string[]>>();

function formsOf(catalog: Catalog): ReadonlyMap<string, readonly string[]> {
  const evolved = new Map<string, CatalogCard[]>();
  // Evolved spells (Carrot, Drive Point) are no one's form: they are put into the evolve deck and played from it.
  for (const card of catalog.cards) if (card.evolved && card.type !== "spell") evolved.set(card.name, [...(evolved.get(card.name) ?? []), card]);
  const forms = new Map<string, string[]>();
  const pair = (from: string, to: string) => {
    forms.set(from, [...(forms.get(from) ?? []), to]);
    forms.set(to, [...(forms.get(to) ?? []), from]);
  };
  for (const card of catalog.cards) {
    if (card.evolved || card.type !== "follower") continue;
    const into = EVOLVES_INTO[card.id] ?? evolved.get(card.name)?.map((c) => c.id) ?? NONE;
    for (const id of into) if (catalog.def(id)) pair(card.id, id);
  }
  return forms;
}

/** The evolved cards a follower evolves into, or the follower an evolved card comes from; none for any other card. */
export function otherForms(catalog: Catalog, id: string): readonly string[] {
  let forms = known.get(catalog);
  if (!forms) known.set(catalog, (forms = formsOf(catalog)));
  return forms.get(id) ?? NONE;
}
