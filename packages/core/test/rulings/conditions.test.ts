import { describe, expect, it } from "vitest";
import type { Driver, FieldCardSpec } from "../../src/testing";
import {
  ADVANCED, CARROT, CLONE, DRIVE_POINT, E, EVOLVED, EVOLVED_AMULET, VG, cast, d, evolveDeck, n, noWard, offered, settle,
} from "./setup";

// Conditions, durations, counting, names and traits.

describe("conditions", () => {
  it("'Necrocharge N: this has ...' holds only as long as the condition is met, through every change (BP13-076 Q1, BP08-082 Q2)", () => {
    // CR 10.1.1.3 — the tenth card in the cemetery is a spell just played; then 2 of them pay for an evolution.
    const t = d({
      me: { field: [{ card: "BP13-076", enteredThisTurn: true }, "BP04-094"], evolveDeck: ["BP04-095"], cemetery: n(9), hand: ["BUFF-SOME"] },
      opp: { field: [{ card: "V2", engaged: true }] },
    });
    const state = () => [t.keywords("BP13-076"), t.attackTargets("BP13-076")];
    expect(state()).toEqual([[], []]);
    t.play("BUFF-SOME").none();
    expect(state()).toEqual([["rush", "bane"], ["V2"]]);
    t.evolve("BP04-094").pick("V1", "V1");
    expect(state()).toEqual([[], []]);
  });
});

