import { describe, expect, it } from "vitest";
import type { DriveSpec } from "../../src/testing";
import { DRAGON, FALLEN, SEDIMENT, TREE, cast, choose, d, main, me, n, settleYes } from "./setup";

// Playing cards and paying for them.

describe("what a card costs to play", () => {
  it("changes of a cost are added up before it ends at 0 (BP18-008 Q1, BP12-005 Q1, BP18-059 Q1)", () => {
    // CR 1.3.2.2.1. BP18-008 (4) costs 1 less for each Togh Keyoh card faceup in the evolve deck, with BP05-070 on their field 1 more.
    const free = (cards: number) => d({ me: { hand: ["BP18-008"], faceUpEvolveDeck: n(cards, "BP18-015"), playPoints: 0 }, opp: { field: ["BP05-070"] } }).canPlay("BP18-008");
    expect([free(4), free(5)]).toEqual([false, true]);
    // BP18-059, On Evolve: a card of the top 3 into the EX area, for 3 less this turn. BP13-060 (2) can be played for 3 more: 2.
    const t = d({ me: { field: ["BP18-058"], evolveDeck: ["BP18-059"], deck: ["V1", "BP13-060", "V3"], playPoints: 3 }, opp: { field: ["V5"] } });
    settleYes(t.evolve("BP18-058").pick("BP13-060"));
    expect([t.pp(), settleYes(t.play("BP13-060@ex").choose("plus3")).pp()]).toEqual([2, 0]);
  });

  it("each card that changes a cost does it on its own, 'if there's a ...' once, 'for every N' as often as N fits (BP04-022 Q2, BP05-070 Q1, CP01-030 Q1, BP12-001 Q1, BP13-093 Q1)", () => {
    // CR 10.10.2.3, 5.29.1, 3.2.4.2 — the fewest play points with which the card can be played.
    const cost = (card: string, side: NonNullable<DriveSpec["me"]>, opp: DriveSpec["opp"] = {}) =>
      Array.from({ length: 11 }, (_, pp) => pp).find((playPoints) => d({ me: { hand: [card], ...side, playPoints }, opp }).canPlay(card));
    expect([cost("BP04-030", { field: ["BP04-022"] }), cost("BP04-030", { field: n(2, "BP04-022") })]).toEqual([2, 1]);
    expect(cost("BP04-031", { field: n(2, "BP04-022") })).toBe(0); // costs 1
    expect([cost("KILL", {}, { field: ["BP05-070"] }), cost("KILL", {}, { field: n(2, "BP05-070") })]).toEqual([2, 3]);
    // Two of the card it asks for lower it once (CP02-031 Q2 too).
    expect([cost("CP01-030", { field: ["CP01-029"] }), cost("CP01-030", { field: n(2, "CP01-029") }), cost("CP02-031", { field: n(2) })]).toEqual([1, 1, 6]);
    // Its own reduction of 2 for a discard and another card's of 1 (ECP01-036 Q1).
    expect(cost("ECP01-036", { hand: ["ECP01-036", "CP01-030"], field: ["CP01-029"] }, { field: ["V5"] })).toBe(0);
    // 5 less for every 5 cards; 1 less for every pair (BP19-040 Q1); 5 less for each of three conditions.
    expect([5, 9, 10].map((natura) => cost("BP12-001", { cemetery: n(natura, "BP07-008") }))).toEqual([6, 6, 1]);
    expect(cost("BP19-040", { cemetery: [...n(2, "BP01-052"), ...n(5, "BP01-071")] })).toBe(8);
    expect([cost("BP13-093", { hand: ["BP13-093", ...n(3)], field: ["V1"], cemetery: n(15) }), cost("BP13-093", { cemetery: n(15) })]).toEqual([10, 0]);
  });

  it("'the next spell you play' is also one that an ability plays for 0 (BP03-038 Q5)", () => {
    // BP03-038, Activate: the next spell costs 4 less this turn. BP01-053, On Evolve: play a spell from the cemetery for 0. BP01-169: 4.
    const paid = (played: boolean) => {
      const t = d({ me: { field: ["BP03-038", "BP01-052", SEDIMENT], hand: ["BP01-169"], cemetery: ["KILL", "BP10-053"], evolveDeck: ["BP01-053"], playPoints: 6 }, opp: { field: ["V1", "V3"] } });
      t.activate("BP03-038");
      if (played) t.evolve("BP01-052").pick("KILL").pick("opp:V1");
      const before = t.pp();
      return before - settleYes(t.play("BP01-169")).pp();
    };
    expect([paid(false), paid(true)]).toEqual([0, 4]);
  });

  it("what a card costs to play doesn't change its original cost, and its own cost reductions always apply (CP02-044 Q1, BP01-061 Q1)", () => {
    // CR 10.4.4.1, 10.2.1.3.3 — CP02-044 waits for a card that originally costs 5 or more.
    const frederica = (hand: string[], spells: number, playPoints: number) =>
      d({ me: { field: ["CP02-044"], hand, cemetery: n(spells, "KILL"), deck: n(3), playPoints }, opp: { field: ["V5"] } });
    const less = frederica(["CP02-050", "V1"], 0, 4).play("CP02-050").pending("CP02-044").pick("opp:V5");
    expect([less.pp(), less.stats("opp:V5")]).toEqual([0, [5, 2]]);
    const free = frederica(["BP01-061"], 15, 9).play("BP01-061").pick("opp:V5"); // no choice to pay 9
    expect([free.pp(), free.stats("opp:V5")]).toEqual([9, [5, 2]]);
  });

  it("a card played for 0 play points still needs its additional cost and the costs inside its effect paid (BP05-041 Q2, BP13-070 Q1)", () => {
    // CR 10.4.4.1, 10.6.2.5.1.4, 10.4.7.5 — Merlin (evolve: 2) plays a spell from the cemetery for 0.
    const merlin = (spell: string, playPoints: number, ...field: string[]) =>
      d({ me: { field: ["BP01-052", ...field], evolveDeck: ["BP01-053"], cemetery: [spell], deck: ["V3"], playPoints }, opp: { field: ["V5"] } }).evolve("BP01-052");
    const paid = merlin("BP05-041", 4, "BP05-047").choose("damage").yes(); // the option costs 2
    expect([paid.pp(), paid.stats("opp:V5"), paid.cemetery()]).toEqual([0, [5, 4], ["BP05-041"]]);
    const short = merlin("BP05-041", 3, "BP05-047").choose("damage");
    expect([short.decision?.type, short.pp(), short.stats("opp:V5")]).toEqual(["mainPhase", 1, [5, 5]]);
    const buried = merlin("BP13-070", 2, "BP13-067"); // buries a Dragonewt follower
    expect([buried.field(), buried.stats("opp:V5"), buried.hand()]).toEqual([["BP01-052"], [5, 1], ["V3"]]);
    const none = merlin("BP13-070", 2, "V1");
    expect([none.field(), none.stats("opp:V5"), none.cemetery()]).toEqual([["BP01-052", "V1"], [5, 5], ["BP13-070"]]);
  });

  it("a card that an ability plays for 0 costs what others add and its additional cost; if that can't be paid it isn't played (BP05-070 Q3, BP15-058 Q3, DSD01a-014 Q1)", () => {
    // CR 10.10.2.4, 10.6.2.5.1.4. BP01-053 (evolves for 2), On Evolve: play a spell from the cemetery for 0.
    const merlin = (spell: string, me: DriveSpec["me"], opp: DriveSpec["opp"] = {}) =>
      settleYes(d({ me: { field: ["BP01-052"], evolveDeck: ["BP01-053"], cemetery: [spell], deck: n(1), ...me }, opp }).evolve("BP01-052"));
    // BP05-070 on their field: your spells cost 1 more.
    const kill = (playPoints: number) => merlin("KILL", { playPoints }, { field: ["BP05-070"] });
    expect([kill(2).field("opp"), kill(3).field("opp"), kill(3).pp()]).toEqual([["BP05-070"], [], 0]);
    // DSD01a-014 draws a card; to play it, 2 Academic cards of the hand are revealed.
    const hand = (...cards: string[]) => merlin("DSD01a-014", { hand: cards, playPoints: 2 }).hand().length;
    expect([hand("BP02-038", "V1"), hand("BP02-038", "BP02-038")]).toEqual([2, 3]);
  });
});

