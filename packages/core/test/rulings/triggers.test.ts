import { describe, expect, it } from "vitest";
import type { DriveSpec, Driver } from "../../src/testing";
import {
  BAT, CLONE, E, FAIRY, FALLEN, GHOST, GOLD, REPAIR, SERPENT, SHOCK, SUPER, TREE, cast, choose, d, info, main, me, n, next, noWard,
  options, settle, settleYes, triggered, waiting,
} from "./setup";

// When abilities trigger, how often, and in which order they are played.

describe("when abilities trigger", () => {
  it("'when a follower on your field evolves' triggers on the opponent's turn too, 'during your turn' only then (BP15-004 Q5, BP18-027 Q1, BP19-075 Q1)", () => {
    // CR 10.7.2. Destroyed, BP07-104 banishes a Naterran Great Tree, comes back and evolves. For that BP15-004 deals 1 to the enemy
    // leader and 2 to each enemy follower and heals 1; BP22-037 deals 1 for a card banished during its controller's turn.
    const spec: DriveSpec = {
      me: { field: ["BP07-104", "BP15-004", "BP22-037", TREE], hand: ["QUICK-SAC"], evolveDeck: ["BP07-105"], deck: n(2) },
      opp: { field: ["V5"], hand: ["KILL"], deck: n(2), maxPlayPoints: 3 },
    };
    const result = (t: Driver) => [info(settleYes(t), "BP07-104").evolved, t.leader(), t.leader("opp"), t.stats("opp:V5")];
    expect(result(settleYes(d(spec).end()).play("opp:KILL").pick("BP07-104"))).toEqual([true, 21, 19, [5, 3]]);
    expect(result(d(spec).play("QUICK-SAC").pick("BP07-104"))).toEqual([true, 21, 19, [5, 2]]);
  });

  it("an ability works on the field only, or only where its text has the card (BP04-064 Q3, BP10-066 Q1)", () => {
    // CR 10.3.5, 10.3.4 — for a Dragoncraft spell played, BP04-064 in the cemetery may return to the field; BP10-066: leader +3 for a discard.
    const phoenix = (zone: "cemetery" | "field" | "ex") =>
      d({ me: { hand: ["BP04-071"], [zone]: ["BP04-064"], playPoints: 4 }, opp: { field: ["V5"] } }).play("BP04-071").decision?.type;
    expect([phoenix("cemetery"), phoenix("field"), phoenix("ex")]).toEqual(["confirm", "mainPhase", "mainPhase"]);
    const dragon = (zone: "field" | "ex") => d({ me: { hand: ["BP08-044", "V1"], [zone]: ["BP10-066"], deck: ["V3"], playPoints: 1 } }).play("BP08-044").pick("V1");
    expect([dragon("field").leader(), dragon("ex").leader()]).toEqual([23, 20]);
  });

  it("only playing a card is playing a card: not activating, not evolving, not what an effect puts onto the field (BP04-008 Q1, BP12-045 Q1, BP08-070 Q1, CP02-016 Q1)", () => {
    // CR 13.2.1.3 — Combo (3) counts the cards played, not the activation itself.
    const combo = (playedThisTurn: number) => d({ me: { field: ["BP04-008", "BP04-015"], playedThisTurn } }).activate("BP04-008").stats("BP04-015");
    const [attack, defense] = d({ me: { field: ["BP04-015"] } }).stats("BP04-015");
    expect([combo(2), combo(3)]).toEqual([[attack, defense! + 1], [attack! + 1, defense! + 1]]);

    // CR 10.6.2.7 — a spell's activated ability in the cemetery is not the spell played.
    const shop = d({ me: { field: ["BP12-045", "BP03-039"], cemetery: ["BP10-042"] }, opp: { field: ["V5"] } }).activate("BP10-042");
    expect([shop.keywords("BP03-039"), shop.decision?.type, shop.stats("opp:V5"), shop.leader("opp")]).toEqual([["storm"], "mainPhase", [5, 5], 20]);

    // CR 5.5.1 — a 2-cost spell that puts two 2-cost tokens onto the field: one trigger for a 2-cost card played.
    const rose = { card: "BP08-069", evolvedInto: "BP08-070" };
    const t = d({ me: { field: [rose], ex: ["BP15-PR15"], cemetery: n(10), playPoints: 2 }, opp: { field: ["V5"] } });
    t.play("BP15-PR15").choose("leader");
    expect([t.field().length, t.leader("opp"), t.decision?.type]).toEqual([3, 18, "mainPhase"]);

    // A spell that an ability plays was played: Merlin evolves and plays one (2 damage) from the cemetery; CP02-016 adds 1.
    const merlin = d({ me: { field: ["BP01-052", "CP02-016"], evolveDeck: ["BP01-053"], cemetery: ["BP01-071"], playPoints: 2 }, opp: { field: ["V5"] } });
    expect(merlin.evolve("BP01-052").stats("opp:V5")).toEqual([5, 2]);
  });

  it("'whenever you play a card' looks at the moment it is played: after its costs, before its effect (BP15-038 Q1, BP18-016 Q1, BP12-010 Q1, BP04-064 Q2, BP05-105 Q2)", () => {
    // CR 10.6.2.5, 10.6.2.7 — of four copies the three buried as the cost don't see the card played; the one left does.
    const cost = d({ me: { hand: ["BP15-038"], field: n(4, "BP05-046"), deck: n(3), playPoints: 0 } });
    cost.play("BP15-038").pick(...n(3, "BP05-046")).pending("BP05-046");
    expect([cost.leader(), cost.field()]).toEqual([21, ["BP05-046", "BP15-038"]]);
    // Nor does a copy see itself played: it isn't on the field yet. The second one is seen by the first.
    const itself = d({ me: { hand: n(2, "BP05-046"), playPoints: 4 } }).play("BP05-046");
    expect([itself.leader(), itself.play("BP05-046").leader()]).toEqual([20, 21]);

    // CR 10.7.2, 10.7.7 — returned to the hand by the spell itself: it was there when the spell was played.
    const milolo = d({ me: { hand: ["BP18-019"], field: ["BP18-016", "V1"] }, opp: { field: ["V5"] } }).play("BP18-019");
    expect([milolo.hand(), milolo.stats("V1"), milolo.keywords("V1")]).toEqual([["BP18-016"], [3, 3], ["rush"]]);
    const fay = d({ me: { hand: ["BP01-015"], field: ["BP12-010"], deck: n(2), playedThisTurn: 2 } }).play("BP01-015");
    expect([fay.leader(), fay.hand()]).toEqual([21, ["BP12-010", "V1"]]);

    // Valid in the cemetery: the copy that was there comes back, the one which the spell itself destroys doesn't.
    const phoenix = d({ me: { hand: ["BP01-089"], field: ["BP04-064"], cemetery: ["BP04-064"], playPoints: 7 } }).play("BP01-089").yes();
    expect([phoenix.field(), phoenix.cemetery().sort(), phoenix.pp()]).toEqual([["BP04-064"], ["BP01-089", "BP04-064"], 1]);
    expect(phoenix.decision?.type).toBe("mainPhase");
  });

  it("'when you play a spell' is for the cards on the field as it is played, not for what it puts there, but for what it takes away (BP09-T02 Q2, BP09-057 Q1)", () => {
    // CR 10.6.2.7, 10.7.7 — CP02-046: 2 damage; BP09-057: 2 damage to each enemy follower.
    const potion = (field: string[]) => {
      const t = d({ me: { ex: ["BP09-T02"], cemetery: ["CP02-046"], field, playPoints: 2 }, opp: { field: ["V5"] } }).play("BP09-T02");
      return [t.field(), t.stats("opp:V5")];
    };
    expect([potion([]), potion(["CP02-046"])]).toEqual([[["CP02-046"], [5, 5]], [["CP02-046", "CP02-046"], [5, 3]]]);
    const burst = d({ me: { hand: ["BP03-072"], field: ["BP09-057", "BP02-T07"], playPoints: 1 }, opp: { field: ["ZERO", "V5"] } });
    burst.activate("BP02-T07").play("BP03-072").pick("opp:V5"); // BP02-T07 makes it Armed, so that it can be selected; 3 damage, then 2 to each
    expect([burst.ex(), burst.field("opp"), burst.stats("opp:ZERO")]).toEqual([["BP09-057"], ["ZERO"], [0, 1]]);
  });

  it("an ability that watches cards move triggers for each card moved together, for each copy of it, also when it leaves with them (BP08-035 Q1, BP06-090 Q5, BP06-090 Q6, BP18-T06 Q2)", () => {
    // CR 10.7.2.1, 10.7.4.2 — two Wilberts and another Ward follower destroyed at once: each Wilbert sees all 3.
    const wilbert = d({ me: { hand: ["BP01-131"], field: ["BP06-090", "BP06-090", "WARD", "V1"], playPoints: 5 } }).play("BP01-131").flush();
    expect([wilbert.field(), wilbert.leader("opp")]).toEqual([[], 14]);
    const medusa = d({ me: { hand: ["BP01-131"], field: ["BP08-035"], playPoints: 5 }, opp: { field: n(4) } }).play("BP01-131").flush();
    expect(medusa.field()).toEqual(n(4, SERPENT));
  });

  it("an ability triggers once for each card that enters, also for those that enter together with its own card, on either turn (BP05-072 Q2, BP08-071 Q2, BP10-004 Q5)", () => {
    // CR 10.7.2.1, 10.7.4.2 — BP05-072: leader +1 for each other Demon follower put onto your field.
    const nephthys = d({ me: { hand: ["BP08-071"], deck: ["BP05-072", "BP05-069", "BP01-104", "BP01-105"], playPoints: 7 } }).play("BP08-071");
    settle(nephthys.pick("BP05-072").pick("BP05-069").pick("BP01-104").pick("BP01-105")); // all four are destroyed at once
    expect([nephthys.field(), nephthys.leader()]).toEqual([["BP08-071"], 23]);
    // Two of them, two Demons entering together: 4 times; BP05-075's Fanfare deals 1 damage to each leader.
    const two = d({ me: { hand: ["BP04-082"], cemetery: [...n(8), "BP05-069", "BP05-075"], field: ["BP05-072", "BP05-072"], playPoints: 7 } }).play("BP04-082");
    expect(settle(two.pick("BP05-069", "BP05-075")).leader()).toBe(23);
    // One space: only the one that is put there.
    const one = d({ me: { hand: ["BP04-082"], cemetery: [...n(8), "BP05-069", "BP05-075"], field: ["BP05-072", "V1", "V1"], playPoints: 7 } }).play("BP04-082");
    settle(one.pick("BP05-069", "BP05-075").pick("BP05-069"));
    expect([one.leader(), one.stats("BP05-069"), one.cemetery().includes("BP05-075")]).toEqual([21, [3, 3], true]);
    // The opponent's turn: the Last Words of BP06-087 puts a Forest Bat onto my field, BP01-021 gets +1/+1 for it.
    const theirs = d({ turn: 6, me: { field: ["BP01-021", "BP06-087"] }, opp: { hand: ["KILL"], playPoints: 5 } }).play("opp:KILL").pick("BP06-087");
    expect([theirs.field(), theirs.stats("BP01-021")]).toEqual([["BP01-021", BAT], [6, 6]]);
  });

  it("'whenever a follower enters your field' sees the card itself, 'whenever you play a card' doesn't, since it isn't there yet (BP19-080 Q1, CP02-006 Q7)", () => {
    // CR 10.7.4.2 — put there from the cemetery by BP14-076, it deals the damage it has for such a follower.
    const t = d({ me: { field: ["BP14-076"], cemetery: ["BP19-080"] }, opp: { field: ["V5"] } }).activate("BP14-076").flush();
    expect([t.field(), t.stats("opp:V5")]).toEqual([["BP14-076", "BP19-080"], [5, 4]]);
    // CR 10.3.5 — played as the 3rd card it recovers the 2 play points of its Fanfare only, as the 2nd card also those for the 3rd.
    const played = (before: number, hand: string[]) => {
      const x = d({ me: { hand: ["CP02-006", ...hand], playedThisTurn: before, playPoints: 5, maxPlayPoints: 10 } }).play("CP02-006");
      for (const card of hand) x.play(card);
      return x.pp();
    };
    expect([played(2, []), played(1, ["V1"])]).toEqual([2, 3]);
  });

  it("effects that wait for the same follower to be put into the cemetery add up (BP15-008 Q1, BP15-001 Q2)", () => {
    // CR 10.7.5
    const t = d({ me: { field: ["BP15-001"], hand: ["BP15-008", "BP15-008", "KILL"], deck: n(3), playPoints: 1 }, opp: { field: ["V5"] } });
    t.activate("BP15-001").play("BP15-008").play("BP15-008").play("KILL").flush();
    expect([t.field("opp"), t.hand(), t.ex().length]).toEqual([[], ["V1", "V1"], 1]);
  });

  it("copies work each for themselves: each triggers, each adds its effect, and what doubles one doubles all (BP14-091 Q2, BP19-092 Q3, BP15-012 Q2, SD01-002 Q2)", () => {
    // CR 10.7.2 — in the opponent's end phase, in my EX area, 2 play points each.
    const ex = (field: string[]) => d({ turn: 4, me: { ex: n(2, "BP14-091"), field, deck: n(1), playPoints: 4 }, opp: { deck: n(1) } }).end();
    expect([waiting(ex([])), waiting(ex(["BP19-092"]))]).toEqual([n(2, "BP14-091"), n(4, "BP14-091")]);
    const both = ex([]).pending().yes().yes();
    expect([both.leader("opp"), both.leader()]).toEqual([16, 24]);
    // CR 10.7.5 — the same follower chosen twice: two delayed triggers.
    const delayed = d({ me: { hand: ["BP15-012", "BP15-012", "KILL"], playPoints: 5 }, opp: { field: ["V5"] } });
    expect(delayed.play("BP15-012").play("BP15-012").play("KILL").flush().leader()).toBe(24);
    const fairy = d({ me: { field: n(2, "SD01-002"), ex: [FAIRY], playPoints: 1 } }).play(FAIRY).flush();
    expect(fairy.stats(FAIRY)).toEqual([3, 3]);
  });

  it("'the next time' happens once, for one of the cards that come together; 'your end phase' waits for your own turn (SP01-026 Q4, Q5, BP01-056 Q1, Q2, Q3)", () => {
    // CR 10.7.5.1 — SP01-026, gone meanwhile: of the two tokens BP09-062 makes one gets +1/+1; a follower that comes later doesn't.
    const t = cast(choose(d({ me: { field: ["SP01-026"], hand: ["GO", "BP09-062", "V1"], playPoints: 7, maxPlayPoints: 7 }, opp: { field: ["V5"] } }).activate("SP01-026"), 2), "GO", "SP01-026");
    t.play("BP09-062").pick("BP02-T05").play("V1");
    const raised = t.ids("BP02-T05@field").filter((id) => t.game.reader().info(id).attack! > E.db.get("BP02-T05").attack!);
    expect([t.field().length, raised.length, t.stats("V1@field")]).toEqual([3, 1, [2, 2]]);
    // BP01-056, played in the opponent's turn, banishes my EX area in my next end phase: also what came there later, and tokens.
    const quick = d({ turn: 6, me: { hand: ["BP01-056"], ex: [FAIRY], deck: n(8, "V2"), playPoints: 4 }, opp: { field: ["V1"], deck: n(3) } }).attack("opp:V1", "leader").quick("BP01-056");
    expect(quick.ex()).toHaveLength(5);
    expect(quick.end().ex()).toHaveLength(5);
    quick.play("V2@ex");
    expect(quick.end().ex()).toEqual([]);
  });

  it("'when this is engaged' triggers for an enemy's effect too, even one that takes its abilities away, but not if it was engaged already (BP11-018 Q3, BP07-034 Q1)", () => {
    // CR 5.4.1, 1.3.2.1 — an engaged follower can be selected: nothing is engaged, the rest of the effect happens.
    const engage = (engaged: boolean) => d({ me: { hand: ["BP07-034"], deck: n(1) }, opp: { field: [{ card: "BP09-108", engaged }] } }).play("BP07-034");
    expect([true, false].map((was) => [engage(was).leader("opp"), engage(was).hand()])).toEqual([[20, ["V1"]], [21, ["V1"]]]);
    // Engaged, then Boxed by the same ability (5.31): the ability had triggered by then (10.7.2).
    const boxed = d({ me: { field: ["BP11-018"] }, opp: { field: ["BP09-108"] } }).activate("BP11-018");
    expect([boxed.keywords("opp:BP09-108"), boxed.leader("opp")]).toEqual([[], 21]);
  });
});