describe("amounts and durations", () => {
  it("an amount is the one at the time the effect resolves, and stays: what it was taken from may change or leave (BP01-095 Q1, Q2)", () => {
    // BP01-095 gets +X, the attack of the follower it selects: V3, raised by 1 for this turn. Then V3 is raised again, and leaves.
    const t = d({ me: { hand: ["BUFF-SOME", "BP01-095", "BUFF-SOME", "GO"], field: ["V3"], deck: n(2), playPoints: 2 }, opp: { deck: n(2) } });
    t.play("BUFF-SOME").pick("V3").play("BP01-095");
    expect([t.stats("V3"), t.stats("BP01-095")]).toEqual([[4, 5], [4, 2]]);
    t.play("BUFF-SOME").pick("V3");
    expect([t.stats("V3"), t.stats("BP01-095")]).toEqual([[5, 6], [4, 2]]);
    expect([cast(t, "GO", "V3").stats("BP01-095"), t.end().stats("BP01-095")]).toEqual([[4, 2], [4, 2]]);
  });

  it("'each of yours ... this turn' is each one there when the ability resolves, not one that comes later this turn (BP18-116 Q2)", () => {
    // CR 10.9.2 — no damage this turn; then, in the end phase, the Clone comes and the opponent deals 4 damage to one of the two.
    const hit = (target: string) => {
      const t = d({ me: { field: ["BP18-116"], hand: ["BP18-005"] }, opp: { hand: ["BP18-119", "BP18-005"], playPoints: 2, deck: n(2) } }).activate("BP18-116").end();
      return noWard(t).quick("opp:BP18-119").pick(target).stats(target);
    };
    expect([hit("BP18-116"), hit(CLONE)]).toEqual([[5, 5], [5, 1]]);
  });

  it("'this turn and the opponent's next turn': not in a second turn of one's own in between (BP08-024 Q2)", () => {
    // CR 5.26.2 — the opponent has given up their next turn: turns 5 and 6 are both mine, 7 is theirs.
    const extra = () =>
      d({
        turn: 4,
        me: { field: ["BP08-024", "V5"], deck: n(3) },
        opp: { field: ["BP05-086", "V5", "V5"], evolveDeck: ["BP05-087"], deck: n(3), playPoints: 0 },
      })
        .evolve("opp:BP05-086")
        .attack("opp:V5", "leader")
        .end()
        .none()
        .activate("BP08-024")
        .choose("cap") // V5 takes 3 instead of 4 or more
        .end();
    expect(extra().attack("V5", "opp:V5").field()).toEqual(["BP08-024"]);
    expect(extra().attack("V5", "opp:leader").end().attack("opp:V5", "V5").stats("V5")).toEqual([5, 2]);
  });

  it("'until the end of its controller's next turn' has no gap, not even for a second turn of one's own in between (BP11-018 Q2, BP08-024 Q2)", () => {
    // CR 10.2.1.2, 5.26.2 — turns 5 and 6 are both mine, 7 is theirs: Boxed in all three.
    const t = d({ turn: 4, me: { field: ["BP11-018"], deck: n(2) }, opp: { field: ["BP05-086", "WARD"], evolveDeck: ["BP05-087"], deck: n(2), playPoints: 0 } });
    t.evolve("opp:BP05-086").end().none().activate("BP11-018");
    expect(t.keywords("opp:WARD")).toEqual([]);
    expect(t.end().keywords("opp:WARD")).toEqual([]);
  });

  it("'during its controller's next turn' isn't the turn in which it is made (BP03-013 Q1)", () => {
    // CR 10.2.1.2 — BP06-113 puts my BP03-013 onto the field in the opponent's turn 4: V5 can't attack in turn 6, but still can now.
    const t = d({ turn: 4, me: { deck: ["BP03-013", ...n(4, "AMULET")] }, opp: { hand: ["BP06-113"], field: ["V5"], deck: n(5, "AMULET"), playPoints: 6 } });
    t.play("opp:BP06-113").pick("BP03-013");
    expect([t.attackTargets("opp:V5").length > 0, t.end().end().attackTargets("opp:V5")]).toEqual([true, []]);
  });

  it("'this turn' counts from the start of the turn, also before the card was there, and nothing takes it back (BP21-076 Q1, CP02-006 Q1, SP01-039 Q2, SP01-039 Q3)", () => {
    const dice = (roll: boolean) => {
      const t = d({ me: { field: ["BP21-083"], hand: ["BP21-076"], deck: n(2), playPoints: 3 }, opp: { field: ["V5"] } });
      if (roll) t.activate("BP21-083").flush();
      return t.play("BP21-076").order().canActivate("BP21-076");
    };
    expect([dice(true), dice(false)]).toEqual([true, false]);
    // Played as the 3rd card: two more are the 4th and the 5th, not the 3rd counted from it. The 5th gives +1/+1.
    const third = d({ me: { hand: ["CP02-006", "V1", "V1"], playedThisTurn: 2, playPoints: 5, maxPlayPoints: 10 } }).play("CP02-006").play("V1").play("V1");
    expect([third.pp(), third.stats("CP02-006")]).toEqual([0, [3, 5]]);
    // Two gains of 2 are "at least 4", although 3 damage came after them.
    const t = d({ me: { field: ["SD06-011"], evolveDeck: ["SD06-012"], hand: ["SD06-005", "BP02-071", "SP01-039"], deck: ["V1"], playPoints: 10 }, opp: { field: ["V5", "V3"] } });
    noWard(t.evolve("SD06-011").play("SD06-005").pick("opp:V5").play("BP02-071"));
    expect(t.leader()).toBe(21);
    expect([t.play("SP01-039").field("opp"), t.hand()]).toEqual([[], ["V1"]]);
  });

  it("'the 3rd attack this turn' is the 3rd one only (CP03-009 Q3)", () => {
    const t = d({ me: { ...VG, field: ["CP03-011", "CP03-013", "CP03-015", "CP03-019"], deck: n(4, "V1") }, opp: { field: ["V5"] } });
    const after = ["CP03-011", "CP03-013", "CP03-019", "CP03-015"].map((card) => settle(t.attack(card, "opp:leader")).stats("opp:V5")[1]);
    expect(after).toEqual([5, 5, 3, 3]);
  });

  it("'becomes N' is a '+' when N is more than before, and a '+' counts even if the card is no better than it was at first (BP05-092 Q6, BP11-035 Q2)", () => {
    // CR 5.27.2 — "once per turn, when your leader gains defense": from -3 to 1; or when an effect of the opponent makes it 10.
    const own = d({ turn: 6, me: { field: ["BP05-092", "BP02-095", "V1"], leaderDefense: 2 }, opp: { field: ["V5"] } }).attack("opp:V5", "leader");
    expect([own.leader(), own.stats("V1")]).toEqual([1, [3, 3]]);
    const ten = (leaderDefense: number) => d({ me: { field: ["BP02-074"], evolveDeck: ["BP02-075"] }, opp: { field: ["BP02-095", "V1"], leaderDefense } }).evolve("BP02-074").stats("opp:V1");
    expect([5, 10, 15].map(ten)).toEqual([[3, 3], [2, 2], [2, 2]]);
    // CR 5.27.1 — "if this has gained attack or defense this turn": a 4/4 with 1 damage and +1/+1.
    const evolves = d({ me: { field: [{ card: "BP11-035", damage: 1 }], evolveDeck: ["BP11-036"], hand: ["BUFF-SOME"] } });
    expect([evolves.canEvolve("BP11-035"), evolves.play("BUFF-SOME").pick("BP11-035").canEvolve("BP11-035")]).toEqual([false, true]);
  });

  it("defense can be below 0, and going from there to 1 is an increase by all of it (SP01-039 Q1)", () => {
    // At 1, 4 damage by BP10-T01's Last Words: -3, then BP05-092 makes it 1: +4 this turn (CR 5.14.1.1, 5.27.2), which SP01-039 asks for.
    const t = cast(d({ me: { field: ["BP05-092"], hand: ["BREAK", "SP01-039"], leaderDefense: 1, deck: n(1), playPoints: 1 }, opp: { field: ["BP10-T01", "V5"] } }), "BREAK", "opp:BP10-T01");
    expect([t.leader(), t.play("SP01-039").field("opp"), t.hand()]).toEqual([1, [], ["V1"]]);
  });

  it("the times a leader lost defense: each damage and each -N, a cost too, but no prevented damage (BP13-073 Q2, BP05-069 Q2, BP05-108 Q3)", () => {
    // CR 5.14.1, 5.27.1, 10.10.1.1 — a -1 cost and 1 damage, then damage equal to the times: 1 (the ability) + 2.
    const laura = (...also: string[]) => d({ me: { field: ["BP13-073", "BP08-084", "BP13-087", ...also], deck: n(1) }, opp: { field: ["V5"] } });
    const both = laura().activate("BP08-084").choose("storm").activate("BP13-087").choose("damage");
    expect([both.leader(), both.stats("opp:V5")]).toEqual([18, [5, 2]]);
    // "Your leader takes no ability damage": the 1 damage triggers nothing and doesn't count.
    const prevented = laura("BP05-108").activate("BP13-087");
    expect([prevented.leader(), prevented.decision?.type]).toEqual([20, "mainPhase"]);
    expect(prevented.activate("BP08-084").choose("damage").stats("opp:V5")).toEqual([5, 3]);
    // Two options of one spell with 1 damage each: twice.
    const spell = d({ me: { field: ["BP05-069"], hand: ["BP05-078"], deck: n(1), playPoints: 1 } }).play("BP05-078").choose("rush", "draw");
    expect(spell.attack("BP05-069", "opp:leader").leader("opp")).toBe(20 - 2 - 2);
  });
});