describe("paying costs", () => {
  it("what paying a cost triggers waits until the ability has resolved; options and targets are chosen before paying (BP11-002 Q1, BP17-056 Q3, BP07-117 Q1, BP06-039 Q1)", () => {
    // BP07-T03 pays; as it leaves it makes its player draw and discard (CR 10.6.2.2, 10.6.2.5, 10.7.1): asked only after the effect.
    const opp = { field: ["V5", "V3"] };
    const loxis = d({ me: { field: [{ card: "BP11-001", evolvedInto: "BP11-002" }, "V1", TREE, "AMULET", "AMULET"], hand: ["V2"], deck: ["V3"] }, opp }).activate("BP11-001");
    expect([loxis.decision?.type, loxis.field().includes(TREE)]).toEqual(["choose", true]);
    choose(loxis, 1).pick("opp:V5");
    expect([loxis.field(), loxis.field("opp"), loxis.hand()]).toEqual([["BP11-001", "V1"], ["V3"], ["V2", "V3"]]);
    const valdain = d({ me: { hand: ["BP17-056", "V2"], field: [TREE], deck: ["V3"], playPoints: 6 }, opp }).play("BP17-056");
    choose(choose(valdain, 2), 1).pick("opp:V5"); // X = 1, then the first option
    expect([valdain.field(), valdain.field("opp"), valdain.hand()]).toEqual([["BP17-056"], ["V3"], ["V2", "V3"]]);
    const carrot = cast(d({ me: { field: ["BP07-117", TREE], hand: ["GO", "V2"], deck: ["BP07-117", "V3"], playPoints: 1 } }), "GO", "BP07-117").yes().pick("BP07-117");
    expect([carrot.field(), carrot.leader(), carrot.hand()]).toEqual([["BP07-117"], 21, ["V2", "V3"]]);

    // BP06-T02 pays (Last Words: draw and discard); BP05-082, which waits for discards, has been destroyed by then.
    const crafter = d({ me: { field: ["BP06-039", "BP06-T02"], hand: ["V2"], deck: ["V3"] }, opp: { field: ["BP05-082"], deck: n(3) } }).activate("BP06-039").pick("V2");
    expect([crafter.field("opp"), crafter.cemetery(), crafter.leader(), crafter.cemetery("opp")]).toEqual([[], ["V2"], 20, ["BP05-082"]]);
  });

  it("any card on your field can pay a cost that asks for one: the card whose ability it is, a stolen one (BP19-103 Q1, BP06-100 Q1, BP03-118 Q1, BP03-109 Q27, BP13-043 Q5)", () => {
    // CR 10.4.3, 3.1.2 — costs that bury an amulet and a Fallen Angel follower.
    const temple = d({ me: { field: ["BP19-103"], playPoints: 1 }, opp: { field: ["V5"] } }).activate("BP19-103");
    expect([temple.field(), temple.stats("opp:V5")]).toEqual([[], [5, 4]]);
    const angel = d({ me: { field: ["BP03-118"] }, opp: { field: ["V5"] } }).activate("BP03-118");
    expect([angel.field(), angel.stats("opp:V5")]).toEqual([[], [5, 1]]);
    // Stolen, then one of the 2 followers buried as an additional cost: into its owner's cemetery (CR 5.34.1).
    const thief = d({ me: { field: ["BP03-109"], ex: ["BP13-T04"], cemetery: FALLEN, playPoints: 1 }, opp: { field: ["V5"] } });
    expect(thief.canPlay("BP13-T04")).toBe(false);
    thief.activate("BP03-109").play("BP13-T04");
    expect([thief.field(), thief.cemetery(), thief.cemetery("opp"), thief.leader("opp")]).toEqual([[], ["BP03-109"], ["V5"], 18]);
  });

  it("costs are paid with one's own cards, the card itself included if it's still reserved; a ban on attacking doesn't matter (BP06-034 Q1, CSD02c-002 Q1, CP01-019 Q1)", () => {
    // CR 10.4.3 — the only Swordcraft follower is the opponent's.
    const enemy = d({ me: { hand: ["BP06-034"], field: ["V1"] }, opp: { field: ["SWORD1"] } }).play("BP06-034");
    expect([enemy.decision?.type, enemy.field("opp"), enemy.engaged("opp:SWORD1")]).toEqual(["mainPhase", ["SWORD1"], false]);
    // CR 10.4.6, 10.4.2.2 — engage 3 Passion followers: this one and two others, all reserved, also those that can't attack.
    const three = (engaged: boolean) => d({ me: { field: [{ card: "CSD02c-002", engaged }, "CP02-083", "CP02-083"] }, opp: { field: ["CP02-083"] } }).canActivate("CSD02c-002");
    expect([three(false), three(true)]).toEqual([true, false]);
    // CR 10.4.6, 8.4.3.2.1 — refreshed, "it can't attack enemies this turn".
    const t = d({ me: { field: ["CP01-019", { card: "BP05-108", engaged: true }], evolveDeck: ["CP01-085"], playPoints: 1 }, opp: { field: [{ card: "V1", engaged: true }] } });
    t.activate("CP01-019").pick("BP05-108");
    expect([t.attackTargets("BP05-108"), t.activate("BP05-108").leader("opp")]).toEqual([[], 18]);
  });

  it("a card that can't be banished by abilities can't pay a cost by being banished (BP18-040 Q1)", () => {
    // CR 1.3.3, 10.4.2.2. BP18-040, On Evolve: banish another follower of yours: destroy an enemy follower and draw.
    const run = (...others: string[]) => {
      const t = settleYes(d({ me: { field: ["BP18-039", ...others], evolveDeck: ["BP18-040"], deck: n(1, "V3"), playPoints: 1 }, opp: { field: ["V5"] } }).evolve("BP18-039"));
      return [t.field(), t.field("opp"), t.hand()];
    };
    expect([run("BP06-022"), run("BP06-022", "V1")]).toEqual([
      [["BP18-039", "BP06-022"], ["V5"], []],
      [["BP18-039", "BP06-022"], [], ["V3"]],
    ]);
  });

  it("an additional cost must be paid unless the card makes it optional; unpaid, the part that asks for it isn't done (BP13-070 Q1, BP13-T04 Q1, BP20-018 Q2, BP10-053 Q2)", () => {
    // CR 10.6.2.5.1.4, 10.4.7.3 — a Dragonewt follower; 2 followers; a Beast card, optional.
    const wings = (...field: string[]) => d({ me: { hand: ["BP13-070"], field }, opp: { field: ["V5"] } }).canPlay("BP13-070");
    expect([wings("V1"), wings("BP13-067")]).toEqual([false, true]);
    expect([n(1), n(2)].map((field) => d({ me: { ex: ["BP13-T04"], field } }).canPlay("BP13-T04"))).toEqual([false, true]);
    const swipe = (way: string) =>
      d({ me: { hand: ["BP20-018", "BP20-017"], deck: ["V3"], playPoints: 2 }, opp: { field: ["V5"] } }).play("BP20-018").choose(way);
    expect([swipe("normal").stats("opp:V5"), swipe("normal").hand()]).toEqual([[5, 2], ["BP20-017"]]);
    expect([swipe("beast").field("opp"), swipe("beast").hand()]).toEqual([[], ["V3"]]);
    // CR 13.3.3.2 — Earth Rite is optional.
    const rite = () =>
      d({ me: { hand: ["BP10-053"], field: [{ card: SEDIMENT, counters: { stack: 2 } }], deck: ["V3"], playPoints: 1 }, opp: { field: ["V5"] } }).play("BP10-053");
    const [unpaid, paid] = [rite().no(), rite().yes()];
    expect([unpaid.stats("opp:V5"), unpaid.hand(), unpaid.field()]).toEqual([[5, 3], [], [SEDIMENT]]);
    expect([paid.stats("opp:V5"), paid.hand(), paid.field()]).toEqual([[5, 1], ["V3"], []]);
  });

  it("a 'when playing this' cost is paid once at most, however many cards could pay it (BP09-054 Q1)", () => {
    // CR 10.4.7.3
    const t = (playPoints: number) => d({ me: { hand: ["BP09-054"], field: n(2, "BP09-054"), deck: n(3), playPoints } });
    expect([t(0).canPlay("BP09-054"), t(2).canPlay("BP09-054")]).toEqual([false, false]);
    const played = t(3).play("BP09-054").pick("BP09-054@field");
    expect([played.field(), played.cemetery(), played.pp()]).toEqual([["BP09-054", "BP09-054", DRAGON], ["BP09-054"], 0]);
  });
});