describe("so many times per turn", () => {
  it("two copies of a card count what they have done apart from each other (BP11-092 Q1, BP11-001 Q2, CP01-030 Q3, BP06-039 Q3)", () => {
    // CR 10.7.2.2 — each option once per turn: the second copy may still choose the one that the first has chosen.
    const t = d({ me: { field: ["BP11-092", "BP11-092", "V1"], ex: [REPAIR], playPoints: 1 }, opp: { field: ["V5"] } });
    t.activate("BP11-092").choose("buff").activate("BP11-092");
    expect(options(t)).toEqual(["damage", "buff", "tiger"]);
    // Leader +1 refreshes both; a refreshed one still remembers.
    t.choose("buff").play(REPAIR).flush().activate("BP11-092");
    expect([t.stats("V1"), options(t)]).toEqual([[4, 4], ["damage", "tiger"]]);
  });

  it("what is counted 'per turn' starts anew in each player's turn and counts from its start (BP07-044 Q1, CP02-044 Q3, CP01-029 Q5, BP12-010 Q4, BP03-109 Q26)", () => {
    // CR 10.7.2.2 — BP07-044 triggers once per turn: two Quick cards in each player's turn draw one card in each.
    const t = d({ me: { field: ["BP07-044"], ex: n(5, REPAIR), deck: n(5), playPoints: 5 }, opp: { deck: n(3) } });
    expect(t.play(REPAIR).play(REPAIR).hand()).toEqual(["V1"]);
    t.end().end().quick(REPAIR).quick(REPAIR);
    expect([t.leader(), t.hand()]).toEqual([24, ["V1", "V1"]]);
    // A reduction for the first spell of a turn: 3 instead of 4 play points, again in the opponent's turn.
    const scarlet = d({ me: { field: ["CP01-029"], hand: n(2, "CP01-060"), playPoints: 6 }, opp: { field: ["V5", "V3"], deck: ["V1"] } });
    expect(scarlet.play("CP01-060").pick("opp:V5").pp()).toBe(3);
    expect(scarlet.end().end().quick("CP01-060").field("opp")).toEqual([]);
    // The 5th card of the turn: the cards played before the watching card came count, and that card too.
    const fay = d({ me: { hand: ["BP12-010", "AMULET"], deck: ["V3"], playedThisTurn: 3 } }).play("BP12-010").play("AMULET");
    expect([fay.leader(), fay.hand()]).toEqual([20, ["V3"]]);

    // Only in its controller's own turn: selected by the ability that steals it, it is still the opponent's, in my turn.
    const lizard = d({ me: { field: ["BP03-109"], hand: ["GIVE-STORM"], cemetery: FALLEN }, opp: { field: ["BP03-071"] } }).activate("BP03-109");
    expect([lizard.field(), lizard.leader(), lizard.leader("opp"), lizard.stats("BP03-071")]).toEqual([["BP03-109", "BP03-071"], 20, 20, [3, 4]]);
    lizard.play("GIVE-STORM").pick("BP03-071").flush();
    expect([lizard.leader(), lizard.leader("opp"), lizard.stats("BP03-071")]).toEqual([20, 19, [4, 4]]);
  });

  it("'once per turn' is each copy's own and works in the opponent's turn; of several that leave together its player chooses one (BP11-074 Q1, Q2, Q4, BP16-070 Q1, Q2)", () => {
    // The opponent buries two BP11-074 with two different 1-cost tokens: each copy brings back one of them (CR 10.7.2.2, 10.7.4.2).
    const t = d({ turn: 6, me: { field: ["BP11-074", "BP11-074", BAT, GHOST] }, opp: { hand: ["ALL-GO"] } }).play("opp:ALL-GO");
    expect([triggered(t, "BP11-074"), t.decision?.player]).toEqual([2, 0]);
    expect(choose(choose(t.pending(), 2), 2).field()).toEqual([GHOST, GHOST]);
    const nanny = { card: "BP16-069", evolvedInto: "BP16-070" };
    const nest = cast(d({ turn: 6, me: { field: [nanny, nanny, "BP04-078"] }, opp: { hand: ["BREAK"] } }), "opp:BREAK", "BP04-078").flush();
    expect(nest.field()).toEqual(["BP16-069", "BP16-069", "BP16-T03", "BP16-T03"]);
  });
});