describe("counting", () => {
  it("a card that meets both halves of 'A or B' counts once (BP14-036 Q1, BP14-044 Q2, BP09-117 Q1)", () => {
    // BP14-043 has both traits: one trigger when it is played, one card for the count of its evolved form.
    const t = d({ me: { field: ["BP14-036"], hand: ["BP14-043"], evolveDeck: ["BP14-044"], playPoints: 4 }, opp: { field: ["V5"] } });
    expect(t.play("BP14-043").flush().stats("opp:V5")).toEqual([5, 3]);
    expect(t.evolve("BP14-043").stats("opp:V5")).toEqual([5, 1]);
    // BP03-109 is an Angel and a Fallen Angel: alone it isn't 2 of them.
    const fount = (...field: string[]) => d({ me: { field: ["BP09-117", ...field] } }).canActivate("BP09-117");
    expect([fount("BP03-109"), fount("BP03-109", "BP01-159")]).toEqual([false, true]);
  });

  it("one card can be both halves of 'an A and a B'; 'an A-B card' has both types, maybe more (BP12-028 Q2, BP15-086 Q1, BP20-067 Q1, ECP02-072 Q2)", () => {
    // BP12-028: with a Commander follower and an Officer follower on your field, draw 2. BP21-019 is both, BP12-020 a Commander.
    const welcome = (field: string[]) => d({ me: { hand: ["BP12-028"], field, deck: ["V1", "V3"], playPoints: 2 } }).play("BP12-028").hand().length;
    expect([welcome(["BP21-019"]), welcome(["BP12-020", "BP12-020"])]).toEqual([2, 0]);
    // BP15-086: a card with two types from the top 4. BP20-079 has both and a third one; BP05-070 and BP01-105 have one of them each.
    expect(offered(d({ me: { hand: ["BP15-086"], deck: ["BP05-070", "BP20-079", "BP01-105", "BP15-084"], playPoints: 1 } }).play("BP15-086"))).toEqual(["BP20-079", "BP15-084"]);
  });

  it("a card with several types meets the 'if' for each of them, several cards of one type meet it once (CP02-056 Q1, CP02-056 Q2, ECP02-040 Q1)", () => {
    // Up to 3 discarded: leader +2 for Cute, a card for Cool, 2 damage for Passion. CP02-103 has all three types.
    const discard = (...cards: string[]) => {
      const t = d({ me: { hand: ["CP02-056", "V1", ...cards], deck: n(2, "V3"), playPoints: 2 } }).play("CP02-056").flush().yes().pick(...cards).flush();
      return [t.leader(), t.hand(), t.leader("opp")];
    };
    expect([discard("CP02-103"), discard("CP02-014", "CP02-014")]).toEqual([[22, ["V1", "V3"], 18], [22, ["V1"], 20]]);
  });

  it("an evolved or racing follower is one card, whatever is linked to it (CP01-003 Q2)", () => {
    // CP01-003: return any number of other Umamusume cards: 2 damage per card returned to each enemy follower.
    const t = d({ me: { hand: ["CP01-003"], field: [{ card: "CP01-001", evolvedInto: "CP01-002", racing: 1 }, { card: "CP01-042", racing: 3 }], playPoints: 5 }, opp: { field: ["V5"] } });
    t.play("CP01-003").yes().pick("CP01-001", "CP01-042");
    expect([t.stats("opp:V5"), t.hand(), evolveDeck(t, "me", true)]).toEqual([[5, 1], ["CP01-001", "CP01-042"], ["CP01-002", ...n(4, CARROT)]]);
  });

  it("an evolved follower is neither an advanced follower nor an amulet that evolved, on the field and in the evolve deck (BP10-004 Q1, Q2, BP08-090 Q1, BP09-113 Q3)", () => {
    // CR 2.3.3.1, 5.16.1.2.1. BP02-041: an enemy follower that isn't evolved.
    expect(offered(d({ me: { hand: ["BP02-041"], playPoints: 2 }, opp: { field: ["V1", ADVANCED, EVOLVED, EVOLVED_AMULET] } }).play("BP02-041"))).toEqual(["V1", ADVANCED]);
    // BP09-113 goes into the EX area if there is an evolved follower on your field.
    const ex = (mine: string | FieldCardSpec) => d({ me: { field: [mine], hand: ["BP09-113"], playPoints: 4 }, opp: { field: ["V5"] } }).play("BP09-113").ex();
    expect([ex(EVOLVED), ex(ADVANCED), ex(EVOLVED_AMULET)]).toEqual([["BP09-113"], [], []]);
    // BP06-117: a faceup evolved follower in your evolve deck.
    const cards = [ADVANCED, "BP08-090", CARROT];
    expect(d({ me: { hand: ["BP06-117"], faceUpEvolveDeck: cards, playPoints: 1 } }).canPlay("BP06-117")).toBe(false);
    expect(offered(d({ me: { hand: ["BP06-117"], faceUpEvolveDeck: [...cards, "EVOLVER-E", "EVOLVER-E2"], playPoints: 1 } }).play("BP06-117"))).toEqual(["EVOLVER-E", "EVOLVER-E2"]);
  });

  it("Carrots, Drive Points and advanced cards in the evolve deck are no evolved followers (BP11-021 Q2, BP11-104 Q2, BP17-116 Q1, BP18-T01 Q1)", () => {
    const others = [CARROT, DRIVE_POINT, "BP15-042"];
    // BP11-021: Fanfare — with 3 faceup evolved followers in the evolve deck, evolve this.
    const fanfare = (faceUp: string[]) => d({ me: { hand: ["BP11-021"], evolveDeck: ["BP11-022"], faceUpEvolveDeck: faceUp, playPoints: 3 } }).play("BP11-021").decision?.type;
    expect([fanfare([...others, "EVOLVER-E", "EVOLVER-E"]), fanfare(n(3, "EVOLVER-E"))]).toEqual(["mainPhase", "confirm"]);
    // BP17-116: as an additional cost, turn a facedown evolved follower faceup.
    const payable = (facedown: string[]) => d({ me: { hand: ["BP17-116"], evolveDeck: facedown, playPoints: 2 }, opp: { field: ["V5"] } }).canPlay("BP17-116");
    expect([payable(others), payable(["EVOLVER-E"])]).toEqual([false, true]);
    // BP18-T01: turn any number of faceup evolved followers facedown.
    expect(offered(d({ me: { ex: ["BP18-T01"], deck: ["V1"], faceUpEvolveDeck: [...others, "EVOLVER-E"], playPoints: 1 } }).play("BP18-T01"))).toEqual(["EVOLVER-E"]);
  });

  it("a Carrot or Drive Point linked to a follower is not in the evolve deck until the follower leaves the field (ECP01-033 Q1, ECP01-038 Q1, CP03-125 Q2)", () => {
    // ECP01-033: Fanfare — damage equal to the faceup Carrots in your evolve deck. CR 4.13.1, 11.8.1.
    const carrots = d({ me: { hand: ["GO", "ECP01-033", "ECP01-033"], field: [{ card: "CP01-042", racing: 2 }], faceUpEvolveDeck: [CARROT], playPoints: 2 }, opp: { field: ["V5"] } });
    expect(carrots.play("ECP01-033").stats("opp:V5")).toEqual([5, 4]);
    expect(carrots.play("GO").pick("CP01-042").play("ECP01-033").stats("opp:V5")).toEqual([5, 1]);
    // CP03-125: choose one; with 3 faceup Drive Points in your evolve deck, up to 3. CR 4.14.1, 11.10.1.
    const most = (t: Driver) => (t.decision?.type === "choose" ? t.decision.max : 0);
    const points = () =>
      d({
        me: { hand: ["GO", "CP03-125"], field: [{ card: "CP03-114", rode: true }], faceUpEvolveDeck: n(2, DRIVE_POINT), cemetery: ["V1"], playPoints: 3 },
        opp: { field: ["V5"] },
      });
    expect([most(points().play("CP03-125")), most(points().play("GO").pick("CP03-114").play("CP03-125"))]).toEqual([1, 3]);
  });
});