describe("play points", () => {
  it("raising the maximum play points gives no play point and is possible at 10; recovering stops at the maximum (SD04-002 Q1, SD04-002 Q2, SD04-002 Q3, BP01-001 Q1)", () => {
    // CR 3.2.4.1, 3.2.4.2, 5.15.1.1, 1.3.2.4.1
    const oracle = (playPoints: number) => {
      const t = d({ me: { hand: ["SD04-002"], playPoints } }).play("SD04-002").choose("1");
      return [t.pp(), me(t).maxPlayPoints];
    };
    expect([oracle(5), oracle(10)]).toEqual([[3, 6], [8, 10]]);
    expect(d({ me: { field: ["BP01-001"], ex: n(3, "BP01-T01"), playPoints: 5, maxPlayPoints: 6 } }).activate("BP01-001").pp()).toBe(6);
  });

  it("the maximum PP: play points above it are lost, -1 can't be paid at 0, and it never exceeds 10 (BP06-058 Q1, Q2, BP01-079 Q1)", () => {
    // BP06-058 — Last Words, -1 maximum PP: back onto the field (CR 11.9.1, 10.4.5, 3.2.4.1).
    const empress = (pp: number) => cast(d({ me: { field: ["BP06-058"], hand: ["GO"], playPoints: pp, maxPlayPoints: pp } }), "GO", "BP06-058");
    const paid = empress(6).yes();
    expect([paid.field(), me(paid).maxPlayPoints, paid.pp()]).toEqual([["BP06-058"], 5, 5]);
    expect([empress(0).field(), main(empress(0))]).toEqual([[], true]);
    const aiela = d({ me: { field: ["BP01-079"], hand: ["GO"], playPoints: 4, maxPlayPoints: 10 } }).play("GO");
    expect([me(aiela).maxPlayPoints, aiela.pp()]).toEqual([10, 4]);
  });
});
