import { describe, expect, it } from "vitest";
import { createEngine, defaultAnswer, script, type CardDefinition, type CardScript } from "../../src";
import { ALL_CARDS, ALL_SCRIPTS } from "../../src/sets";
import { drive, testFollower, testSpell, type Driver, type DriveSpec, type FieldCardSpec } from "../../src/testing";
import { TEST_CARDS, TEST_SCRIPTS } from "../helpers";

// CR 10.7.2.2 — "[number of times] per turn": an automatic ability becomes pending at most that number minus the times it has
// already become pending that turn. The ability is the card object's: one that leaves the field together with what it waits for
// still triggers (10.7.4.2), with what it did this turn counted; the card it becomes is a new one (4.1.4).
const { defineCard, spell, whenEnemyFollowerToCemetery } = script;
const CARDS: CardDefinition[] = [
  testFollower("TWICE", 1, 1, 1), // twice per turn, when an enemy follower is put from the field into the cemetery, draw a card
  testSpell("GO", 0), // put a card on either field into the cemetery
  testSpell("ALL-GO", 0), // put all cards on both fields into the cemetery (at the same time)
  testSpell("INTO-EX", 0), // put a card on your field into your EX area
  testSpell("BACK", 0), // return a card on your field to your hand
  testSpell("TAKE", 0), // steal an enemy follower
  testSpell("HURT-GO", 0), // your leader takes 1 damage twice, then put your followers into the cemetery
];
const SCRIPTS: Record<string, CardScript> = {
  TWICE: defineCard({ abilities: [whenEnemyFollowerToCemetery({ timesPerTurn: 2, *resolve(fx) { yield* fx.draw(1); } })] }),
  GO: defineCard({
    abilities: [
      spell({
        targets: [{ count: 1, candidates: (g) => [...g.cards(0, "field"), ...g.cards(1, "field")] }],
        *resolve(fx) { yield* fx.bury(fx.targets[0]!); },
      }),
    ],
  }),
  "ALL-GO": defineCard({ abilities: [spell({ *resolve(fx) { yield* fx.bury([...fx.game.cards(0, "field"), ...fx.game.cards(1, "field")]); } })] }),
  "INTO-EX": defineCard({
    abilities: [spell({ targets: [{ count: 1, candidates: (g, c) => g.cards(c, "field") }], *resolve(fx) { yield* fx.putIntoEx(fx.targets[0]!); } })],
  }),
  BACK: defineCard({
    abilities: [spell({ targets: [{ count: 1, candidates: (g, c) => g.cards(c, "field") }], *resolve(fx) { yield* fx.returnToHand(fx.targets[0]!); } })],
  }),
  TAKE: defineCard({
    abilities: [spell({ targets: [{ count: 1, candidates: (g, c) => g.followers(g.opponent(c)) }], *resolve(fx) { yield* fx.steal(fx.targets[0]![0]!); } })],
  }),
  "HURT-GO": defineCard({
    abilities: [
      spell({
        *resolve(fx) {
          for (let i = 0; i < 2; i++) yield* fx.dealDamage(fx.game.leader(fx.controller), 1);
          yield* fx.bury(fx.game.followers(fx.controller));
        },
      }),
    ],
  }),
};
const E = createEngine({ cards: [...ALL_CARDS, ...TEST_CARDS, ...CARDS], scripts: { ...ALL_SCRIPTS, ...TEST_SCRIPTS, ...SCRIPTS } });
const d = (spec: DriveSpec) => drive(E, spec);
const n = (count: number, id = "V1") => Array<string>(count).fill(id);

/** Answers whatever comes up until the next main phase decision. */
const settle = (t: Driver): Driver => {
  while (t.decision && t.decision.type !== "mainPhase") t.answer(defaultAnswer(t.decision));
  return t;
};
/** How often the abilities of `def` with a limit per turn became pending. */
const triggered = (t: Driver, def: string): number =>
  t.events.filter((e) => {
    if (e.type !== "abilityTriggered" || e.sourceDef !== def) return false;
    const ability = (SCRIPTS[def] ?? ALL_SCRIPTS[def])!.abilities![e.ability]!;
    return ability.kind === "automatic" && (ability.oncePerTurn === true || ability.timesPerTurn !== undefined);
  }).length;