describe("names, traits and cards 'with' an ability", () => {
  it("'a card' is any type of card (BP01-015 Q1, BP09-065 Q1, DSD01b-003 Q1)", () => {
    expect(d({ me: { hand: ["BP01-015"], field: ["AMULET"], deck: ["V1"], playPoints: 1 } }).play("BP01-015").hand()).toEqual(["AMULET", "V1"]);
    // BP09-065: activate with 3 Draconic Duelist cards on your field; BP17-062 and DSD01b-T01 are amulets.
    const act = (other: string) => d({ me: { field: ["BP09-065", "BP17-062", other] }, opp: { field: ["V5"] } }).canActivate("BP09-065");
    expect([act("DSD01b-T01"), act("AMULET")]).toEqual([true, false]);
  });

  it("'also named X' gives the name only, not X's class or abilities, and only on the field (BP08-T01 Q2, Q3, BP21-T01 Q2, Q3)", () => {
    // BP08-T01 Lloyd (Forestcraft) is also a Puppet (BP05-T03: Neutral, Rush) on the field. BP08-003_back: each Puppet has Assail.
    const t = d({ me: { field: [{ card: "BP08-002", evolvedInto: "BP08-003_back" }, "BP03-112", "BP08-T01", "BP05-T03"], evolveDeck: ["BP03-113"], ex: ["BP08-T01"], playPoints: 1 } });
    expect([t.keywords("BP08-T01"), t.keywords("BP05-T03")]).toEqual([["ward", "assail"], ["rush", "assail"]]);
    expect(t.game.reader().info(t.id("BP08-T01@ex")).names).toEqual(["Lloyd"]);
    // BP03-113: On Evolve — another Neutral follower of yours returns to the hand: only the Puppet can be selected.
    expect(t.evolve("BP03-112").field()).toEqual(["BP08-002", "BP03-112", "BP08-T01"]);
  });

  it("a name that a card also has on the field counts as it enters (BP08-T01 Q1)", () => {
    // CR 10.9.3, 10.9.3.1 — BP05-009 gives each Puppet that enters +1/+0 and Storm; the Lloyd token is one on the field, too.
    const t = settle(d({ me: { field: ["BP05-009"], ex: ["BP08-T01"] } }).play("BP08-T01"));
    expect([t.stats("BP08-T01"), t.keywords("BP08-T01")]).toEqual([[3, 4], ["ward", "storm"]]);
  });

  it("a collaboration name is no card name: it can't be declared, and the card has the name it stands for (BP12-115 Q3)", () => {
    // BP12-115: declare a card name, reveal the top card; with that name draw 2, else 1. BP06-SP01 is a hololive printing of BP06-035.
    const t = d({ me: { hand: ["BP12-115"], deck: ["BP06-SP01", "V1"], playPoints: 2 } }).play("BP12-115");
    const { en } = E.db.get("BP06-035").alternateNames!["BP06-SP01"]!;
    expect(() => t.choose(en)).toThrow("not an option");
    expect(t.choose(E.db.get("BP06-035").name).hand()).toEqual(["BP06-035", "V1"]);
  });

  it("a follower 'with Evolve' has an evolve ability, not just another way to evolve (BP07-104 Q4, BP11-103 Q1)", () => {
    // CR 12.2.1. BP07-104 evolves by its Last Words, BP11-103 by its Fanfare.
    const t = d({ me: { field: ["BP01-034"], evolveDeck: ["BP01-035"], deck: ["BP07-104", "BP11-103", "EVOLVER", "V1", "BP18-014"], playPoints: 2 } }).evolve("BP01-034");
    expect(offered(t)).toEqual(["EVOLVER", "BP18-014"]);
  });

  // CR 10.3.5 — a follower's abilities work on the field, so in the deck, the hand or the cemetery it isn't "a follower with Storm"
  // because one of them gives it Storm. (Quick is different, 12.3.6.)
  it.each<{ what: string; run: () => Driver }>([
    {
      what: "BP03-025 looks for one in the deck: SD07-012 has Storm with 5 Levin cards in the cemetery",
      run: () => d({ me: { hand: ["BP03-025"], cemetery: n(5, "SD07-012"), deck: ["SD07-012"], playPoints: 2 } }).play("BP03-025"),
    },
    {
      what: "BP03-025 puts them from the hand onto the field",
      run: () => d({ me: { field: ["BP03-025"], cemetery: n(5, "SD07-012"), hand: ["SD07-012"], playPoints: 10 } }).activate("BP03-025"),
    },
    {
      what: "BP20-108 looks for one in the deck: BP15-097 has Storm with 3 cards on the field",
      run: () => d({ me: { hand: ["BP20-108"], field: n(2, "AMULET"), deck: ["BP15-097"], playPoints: 7 } }).play("BP20-108").yes(),
    },
  ])("a keyword a follower gives itself under a condition doesn't count outside the field (BP03-025 Q2, Q3, BP03-092 Q10): $what", ({ run }) => {
    expect(run().decision?.type).toBe("mainPhase"); // nothing to select
  });

  it("in the cemetery a card has its printed abilities only, not what it gained on the field (BP06-093 Q1)", () => {
    // BP06-093: banish 3 followers with Ward from your cemetery. BP03-091: Fanfare — choose Storm or Ward. CR 4.1.4, 10.9.2.
    const t = d({ me: { hand: ["BP03-091", "GO", "GO"], field: ["BP06-093", "WARD"], cemetery: n(2, "WARD"), playPoints: 4 }, opp: { field: ["V5"] } });
    t.play("BP03-091").choose("Gain Ward").play("GO").pick("BP03-091");
    expect([t.cemetery(), t.canActivate("BP06-093")]).toEqual([["WARD", "WARD", "BP03-091", "GO"], false]);
    expect(t.play("GO").pick("WARD").canActivate("BP06-093")).toBe(true);
  });

  it("a class's keywords work in a deck of any class or universe (CP02-079 Q1)", () => {
    // Sanguine (CR 13.5.2.2) in an iM@S CG deck: CP02-076 deals 2 damage to your leader, CP02-079 then 2 more with Sanguine.
    const t = d({ me: { leader: "CP02-LD01", universe: "cinderellaGirls", hand: ["CP02-076", "CP02-079"], deck: n(2, "V1"), playPoints: 6 }, opp: { field: ["V5"] } });
    expect(t.play("CP02-076").play("CP02-079").leader("opp")).toBe(18);
  });
});
