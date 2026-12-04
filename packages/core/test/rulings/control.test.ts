import { describe, expect, it } from "vitest";
import type { DriveSpec, FieldCardSpec } from "../../src/testing";
import {
  banished, BAT, CARROT, cast, choose, d, deck, DRIVE_POINT, EVOLVED, evolveDeck, FALLEN, n, settle, THIEF, triggered, VG,
} from "./setup";

// A follower that is stolen or given to the other player (CR 5.22): mostly the rulings on BP03-109, which steals an enemy follower and
// refreshes it, and on BP13-043, by which each player gives one of theirs to the other. TAKE steals one, too.

/** BP03-109 steals `taken`, which stands next to an engaged V5. */
const steal = (taken: FieldCardSpec, me: DriveSpec["me"] = {}, opp: DriveSpec["opp"] = {}) =>
  d({
    me: { field: [THIEF], cemetery: FALLEN, ...me },
    opp: { ...VG, field: [taken, { card: "V5", engaged: true }], deck: ["V3", "V3"], ...opp },
  })
    .activate(THIEF)
    .pick(`opp:${taken.card}`);

describe("a follower that changes control (CR 5.22)", () => {
  it("hasn't entered the field: no Fanfare, nothing that waits for a follower to enter (BP03-109 Q4, BP13-043 Q18)", () => {
    // CR 5.22.4, 10.7.4.3 — BP01-021 grows with each other follower that enters its field.
    const t = d({ me: { field: ["BP01-021"], hand: ["TAKE"], deck: n(2) }, opp: { field: ["FAN-DRAW"] } }).play("TAKE");
    expect([t.field(), t.hand(), t.stats("BP01-021")]).toEqual([["BP01-021", "FAN-DRAW"], [], [5, 5]]);
    const given = d({ me: { field: ["FAN-DRAW"], hand: ["BP13-043"], playPoints: 6 }, opp: { field: ["BP01-021", "AMULET"], deck: n(2) } }).play("BP13-043");
    expect([given.field(), given.field("opp"), given.hand("opp")]).toEqual([["BP01-021"], ["AMULET", "FAN-DRAW"], []]);
  });

  // CR 5.22.4 — it keeps all the information and states it had; what is known of it and what waits for it goes on meaning it.
  it.each<{ what: string; run: () => unknown; expected: unknown }>([
    {
      what: "how it came onto the field (BP21-023 evolves only if an ability put it there)",
      run: () => steal({ card: "BP21-023", enteredByAbility: true }, { evolveDeck: ["BP21-024"], playPoints: 1 }).canEvolve("BP21-023"),
      expected: true,
    },
    {
      what: "when it was put there (BP02-101: +2/+2 for another follower put onto your field this turn)",
      run: () => [false, true].map((enteredThisTurn) => d({ me: { hand: ["TAKE", "BP02-101"], playPoints: 3 }, opp: { field: [{ card: "V5", enteredThisTurn }] } }).play("TAKE").play("BP02-101").stats("V5")),
      expected: [[5, 5], [7, 7]],
    },
    {
      what: "that it gained defense this turn (BP21-096 evolves only then)",
      run: () => steal({ card: "BP21-096", gainedDefenseThisTurn: true }, { evolveDeck: ["BP21-097"], playPoints: 1 }).canEvolve("BP21-096"),
      expected: true,
    },
    {
      what: "what waits for it to be put into the cemetery this turn (BP15-001)",
      run: () => cast(d({ me: { field: ["BP15-001"], hand: ["TAKE", "GO"] }, opp: { field: ["V5"] } }).activate("BP15-001").play("TAKE"), "GO", "V5").ex().length,
      expected: 1,
    },
    {
      what: "its own pending ability (BP01-062 places a counter on itself for the spell that gives it away)",
      run: () => d({ me: { field: ["BP01-062"], hand: ["BP13-043"], playPoints: 6 }, opp: { field: ["V5"] } }).play("BP13-043").counters("opp:BP01-062", "spell"),
      expected: 1,
    },
    {
      what: "that it has lost its abilities, an equipment token's gift too (CP04-T09 gives Storm)",
      run: () => {
        const t = d({ me: { hand: ["MUTE", "TAKE"] }, opp: { field: [{ card: "V1", equipped: ["CP04-T09"] }], deck: ["V1"] } }).play("MUTE");
        return [t.keywords("opp:V1"), t.play("TAKE").keywords("V1")];
      },
      expected: [[], []],
    },
    {
      what: "that a 'once per turn' ability was used, an equipment token's gift too (CP04-T03's Strike refreshes and draws; given away and stolen back)",
      run: () => {
        const t = d({ me: { hand: ["BP13-043", "TAKE", "GIVE-STORM"], field: [{ card: "V5", equipped: ["CP04-T03"] }], deck: n(4), playPoints: 6 }, opp: { field: ["V1"], deck: ["V1"] } });
        t.attack("V5", "opp:leader").play("BP13-043").play("TAKE").play("GIVE-STORM").pick("V5").attack("V5", "opp:leader");
        return [t.engaged("V5"), t.hand()];
      },
      expected: [true, ["V1"]],
    },
  ])("is still the same card (BP03-109 Q5, BP13-043 Q17): $what", ({ run, expected }) => {
    expect(run()).toEqual(expected);
  });

  it("attacks at once only with Storm or Rush, also given by its new side, or if it evolves then; its damage and its ban on attacking stay (BP03-109 Q5, Q10, Q11, Q12, BP13-043 Q12, Q14, BP04-082 Q4)", () => {
    // CR 8.4.2.1 — it wasn't under its new controller's control at the start of the turn. The V5 beside it is engaged.
    expect(["V1", "RUSH", "STORM"].map((card) => steal({ card }).attackTargets(card))).toEqual([[], ["V5"], ["V5", "opp:leader"]]);
    expect(steal({ card: "V3", damage: 2 }).stats("V3")).toEqual([3, 2]);
    // "Each Abysscraft follower on your field has Rush" counts for a stolen one (and for the card that says it).
    const eachtar = steal({ card: "BP05-075" }, { field: [THIEF, "BP04-082"] });
    expect([eachtar.attackTargets("BP05-075"), eachtar.keywords("BP04-082")]).toEqual([["V5"], ["rush"]]);
    // "This can't attack enemies" (8.4.3.2.1): not its former side either.
    const banned = steal({ card: "BP01-088" }, { hand: ["GIVE-STORM"] }).play("GIVE-STORM").pick("BP01-088");
    expect([banned.keywords("BP01-088"), banned.attackTargets("BP01-088")]).toEqual([["ward", "storm"], []]);
    // One that had evolved before can't, one that evolves in this turn can attack followers.
    const evolver = (taken: FieldCardSpec) => steal(taken, { evolveDeck: ["EVOLVER-E"], playPoints: 2 });
    expect([evolver(EVOLVED).attackTargets("EVOLVER"), evolver({ card: "EVOLVER" }).evolve("EVOLVER").attackTargets("EVOLVER")]).toEqual([[], ["V5"]]);
  });

  it("that raced, rode or equips a token keeps its Rush or Storm; its new controller does its drive checks (BP03-109 Q2, Q10, Q13, BP13-043 Q10, Q11, Q21)", () => {
    // CR 5.22.4, 14.2.3.1: racing, so it has Rush and may attack an engaged follower in the turn it was stolen.
    const race = steal({ card: "CP01-007", racing: 1 });
    expect([race.keywords("CP01-007"), race.attackTargets("CP01-007")]).toEqual([["rush"], ["V5"]]);
    // CR 14.4.7.3.2, 14.4.5.1.1: the Heal Trigger is of the new controller's deck, for their leader.
    const ride = steal({ card: "CP03-019", rode: true, engaged: true }, { ...VG, deck: ["CP03-018", "V1"], leaderDefense: 10 });
    expect([ride.engaged("CP03-019"), ride.attackTargets("CP03-019")]).toEqual([false, ["V5"]]);
    ride.attack("CP03-019", "opp:V5").flush().yes();
    expect([ride.leader(), deck(ride), deck(ride, "opp")]).toEqual([13, ["V1"], ["V3", "V3"]]);
    // CR 11.11.2: the equipment token goes along (CP04-T09 gives Storm).
    const sword = steal({ card: "V1", equipped: ["CP04-T09"] });
    expect([sword.attackTargets("V1"), sword.zone("me", "equipmentZone"), sword.zone("opp", "equipmentZone")]).toEqual([["V5", "opp:leader"], ["CP04-T09"], []]);
  });

  it("evolves, races and rides with cards of its new controller's evolve deck; leaving the field, each card goes to its own owner's zone (BP03-109 Q8, Q16, Q18, BP13-043 Q9, Q15)", () => {
    const me = { evolveDeck: ["CP01-002", CARROT], hand: ["GO", "BACK"], playPoints: 3 };
    // It raced with its owner's Carrot and now evolves with my evolved card: not served again (CR 14.2.1.2.1, 8.3.2.1).
    const evolved = steal({ card: "CP01-001", racing: 1 }, me).evolve("CP01-001");
    expect([evolved.stats("CP01-001"), evolveDeck(evolved, "me", false), evolved.canActivate("CP01-001")]).toEqual([[5, 2], [CARROT], false]);
    settle(evolved).play("GO").pick("CP01-001");
    expect([evolved.cemetery("opp"), evolveDeck(evolved, "me", true), evolveDeck(evolved, "opp", true)]).toEqual([["CP01-001"], ["CP01-002"], [CARROT]]);
    // Not raced yet: my Carrot races it, which is the turn's evolve ability (CR 14.2.2.5).
    const raced = steal({ card: "CP01-001" }, me).activate("CP01-001");
    expect([raced.keywords("CP01-001"), evolveDeck(raced, "me", false), raced.canEvolve("CP01-001")]).toEqual([["storm", "rush"], ["CP01-002"], false]);
    raced.play("BACK").pick("CP01-001");
    expect([raced.hand("opp"), raced.hand(), evolveDeck(raced, "me", true), evolveDeck(raced, "opp", true)]).toEqual([["CP01-001"], ["GO"], [CARROT], []]);
    const rode = steal({ card: "CP03-114" }, { ...VG, evolveDeck: [DRIVE_POINT], hand: ["GO"], playPoints: 1 }).activate("CP03-114");
    expect([rode.keywords("CP03-114"), rode.leader()]).toEqual([["drive", "singleDrive", "rush"], 21]);
    rode.play("GO").pick("CP03-114");
    expect([rode.cemetery("opp"), evolveDeck(rode, "me", true)]).toEqual([["CP03-114"], [DRIVE_POINT]]);
    // With nothing for it in my evolve deck, its owner's doesn't help.
    const none = steal({ card: "CP01-001" }, { playPoints: 3 }, { evolveDeck: ["CP01-002", CARROT] });
    expect([none.canEvolve("CP01-001"), none.canActivate("CP01-001")]).toEqual([false, false]);
  });

  it("goes to its owner's zones, but its Last Words are the thief's: 'you', costs and targets (BP03-109 Q14, Q19, Q24, Q25, BP13-043 Q6, Q7, Q8, BP10-062 Q1, BP10-054 Q2)", () => {
    const stolen = (victim: string, spec: DriveSpec = {}) =>
      d({ me: { deck: n(12), field: [THIEF], cemetery: FALLEN, ...spec.me }, opp: { deck: n(4), field: [victim], ...spec.opp } }).activate(THIEF);
    // I pay (the top 10 of my deck) and discard, the follower goes back onto its owner's field (CR 4.1.6, 5.22.5).
    const alice = cast(stolen("BP03-073", { me: { hand: ["BREAK", "V3"] } }), "BREAK", "BP03-073");
    expect([alice.decision?.type, alice.decision?.player, alice.cemetery("opp")]).toEqual(["confirm", 0, ["BP03-073"]]);
    alice.yes();
    expect([alice.field("opp"), alice.field(), deck(alice).length, alice.hand(), alice.cemetery()]).toEqual([["BP03-073"], [THIEF], 2, [], ["BREAK", "V3"]]);
    // 2 damage to my opponent's leader; I choose its place in its owner's deck.
    const whale = cast(stolen("BP10-062", { me: { hand: ["BREAK"] }, opp: { deck: ["V1", "V3"] } }), "BREAK", "BP10-062");
    expect(whale.decision?.player).toBe(0);
    choose(whale, 1);
    expect([whale.leader(), whale.leader("opp"), deck(whale, "opp")]).toEqual([20, 18, ["V1", "BP10-062", "V3"]]);
    // Its owner's EX area, and a full one keeps it in the cemetery (CR 4.8.3.2).
    const illganeau = (ex: string[]) => cast(stolen("BP11-071", { me: { hand: ["GO"] }, opp: { ex } }), "GO", "BP11-071");
    expect([illganeau(["V1"]).ex("opp"), illganeau(n(5, BAT)).cemetery("opp")]).toEqual([["V1", "BP11-071"], ["BP11-071"]]);
    expect(illganeau([]).cemetery()).toEqual(["GO", "V1"]); // the top card of my deck, not of the owner's
    // Back in its owner's hand it lets me put a small follower from my hand onto my field (CR 10.7.4.1.2, 3.1.2.3).
    const slade = cast(stolen("BP03-005", { me: { hand: ["BACK", "BP12-010"] }, opp: { hand: ["BP12-010"] } }), "BACK", "BP03-005").yes();
    expect([slade.hand("opp"), slade.hand(), slade.field(), slade.field("opp")]).toEqual([["BP12-010", "BP03-005"], [], [THIEF, "BP12-010"], []]);
    // Changing hands is not leaving the field (CR 10.7.4.3); leaving it later is, for the player who has it then.
    const justice = stolen("BP10-054", { me: { hand: ["OUT"] } });
    expect([triggered(justice, "BP10-054"), justice.leader(), justice.leader("opp")]).toEqual([0, 20, 20]);
    cast(justice, "OUT", "BP10-054");
    expect([justice.leader(), justice.leader("opp"), banished(justice, "opp")]).toEqual([28, 20, ["BP10-054"]]);
  });
});