describe("the order in which abilities are played", () => {
  it("an ability that triggers in the middle of an effect waits until all of it is done (BP09-020 Q1)", () => {
    // CR 10.7.3, 1.2.4 — 2 cards discarded, 3 drawn: 2 cards are left when BP09-020 looks; BP01-170 then draws one of them.
    const t = d({ me: { field: ["BP09-020"], hand: ["BP01-170", "V1"], deck: n(5, "V5") }, opp: { deck: ["V1"] } }).end().pick("BP01-170", "V1");
    expect([t.game.result, t.hand(), t.zone("me", "deck")]).toEqual([null, n(4, "V5"), ["V5"]]);
  });

  it("abilities that trigger meanwhile join the waiting ones; the rules handling after each changes what the next one does (BP21-001 Q1)", () => {
    // CR 10.5.2, 10.7.3.1. BP21-074's On Evolve puts BP21-075 onto the field, its On Super-Evolve rolls 3 dice, and for each of them
    // BP21-075 deals as much damage to an enemy follower. While BP21-001 (1/2) is there, BP21-010 (3/4) takes no ability damage.
    const waiting = (t: Driver) => t.game.state.pending.map((p) => `${p.sourceDef}#${p.ability}`);
    const resolve = (t: Driver, ability: string, result?: number) => {
      const found = t.game.state.pending.find((p) => `${p.sourceDef}#${p.ability}` === ability && (p.event.type !== "dieRolled" || p.event.result === result));
      return t.answer({ type: "selectPending", id: found!.id });
    };
    const rolled = (seed: string) => {
      const field = ["BP21-001", { card: "BP21-009", evolvedInto: "BP21-010" }];
      const t = d({ seed, me: { field: ["BP21-073"], evolveDeck: ["BP21-074"], cemetery: ["BP21-075"], playPoints: 1, ...SUPER }, opp: { field } }).evolve("BP21-073", { sep: true });
      resolve(t, "BP21-074#0");
      expect(waiting(t)).toEqual(["BP21-074#1", "BP21-075#2"]); // the Fanfare beside the On Super-Evolve ability
      return resolve(t, "BP21-074#1");
    };
    const rolls = (t: Driver) => t.events.flatMap((e) => (e.type === "dieRolled" ? [e.result] : [])).sort();
    const seed = Array.from({ length: 100 }, (_, i) => `r${i}`).find((x) => rolls(rolled(x)).join() === "1,2,4")!;
    const t = rolled(seed);
    expect(waiting(t).filter((x) => x !== "BP21-075#1").sort()).toEqual(["BP21-075#0", "BP21-075#0", "BP21-075#0", "BP21-075#2"]);
    expect(resolve(rolled(seed), "BP21-075#0", 4).pick("opp:BP21-009").stats("opp:BP21-009")).toEqual([3, 4]);
    resolve(t, "BP21-075#0", 2).pick("opp:BP21-001");
    expect([t.field("opp"), resolve(t, "BP21-075#0", 4).field("opp")]).toEqual([["BP21-009"], []]);
  });

  it("the active player's waiting abilities come first, again after each one played (BP10-109 Q3, BP10-004 Q3, BP05-092 Q2)", () => {
    // My turn, leader at 11: both Fanfares come before the Last Words (2 damage) of the follower the first one destroys (CR 10.5.2.2).
    const mine = next(d({ me: { hand: ["BP10-109"], leaderDefense: 11, deck: n(3), playPoints: 5 }, opp: { field: ["BP01-121"] } }).play("BP10-109"), "BP10-109");
    expect([mine.leader(), mine.field("opp")]).toEqual([9, []]);
    // The opponent's turn: those Last Words come in between, so the second Fanfare finds 9 and gives +5 (checked as it resolves).
    const theirs = d({ turn: 6, me: { field: ["BP06-107"], leaderDefense: 11, deck: ["BP06-113", ...n(6, "BP10-109")] }, opp: { hand: ["GO"], field: ["BP01-121"], deck: n(6) } });
    cast(theirs, "opp:GO", "BP06-107").pick("BP06-113").none().pick("BP10-109");
    expect(next(theirs, "BP10-109").leader()).toBe(14);

    // Engaging the card itself is the cost of BP10-004's ability: destroyed by the Fanfare played first, it can't pay (CR 10.4.6).
    const spinaria = d({ turn: 6, me: { field: ["BP10-004"] }, opp: { hand: ["BP08-105"], playPoints: 7 } }).play("opp:BP08-105");
    expect([triggered(spinaria, "BP10-004"), spinaria.field(), spinaria.stats("opp:BP08-105"), main(spinaria)]).toEqual([1, [], [6, 6], true]);

    // BP04-003 would win the game for this attack before BP05-092, at 0 defense, leaves: still forbidden (CR 1.3.3).
    const anomaly = d({ turn: 6, me: { field: ["BP05-092"], leaderDefense: 3, deck: n(1) }, opp: { field: ["BP04-003"] } }).attack("opp:BP04-003", "leader");
    expect([anomaly.game.state.result, anomaly.leader(), anomaly.cemetery()]).toEqual([null, 1, ["BP05-092"]]);
  });

  it("a leader at 0 has lost before a pending ability could raise its defense, also one whose last defense paid a cost (BP05-072 Q1, BP01-119 Q2)", () => {
    // CR 10.5.2.1, 11.2.1
    const t = d({ me: { field: ["BP05-072"], cemetery: ["BP05-069"], leaderDefense: 1 } }).activate("BP05-072");
    expect(t.game.state.result).toEqual({ winner: 1, losses: [{ player: 0, reason: "leaderDefense" }] });
    // CR 10.4.5 — a cost of 2 defense can be paid with exactly 2: the ability still resolves, then the game is lost.
    const spectre = d({ me: { hand: ["BP01-119"], deck: n(2), playPoints: 2, leaderDefense: 2 } }).play("BP01-119").yes();
    expect([spectre.cemetery(), spectre.game.state.result?.winner]).toEqual([["V1"], 1]);
  });

  it("a pending ability is played although its card has left since, and can select that card where it is now (BP08-106 Q2, BP10-113 Q1, BP01-124 Q1)", () => {
    // CR 10.7.7 — at the end phase BP08-106 returns the card to the hand and the card does what it does then, in either order.
    for (const order of [0, 1]) {
      const end = (id: string) => {
        const t = d({ me: { hand: ["BP08-106", id], field: ["V1"], playPoints: 6 }, opp: { deck: n(2) } });
        settle(t.play("BP08-106").pick(id)).end();
        if (t.decision?.type !== "selectPending") throw new Error("two abilities are pending");
        settle(t.answer({ type: "selectPending", id: t.decision.options[order]! }));
        return [t.hand(), t.leader(), t.stats("V1")];
      };
      expect([order, end("BP01-152"), end("BP10-113")]).toEqual([order, [["BP01-152"], 24, [2, 2]], [["BP10-113"], 20, [3, 2]]]);
    }
    // CR 10.6.2.3 — targets are selected when it is played: BP01-124, buried before its Fanfare, is in the cemetery then.
    const king = d({ me: { hand: ["BP01-124"], field: ["PIT"], cemetery: ["V2"], playPoints: 6 } }).play("BP01-124").pending("PIT").pick("BP01-124");
    expect([king.hand(), king.cemetery()]).toEqual([["BP01-124"], ["V2"]]);
  });

  it("abilities that wait together resolve in any order: what paying the cost triggered with the Fanfare, and one whose card the other has returned (CP02-050 Q1, BP18-055 Q2, BP13-105 Q1)", () => {
    // CR 10.7.3.1 — the discarded card and the Fanfare wait together, after the follower has entered. Which comes first matters:
    // the Fanfare searches and shuffles the deck, the other draws.
    const cost = () => d({ me: { hand: ["CP02-050", "BP01-170"], deck: ["V3", "CP02-041"], playPoints: 4 } }).play("CP02-050");
    expect([cost().field(), waiting(cost())]).toEqual([["CP02-050"], ["BP01-170", "CP02-050"]]);
    expect(cost().pending("BP01-170").hand()).toEqual(["V3"]);
    expect(cost().pending("CP02-050").pick("CP02-041").hand()).toEqual(["CP02-041", "V3"]);
    // CR 10.7.7 — returned to the hand by the given ability, its own one still summons the token; or the other way round.
    for (const first of ["grant:returnToHandAtEnd", "BP18-116"]) {
      const t = noWard(d({ me: { hand: ["BP18-055", "BP18-116"], playPoints: 6 }, opp: { deck: n(1) } }).play("BP18-055").pick("BP18-116")).end();
      const id = t.game.state.pending.find((p) => p.sourceDef === first)!.id;
      noWard(t.answer({ type: "selectPending", id }));
      expect([t.field(), t.hand()]).toEqual([["BP18-055", CLONE], ["BP18-116"]]);
    }
  });

  it("a Fanfare without a cost has to be played, whatever it does (BP02-052 Q1)", () => {
    // CR 10.7.3.1 — there is no enemy follower to damage, but the hand is discarded all the same.
    const t = d({ me: { hand: ["BP02-052", "V1", "V2"], playPoints: 8 } }).play("BP02-052");
    expect([t.decision?.type, t.hand(), t.leader("opp")]).toEqual(["mainPhase", [], 18]);
  });
});