const PUPPET = "BP05-T03";
const STEED = "BP11-T03"; // a Mount card
const NEST = "BP04-078"; // Dragon's Nest
const BAT = "BP01-T15"; // a 1-cost token

/** The cards with such a limit that trigger with what leaves together with them, and something that satisfies their condition. */
const TOGETHER: { def: string; me: (string | FieldCardSpec)[]; leaves: string; opp?: string[]; cemetery?: string[] }[] = [
  { def: "BP01-141", me: ["BP01-141", "AMULET", "AMULET"], leaves: "AMULET" },
  { def: "BP04-108", me: ["BP04-108", "AMULET", "AMULET"], leaves: "AMULET" },
  { def: "BP04-111", me: ["BP04-111", "AMULET", "AMULET"], leaves: "AMULET", opp: ["V5"] },
  { def: "BP08-003", me: [{ card: "BP08-002", evolvedInto: "BP08-003" }, PUPPET, PUPPET], leaves: PUPPET },
  { def: "BP11-002", me: [{ card: "BP11-001", evolvedInto: "BP11-002" }, STEED, STEED], leaves: STEED },
  { def: "BP11-074", me: ["BP11-074", BAT, BAT], leaves: BAT },
  { def: "BP12-088", me: ["BP12-088", "AMULET", "AMULET"], leaves: "AMULET" },
  { def: "BP16-070", me: [{ card: "BP16-069", evolvedInto: "BP16-070" }, NEST, NEST], leaves: NEST },
  { def: "BP19-074", me: ["BP19-074", "BP19-030", "BP19-030"], leaves: "BP19-030", cemetery: n(10) },
  { def: "CP03-081", me: ["CP03-081"], leaves: "opp:V1", opp: ["V1", "V1"] },
];

