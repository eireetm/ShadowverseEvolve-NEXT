import { describe, expect, it } from "vitest";
import { createEngine, defaultAnswer, script, type CardDefinition, type CardScript } from "../../src";
import { ALL_CARDS, ALL_SCRIPTS } from "../../src/sets";
import { drive, testAmulet, testSpell, type Driver, type DriveSpec } from "../../src/testing";
import { TEST_CARDS, TEST_SCRIPTS } from "../helpers";

// CR 10.7.7, 10.6.2.8.2.1 — a pending automatic ability is played and resolves although its card has left the field since. How that
// card came onto the field ("put onto the field from [zone]", 5.5.3) has happened all the same: a Fanfare that asks does the same
// whether the card is still there or not. "This follower's attack" is the last one it had there (10.11.1). (GameState.departed; the
// counts of "[N] times per turn": per-turn-limits.test.ts.)
const { atStartOfOpponentsMainPhase, defineCard, spell } = script;
const CARDS: CardDefinition[] = [
  testAmulet("PIT", 1), // once per turn, when a follower enters your field, evolves or attacks, put it into the cemetery
  testAmulet("NIGHTFALL", 1), // at the start of each opponent's main phase, put your followers into the cemetery
  testSpell("RAISE", 0), // put a card from your cemetery onto your field
];
const SCRIPTS: Record<string, CardScript> = {
  PIT: defineCard({
    abilities: [
      {
        kind: "automatic",
        timing: "other",
        oncePerTurn: true,
        trigger: (e, me, g) => {
          const card = e.type === "evolved" ? e.card : e.type === "attackDeclared" ? e.attacker : e.type === "cardsMoved" ? (e.moves.find((m) => m.to.zone === "field")?.newCard ?? null) : null;
          return card !== null && g.card(card)?.controller === me.controller && [{ card }];
        },
        *resolve(fx) {
          yield* fx.bury([fx.data!.card!]);
        },
      },
    ],
  }),
  NIGHTFALL: defineCard({ abilities: [atStartOfOpponentsMainPhase({ *resolve(fx) { yield* fx.bury(fx.game.followers(fx.controller)); } })] }),
  RAISE: defineCard({
    abilities: [spell({ targets: [{ count: 1, candidates: (g, c) => g.cards(c, "cemetery") }], *resolve(fx) { yield* fx.putOntoField(fx.targets[0]!); } })],
  }),
};
const E = createEngine({ cards: [...ALL_CARDS, ...TEST_CARDS, ...CARDS], scripts: { ...ALL_SCRIPTS, ...TEST_SCRIPTS, ...SCRIPTS } });
const d = (spec: DriveSpec) => drive(E, spec);

/** Answers what comes up until it is `until` (default: the main phase); an optional cost is paid, an enemy V5 is what is selected. */
const go = (t: Driver, until = "mainPhase"): Driver => {
  while (t.decision && t.decision.type !== until && t.decision.type !== "mainPhase") {
    const x = t.decision;
    if (x.type === "confirm") t.yes();
    else if (x.type === "selectCards" && x.candidates.includes(t.ids("opp:V5")[0]!)) t.pick("opp:V5");
    else t.answer(defaultAnswer(x));
  }
  return t;
};
const defenseOfV5 = (t: Driver) => go(t).stats("opp:V5")[1];
const playPoints = (t: Driver) => go(t).pp();
/** The most options of its "choose" (CR 5.18), or null without one. */
const options = (t: Driver) => (go(t, "choose").decision?.type === "choose" ? (t.decision as { max: number }).max : null);