describe("when conditions are looked at", () => {
  it("identical abilities waiting together resolve one after the other: the second finds what the first did (DSD01b-001 Q1, Q2)", () => {
    // Two copies leave at the same time: the first makes the amulet, the second puts a counter on it (CR 10.6.2.8.2).
    const t = d({ me: { field: n(2, "DSD01b-001"), hand: ["OWN-GO"] } }).play("OWN-GO").flush();
    expect([t.field(), t.counters(SHOCK, "lightning")]).toEqual([[SHOCK], 1]);
  });

  it("an 'if' in an effect is asked when the ability resolves: one resolved before it can make it true or untrue (CP02-086 Q2, CP04-022 Q1)", () => {
    // CR 10.6.2.8.2, 10.7.3 — two copies of "if your leader has 5 or less, +5 and draw": the second finds 10.
    const two = d({ me: { field: n(2, "CP02-086"), leaderDefense: 5, deck: n(3) }, opp: { deck: n(1) } }).end().flush();
    expect([two.leader(), two.hand()]).toEqual([10, ["V1"]]);
    // 8 attack of 1-cost followers when both abilities trigger, 12 after the other one's +1 to each of them.
    const order = (first: string) => d({ me: { field: ["CP04-022", ...n(3), "BP10-113"] }, opp: { field: ["V5"], deck: n(1) } }).end().pending(first).stats("opp:V5");
    expect([order("BP10-113"), order("CP04-022")]).toEqual([[5, 3], [5, 5]]);
  });

  it("the spell that puts a follower onto the field is in the cemetery before its Fanfare is played, and a destroyed follower too (BP01-115 Q2, BP03-036 Q1, BP08-071 Q4)", () => {
    // CR 10.6.2.8.2.3, 10.7.1
    const alucard = (cemetery: number) =>
      d({ me: { hand: ["BP01-115"], cemetery: ["SD05-002", ...n(cemetery - 1, "AMULET")], playPoints: 6 } }).play("BP01-115").stats("SD05-002");
    expect([alucard(10), alucard(9)]).toEqual([[6, 4], [4, 4]]); // Necrocharge (10)
    const gardener = (cemetery: string[]) => {
      const t = d({ me: { hand: ["BP03-037"], cemetery, deck: ["BP03-036", ...n(3)], playPoints: 3 } });
      return settle(t.play("BP03-037").pick("BP03-036")).keywords("BP03-036@field");
    };
    expect([gardener(["BP03-037"]), gardener([])]).toEqual([["ward"], []]); // 2 Heroic cards
    const nephthys = (cemetery: number) => {
      const t = d({ me: { hand: ["BP08-071"], cemetery: n(cemetery), deck: ["BP05-070", "BP05-069", "BP01-104", "BP01-105"], playPoints: 7 }, opp: { field: ["V1"] } });
      t.play("BP08-071").pick("BP05-070").pick("BP05-069").pick("BP01-104").pick("BP01-105");
      return settle(t).field("opp");
    };
    expect([nephthys(6), nephthys(5)]).toEqual([[], ["V1"]]); // Necrocharge (10) with the 4 destroyed ones
  });

  it("an 'if' inside an ability is looked at when it is reached: what came before it counts, also another ability that resolved first (BP22-020 Q2, BP16-093 Q9)", () => {
    // CR 10.6.2.8.2 — 3 Glittering Golds and the one the Fanfare puts there: 3 play points back. Not if it has no room.
    const gold = (ex: string[]) => d({ me: { hand: ["BP22-020"], ex, playPoints: 4 } }).play("BP22-020").pp();
    expect([gold(n(3, GOLD)), gold(n(2, GOLD)), gold([...n(3, GOLD), "V1", "V1"])]).toEqual([3, 0, 0]);
    // CR 10.7.3.1 — at the start of the main phase: BP09-095 has 2 prayer counters and needs 3, BP16-093 can add one.
    const start = () => d({ turn: 4, me: { field: ["BP16-093", { card: "BP09-095", counters: { prayer: 2 } }], deck: ["V1", "BP01-129"] }, opp: { deck: n(1) } }).end();
    expect(waiting(start())).toEqual(["BP09-095", "BP16-093"]);
    const good = start().pending("BP16-093").pick("BP09-095").pick("BP01-129");
    expect([good.field(), good.cemetery()]).toEqual([["BP16-093", "BP01-129"], ["BP09-095"]]);
    const late = start().pending("BP09-095").pick("BP09-095");
    expect([late.field(), late.counters("BP09-095", "prayer")]).toEqual([["BP16-093", "BP09-095"], 3]);
  });
});