describe("'[N] times per turn' (CR 10.7.2.2)", () => {
  it("counts for an ability that triggers as its card leaves: the number minus the times it became pending this turn", () => {
    for (const used of [0, 1, 2]) {
      const t = d({ me: { field: ["TWICE"], hand: [...n(used, "GO"), "ALL-GO"], deck: n(6) }, opp: { field: n(5) } });
      for (let i = 0; i < used; i++) settle(t.play("GO").pick("opp:V1"));
      expect(triggered(t, "TWICE")).toBe(used);
      settle(t.play("ALL-GO")); // with 5, 4 or 3 enemy followers
      expect([used, triggered(t, "TWICE"), t.hand().length]).toEqual([used, 2, 2]);
    }
  });

  it.each(TOGETHER)("$def — used this turn, it doesn't trigger again as it leaves together with what it waits for", ({ def, me, leaves, opp, cemetery }) => {
    // The first card of the hand is what a discard takes (defaultAnswer).
    const spec = (spells: string[]): DriveSpec => ({
      me: { field: me, hand: ["V1", "V1", ...spells], deck: n(6), cemetery: cemetery ?? [] },
      opp: { field: opp ?? [], deck: n(3) },
    });
    // Not used yet: it triggers, once, however many leave with it (CR 10.7.4.2; e.g. the rulings of BP08-003 and BP19-074).
    expect(triggered(settle(d(spec(["ALL-GO"])).play("ALL-GO")), def)).toBe(1);
    const t = d(spec(["GO", "ALL-GO"]));
    settle(t.play("GO").pick(leaves));
    expect(triggered(t, def)).toBe(1);
    settle(t.play("ALL-GO"));
    expect(triggered(t, def)).toBe(1);
  });

  it("BP18-004 — Tia put into the EX area herself draws a card (ruling), unless she already did this turn", () => {
    const spec = (hand: string[]): DriveSpec => ({ me: { field: ["BP18-004", "BP02-001"], hand, deck: n(6) } });
    const fresh = settle(d(spec(["INTO-EX"])).play("INTO-EX").pick("BP18-004"));
    expect([triggered(fresh, "BP18-004"), fresh.hand()]).toEqual([1, ["V1"]]);
    const t = d(spec(["INTO-EX", "INTO-EX"]));
    settle(t.play("INTO-EX").pick("BP02-001"));
    settle(t.play("INTO-EX")); // only Tia is left
    expect([triggered(t, "BP18-004"), t.hand(), t.ex()]).toEqual([1, ["V1"], ["BP02-001", "BP18-004"]]);
  });

  it("ECP01-020 — Cheval Grand, twice on each of your turns: not a third time as she and the follower she fights destroy each other", () => {
    const t = d({
      me: { field: ["ECP01-019", "CP01-022"], evolveDeck: ["ECP01-020"], deck: n(6), playPoints: 1 },
      opp: { field: ["V1", { card: "V1", engaged: true }, { card: "BANE", engaged: true }] },
    });
    settle(t.evolve("ECP01-019").pick("opp:V1")); // On Evolve: 2 damage
    settle(t.attack("CP01-022", "opp:V1"));
    expect(triggered(t, "ECP01-020")).toBe(2);
    settle(t.attack("ECP01-019", "opp:BANE"));
    expect([t.field(), t.field("opp"), triggered(t, "ECP01-020"), t.zone("me", "deck").length]).toEqual([["CP01-022"], [], 2, 4]);
  });

  it("is each card object's own: a card that left and came back is a new one (CR 4.1.4), a stolen one isn't (5.22)", () => {
    const t = d({ me: { field: ["TWICE"], hand: [...n(4, "GO"), "BACK"], deck: n(6), playPoints: 1 }, opp: { field: n(4) } });
    for (let i = 0; i < 3; i++) settle(t.play("GO").pick("opp:V1"));
    expect(triggered(t, "TWICE")).toBe(2);
    settle(t.play("BACK"));
    settle(t.play("TWICE").play("GO").pick("opp:V1"));
    expect(triggered(t, "TWICE")).toBe(3);
    // BP04-111 "Once per turn, when an amulet you control leaves the field": used by its first controller this turn.
    const s = d({ me: { field: ["V5", "AMULET"], hand: ["GO", "GO", "TAKE"] }, opp: { field: ["BP04-111", "AMULET"] } });
    settle(s.play("GO").pick("opp:AMULET"));
    settle(s.play("TAKE"));
    settle(s.play("GO").pick("AMULET"));
    expect([s.field(), triggered(s, "BP04-111")]).toEqual([["V5", "BP04-111"], 1]);
  });

  it("BP19-074 — of several met trigger conditions the controller determines which one becomes pending (CR 10.7.2.2)", () => {
    const spec = (...small: string[]): DriveSpec => ({ me: { field: ["BP19-074", ...small], hand: ["ALL-GO"], cemetery: n(10) } });
    // BP19-078's Last Words becomes pending too.
    const t = d(spec("BP19-030", "BP19-078")).play("ALL-GO").pending("BP19-074");
    expect(t.decision?.type === "selectCards" && t.decision.candidates.map((id) => t.game.state.cards[id]!.def)).toEqual(["BP19-030", "BP19-078"]);
    t.pick("BP19-078");
    expect([t.field(), triggered(t, "BP19-074")]).toEqual([["BP19-078"], 1]);
    // Copies are the same; a token is gone (CR 9.1.4.4), so it's the card beside it.
    expect(d(spec("BP19-030", "BP19-030")).play("ALL-GO").field()).toEqual(["BP19-030"]);
    expect(d(spec("BP19-T02", "BP19-030")).play("ALL-GO").flush().field()).toEqual(["BP19-030"]);
  });

  it("BP13-073 — Laura's pending abilities are played after she left (CR 10.7.7): an option chosen this turn can't be chosen again", () => {
    const t = d({ me: { field: ["BP13-073"], hand: ["HURT-GO"] }, opp: { field: ["V5"] } }).play("HURT-GO");
    const options = () => (t.decision?.type === "choose" ? t.decision.options.map((o) => o.id) : []);
    if (t.decision?.type === "selectPending") t.pending();
    expect([t.field(), options()]).toEqual([[], ["damage", "stats", "storm"]]);
    t.choose("damage");
    expect([t.stats("opp:V5"), options()]).toEqual([[5, 3], ["stats", "storm"]]);
  });
});