const V5 = { field: ["V5"] };
const CASES: { def: string; from: string; spec: DriveSpec; enter?: (t: Driver) => Driver; result: (t: Driver) => unknown; expected: unknown }[] = [
  // "If this wasn't put onto the field from hand": it was.
  { def: "BP07-012", from: "hand", spec: { me: { hand: ["BP07-012"] }, opp: V5 }, result: defenseOfV5, expected: 4 },
  { def: "BP07-093", from: "hand", spec: { me: { hand: ["BP07-093"] }, opp: V5 }, result: defenseOfV5, expected: 5 },
  { def: "BP15-053", from: "hand", spec: { me: { hand: ["BP15-053"], cemetery: ["BP05-035"], playPoints: 7 } }, result: (t) => go(t).canPlay("BP05-035@ex"), expected: false },
  { def: "BP17-022", from: "hand", spec: { me: { hand: ["BP17-022"] }, opp: V5 }, result: defenseOfV5, expected: 4 },
  { def: "CP04-075", from: "hand", spec: { me: { hand: ["CP04-075"], playPoints: 4, universe: "princessConnect" }, opp: V5 }, result: playPoints, expected: 0 },
  { def: "CP04-081", from: "hand", spec: { me: { hand: ["CP04-081"] }, opp: V5 }, result: defenseOfV5, expected: 5 },
  { def: "SP01-045", from: "hand", spec: { me: { hand: ["SP01-045"], deck: ["V1"] }, opp: { field: ["V1"] } }, result: (t) => go(t).ex("opp"), expected: [] },
  // ... and from the EX area it wasn't; "if this was played from the EX area": it was.
  { def: "BP19-099", from: "EX area", spec: { me: { ex: ["BP19-099"] } }, result: options, expected: 1 },
  { def: "BP10-062", from: "EX area", spec: { me: { ex: ["BP10-062"], playPoints: 5 } }, result: playPoints, expected: 4 },
  {
    def: "BP15-069",
    from: "EX area",
    spec: { me: { ex: ["BP15-069"], field: ["BP15-075"] } },
    result: (t) => [go(t).stats("BP15-075"), t.keywords("BP15-075")],
    expected: [[4, 5], ["ward", "rush", "assail"]],
  },
  { def: "BP17-065", from: "EX area", spec: { me: { ex: ["BP17-065"], hand: ["BP17-067"], deck: ["V1", "V1"], playPoints: 4 } }, result: playPoints, expected: 3 },
  { def: "BP17-067", from: "EX area", spec: { me: { ex: ["BP17-067"] }, opp: V5 }, result: defenseOfV5, expected: 3 },
  // "If this was put onto the field from the cemetery, choose up to 3 / 2 instead."
  {
    def: "BP07-038",
    from: "cemetery",
    spec: { me: { cemetery: ["BP07-038"], field: ["BP01-T10"], deck: ["V1", "V1"], playPoints: 6 }, opp: V5 },
    enter: (t) => t.activate("BP07-038"),
    result: options,
    expected: 3,
  },
  { def: "BP16-078", from: "cemetery", spec: { me: { cemetery: ["BP16-078"], hand: ["RAISE"], deck: ["V1", "V1"] } }, enter: (t) => t.play("RAISE"), result: options, expected: 2 },
  // "If this card was put onto the field by an Umamusume card's ability, choose up to 2 instead."
  {
    def: "ECP01-006",
    from: "deck by an Umamusume spell",
    spec: { me: { hand: ["ECP01-018"], deck: ["ECP01-006", "CP01-061"], playPoints: 5 }, opp: V5 },
    enter: (t) => t.play("ECP01-018").pick("ECP01-006"),
    result: options,
    expected: 2,
  },
];