describe("the end phase", () => {
  it("the end phase is still that player's turn; cards discarded down to the hand limit trigger like any others, and the limit is checked again (CP03-003 Q2, BP12-052 Q1, Q2)", () => {
    // CP03-003's Last Words do something in its player's turn only: destroyed in the end phase's quick window (CR 7.4.5) they do.
    const diamantes = (turn: number) => d({ turn, me: { field: ["CP03-003"], deck: ["CP03-015", ...n(6)] }, opp: { hand: ["QUICK-KILL"], deck: n(3), playPoints: 1 } });
    expect(diamantes(5).end().quick("opp:QUICK-KILL").pick("CP03-015").order().field()).toEqual(["CP03-015"]);
    expect(diamantes(6).play("opp:QUICK-KILL").field()).toEqual([]);

    // BP12-052 deals 2 damage when its player discards in their turn, once for what is discarded together.
    const discard = (hand: string[], first: string[]) => d({ me: { field: ["BP12-052"], hand, deck: n(3) }, opp: { deck: n(3) } }).end().pick(...first);
    const two = discard(n(9), n(2));
    expect([two.leader("opp"), two.hand().length]).toEqual([18, 7]);
    // BP01-170 draws when it is discarded: above the limit again, so once more (CR 7.4.7).
    const light = discard(["BP01-170", ...n(7)], ["BP01-170"]).flush().pick("V1");
    expect([light.leader("opp"), light.hand().length, light.cemetery()]).toEqual([16, 7, ["BP01-170", "V1"]]);
  });

  it("'at the start of the end phase' triggers for the cards that are there at that moment, not for one that comes in it (BP18-116 Q3, BP18-T10 Q1)", () => {
    // CR 7.4.1 — a Clone has the same ability as the card that summons it.
    const t = noWard(d({ me: { field: ["BP18-116"], deck: n(2) }, opp: { deck: n(2) } }).end());
    expect([t.game.state.turn, t.field()]).toEqual([6, ["BP18-116", CLONE]]);
    t.end().end();
    expect(waiting(t)).toEqual(["BP18-116", CLONE]);
  });

  it("the discard down to the hand limit comes after 'at the start of your end phase', but it is a discard (BP02-062 Q1, BP22-056 Q3)", () => {
    // CR 7.4.1, 7.4.7, 5.12.1 — BP02-062 looks for a discard this turn (2 damage); BP22-056, discarded: pay 2 for +1 maximum.
    const t = d({ me: { field: ["BP02-062"], hand: ["BP22-056", ...n(7)], playPoints: 2, maxPlayPoints: 5 }, opp: { deck: ["V1"] } }).end();
    t.pick("BP22-056").yes();
    expect([t.hand().length, t.leader("opp"), me(t).maxPlayPoints]).toEqual([7, 20, 6]);
  });
});