describe("a Fanfare played after its card left the field (CR 10.7.7)", () => {
  it.each(CASES)("$def put onto the field from the $from — its Fanfare does the same as with the card still there", ({ def, spec, enter, result, expected }) => {
    const outcome = (first: string) => {
      let t = d({ ...spec, me: { playPoints: 2, ...spec.me, field: ["PIT", ...(spec.me?.field ?? [])] } });
      t = enter ? enter(t) : t.play(def);
      if (t.decision?.type === "selectCards") t.none(); // Ward: not engaged (CR 12.5)
      t.pending(first);
      if (first === "PIT") expect(t.field()).not.toContain(def);
      return result(t);
    };
    expect({ there: outcome(def), gone: outcome("PIT") }).toEqual({ there: expected, gone: expected });
  });

  it.each<{ def: string; what: string; spec: DriveSpec; act: (t: Driver) => Driver; result: (t: Driver) => unknown; expected: unknown }>([
    // "X equals this follower's attack": the last one it had on the field, 1, 3 and 6 (CR 10.11.1).
    { def: "BP01-005", what: "1 damage", spec: { me: { field: ["BP01-004"], evolveDeck: ["BP01-005"] }, opp: V5 }, act: (t) => t.evolve("BP01-004").pending("PIT").choose("2"), result: defenseOfV5, expected: 4 },
    { def: "BP02-015", what: "3 damage", spec: { me: { field: ["BP02-014"], evolveDeck: ["BP02-015"] }, opp: V5 }, act: (t) => t.evolve("BP02-014").pending("PIT"), result: defenseOfV5, expected: 2 },
    {
      def: "BP13-055",
      what: "summons a follower of that cost",
      spec: { me: { field: ["BP13-054"], evolveDeck: ["BP13-055"], cemetery: ["BP13-061"], playPoints: 4 } },
      act: (t) => t.evolve("BP13-054").pending("PIT"),
      result: (t) => go(t).field(),
      expected: ["PIT", "BP13-061"],
    },
    // "+1 attack. Then, if this has at least 5 attack": the +1 does nothing any more (1.3.2), so its last 3 isn't enough, 5 is.
    { def: "BP03-008", what: "no damage with 3 attack", spec: { me: { field: ["BP03-008"] } }, act: (t) => t.attack("BP03-008", "opp:leader").pending("PIT"), result: (t) => go(t).leader("opp"), expected: 20 },
    {
      def: "BP03-008",
      what: "2 damage with 5 attack",
      spec: { me: { field: ["BP03-008"], hand: ["BUFF-SOME", "BUFF-SOME"] } },
      act: (t) => t.play("BUFF-SOME").pick("BP03-008").play("BUFF-SOME").pick("BP03-008").attack("BP03-008", "opp:leader").pending("PIT"),
      result: (t) => go(t).leader("opp"),
      expected: 18,
    },
    // "X equals the amulet's cost", here 1, of an amulet that has left the field.
    { def: "BP02-092", what: "1 damage for the amulet that has left", spec: { me: { hand: ["AMULET"], field: ["BP02-092"] }, opp: V5 }, act: (t) => t.play("AMULET").pending("PIT"), result: defenseOfV5, expected: 4 },
    // "Another Fable follower on your field": yours, whether this card is still there or not.
    { def: "BP03-018", what: "nothing to place a counter on", spec: { me: { hand: ["BP03-018"], field: ["BP03-033"], playPoints: 7 } }, act: (t) => t.play("BP03-018").pending("PIT"), result: (t) => go(t).field(), expected: ["PIT", "BP03-033"] },
    { def: "BP03-022", what: "nothing to place a counter on", spec: { me: { hand: ["BP03-022"], field: ["BP03-033"] } }, act: (t) => t.play("BP03-022").pending("PIT"), result: (t) => go(t).field(), expected: ["PIT", "BP03-033"] },
    { def: "BP03-027", what: "nothing to give Rush", spec: { me: { hand: ["BP03-027"], field: ["BP03-033"], playPoints: 4 } }, act: (t) => t.play("BP03-027").pending("PIT"), result: (t) => go(t).field(), expected: ["PIT", "BP03-033"] },
    { def: "BP03-032", what: "draws a card", spec: { me: { hand: ["BP03-032"], field: ["BP03-033"], deck: ["V1"], playPoints: 3 } }, act: (t) => t.play("BP03-032").pending("PIT"), result: (t) => go(t).hand(), expected: ["V1"] },
    // "With a different name from this card": its name.
    { def: "BP03-020", what: "another Heroic card", spec: { me: { hand: ["BP03-020"], deck: ["BP03-020", "BP03-036"], playPoints: 3 } }, act: (t) => t.play("BP03-020").pending("PIT").pick("BP03-036"), result: (t) => go(t).hand(), expected: ["BP03-036"] },
    {
      def: "BP04-098",
      what: "another Havencraft follower",
      spec: { me: { hand: ["BP04-098"], deck: ["BP04-098", "BP04-110"], playPoints: 7 } },
      act: (t) => t.play("BP04-098").none().pending("PIT").pick("BP04-110"),
      result: (t) => go(t).field(),
      expected: ["PIT", "BP04-110"],
    },
  ])("$def — played after it left: $what", ({ spec, act, result, expected }) => {
    expect(result(act(d({ ...spec, me: { playPoints: 2, ...spec.me, field: ["PIT", ...(spec.me?.field ?? [])] } })))).toEqual(expected);
  });

  it("'if this is reserved' asks what it was on the field last (CR 10.11.1; BP15-102)", () => {
    // The opponent's main phase: NIGHTFALL buries BP15-102 first; its own ability then keeps V5 from attacking if it was reserved.
    const attacks = (engaged: boolean) => {
      const t = d({ me: { field: ["NIGHTFALL", { card: "BP15-102", engaged }] }, opp: { field: ["V5"], deck: ["V1"] } }).end();
      go(t.pending("NIGHTFALL"));
      return [t.field(), t.attackTargets("opp:V5").length];
    };
    expect([attacks(false), attacks(true)]).toEqual([[["NIGHTFALL"], 0], [["NIGHTFALL"], 1]]);
  });

  it("what is known of the cards that left is kept for the turn only", () => {
    const t = d({ me: { field: ["PIT"], hand: ["V1", "KILL"], deck: ["V1", "V1"] }, opp: { field: ["V1"], deck: ["V1", "V1"] } });
    const gone = () => Object.values(go(t).game.state.departed ?? {});
    const onField = { attack: 2, defense: 2, engaged: false };
    expect([t.play("KILL") && gone(), t.play("V1") && gone()]).toEqual([[{ onField }], [{ onField }, { onField, enteredFrom: "hand" }]]);
    expect(go(t.end()).game.state.departed).toBeUndefined();
  });
});
