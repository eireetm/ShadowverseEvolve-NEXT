import { describe, expect, it } from "vitest";
import { validateAnswer, type CardId } from "../../src";
import type { Driver, FieldCardSpec } from "../../src/testing";
import { BAT, FAIRY, GOLEM, SUPER, candidates, cast, choose, d, info, n, noWard, offered, settle, settleYes } from "./setup";

// Selecting targets and choosing options.

describe("too few targets, nothing to do", () => {
  it("without a legal target a spell can't be played and an ability isn't: no part of it is done, no cost is asked for, a 'once per turn' is used up (BP13-025 Q2, ECP01-004 Q3, BP21-071 Q1)", () => {
    // CR 10.6.2.3.3 — not for the higher cost either, which adds something that needs no target.
    const spell = (enemies: string[]) => d({ me: { hand: ["BP13-025"], deck: ["BP02-018"], playPoints: 5 }, opp: { field: enemies } }).canPlay("BP13-025");
    expect([spell([]), spell(["V1"])]).toEqual([false, true]);
    // CR 10.7.3.2 — the follower enters all the same; nothing is asked.
    const fanfare = d({ me: { hand: ["ECP01-004"], field: n(3, "CP01-061"), playPoints: 3 } }).play("ECP01-004");
    expect([fanfare.decision?.type, fanfare.field().length, fanfare.hand()]).toEqual(["mainPhase", 4, []]);
    const act = (enemies: string[]) => d({ me: { field: ["BP15-038"], hand: ["BP05-035"] }, opp: { field: enemies } }).canActivate("BP15-038");
    expect([act([]), act(["V1"])]).toEqual([false, true]);
    // CR 10.7.2.2 — once per turn: it became pending without a target, so a target that comes later this turn is too late.
    const scale = (hand: string[]) => {
      const t = d({ me: { field: ["BP21-071"], hand, deck: n(3, "AMULET"), playPoints: 10 }, opp: { deck: ["V5", "V1", "V1"] } });
      for (const card of hand) {
        t.play(card);
        if (card === "BP06-113") t.pick("opp:V5");
      }
      return [t.leader(), t.field("opp")];
    };
    expect(scale(["BP06-113", "BP14-010"])).toEqual([22, []]);
    expect(scale(["BP14-010", "BP06-113", "BP14-010"])).toEqual([20, ["V5"]]);
  });

  it("a card can be played and an ability activated although the effect will do nothing or only a part (BP12-028 Q1, CP04-044 Q1, BP19-116 Q1, BP10-076 Q3, BP06-106 Q3)", () => {
    // CR 1.3.2 — a condition that isn't met; a cost in the text that only the spell itself could pay; an amulet before its time.
    const welcome = d({ me: { hand: ["BP12-028"], field: ["V1"], deck: n(2), playPoints: 2 } }).play("BP12-028");
    expect([welcome.hand(), welcome.cemetery(), welcome.pp()]).toEqual([[], ["BP12-028"], 0]);
    const construct = d({ me: { hand: ["CP04-044"], deck: n(2), playPoints: 2 } }).play("CP04-044");
    expect([construct.hand(), construct.cemetery()]).toEqual([[], ["CP04-044"]]);
    const early = d({ me: { field: ["BP19-116"], deck: n(2), turnsPassed: 7 } }).activate("BP19-116");
    expect([early.field(), early.hand()]).toEqual([[], []]);
    // CR 1.3.3 — BP10-076 lets its opponent draw nothing; the rest of the spell is done.
    const luzen = d({ me: { hand: ["BP01-015"], field: ["V1"], deck: n(2, "V3") }, opp: { field: ["BP10-076"] } }).play("BP01-015");
    expect([luzen.field(), luzen.hand()]).toEqual([[], ["V1"]]);
  });
});

describe("when targets are selected", () => {
  it("all targets are selected before costs are paid and before the effect draws or recovers (SP01-026 Q3, BP17-112 Q3, BP06-091 Q1, BP02-066 Q2)", () => {
    // CR 10.6.2.3, 10.6.2.5, 10.6.2.8 — option 1 needs an enemy follower, option 4 draws.
    const sharon = d({ me: { field: ["SP01-026"], deck: ["V3"] }, opp: { field: ["V1", "V5"] } }).activate("SP01-026").choose("1", "4");
    expect([sharon.decision?.type, sharon.hand()]).toEqual(["selectCards", []]);
    expect(sharon.pick("opp:V5").hand()).toEqual(["V3"]);
    const karula = d({ me: { field: ["BP06-091"], deck: n(2, "V3"), playPoints: 6 }, opp: { field: ["V5"] } }).end();
    expect([karula.decision?.type, karula.hand(), karula.leader("opp")]).toEqual(["selectCards", [], 20]);
    karula.none();
    expect([karula.hand(), karula.leader("opp"), karula.field("opp")]).toEqual([["V3"], 18, ["V5"]]);

    // The card discarded as the cost can't be the target: without another one the ability isn't played, nothing is discarded.
    const tamer = (cemetery: string[]) =>
      d({ me: { field: ["BP02-065"], evolveDeck: ["BP02-066"], hand: ["BP02-059"], cemetery, playPoints: 4 } }).evolve("BP02-065");
    const other = tamer(["BP02-064"]).yes();
    expect([other.hand(), other.cemetery()]).toEqual([["BP02-064"], ["BP02-059"]]);
    const alone = tamer([]);
    expect([alone.decision?.type, alone.hand(), alone.cemetery()]).toEqual(["mainPhase", ["BP02-059"], []]);
  });

  it("with several options every target is selected first, then they resolve in the printed order, each at most once (BP15-117 Q1, BP16-022 Q1, ECP01-048 Q2, ECP01-048 Q3)", () => {
    // CR 10.6.2.3 comes before 10.6.2.8: nothing has been drawn when the amulet is selected, whichever option was named first.
    const t = d({ me: { hand: ["BP15-117"], deck: ["V3", "V2"], playPoints: 7 }, opp: { field: ["AMULET", "BP01-149"] } }).play("BP15-117").choose("draw", "amulet");
    expect([candidates(t), t.hand()]).toEqual([["opp:AMULET@field", "opp:BP01-149@field"], []]);
    const before = t.events.length;
    t.pick("opp:AMULET");
    // CR 10.6.2.8.2.2
    expect(t.events.slice(before).flatMap((e) => (e.type === "cardsMoved" ? e.moves.map((m) => m.to.zone) : []))).toEqual(["cemetery", "hand", "hand"]);
    // CR 5.18.2.3 — 5 cards count, but there are 3 options.
    const five = d({ me: { hand: ["ECP01-048"], field: n(4, "ECP01-053"), deck: n(2), playPoints: 5 }, opp: { field: ["V5"] } }).play("ECP01-048");
    expect(five.decision).toMatchObject({ type: "choose", min: 1, max: 3 });
    expect(() => five.choose("leader", "leader")).toThrow();
  });

  it("the target is selected before the cost is paid: a card paid as the cost can't be the target, not even the only one (CP03-098 Q1, CSD03a-010 Q1)", () => {
    // CR 10.6.2.3 before 10.6.2.5 — with an empty cemetery there is no target, so the cost can't be paid to make one.
    const acquire = (card: string, paid: string, cemetery: string[]) => noWard(d({ me: { hand: [card, paid], cemetery, playPoints: 2 } }).play(card));
    const t = acquire("CSD03a-010", "CP03-024", ["CP03-025"]).yes();
    expect([t.hand(), t.cemetery()]).toEqual([["CP03-025"], ["CP03-024"]]);
    for (const [card, paid] of [["CSD03a-010", "CP03-024"], ["CP03-098", "CP03-093"]] as const) {
      const none = acquire(card, paid, []);
      expect([none.decision?.type, none.hand(), none.cemetery()]).toEqual(["mainPhase", [paid], []]);
    }
  });

  it("a card in a hand is no target: it is picked as the effect is done, so none has to be there, except for a cost (BP07-102 Q1, BP04-126 Q1, BP05-079 Q1, BP01-161 Q1, SD03-008 Q2)", () => {
    // CR 10.6.2.3 — the cost is paid, then there's no follower that could be put onto the field.
    const ambush = d({ me: { field: ["BP07-102"], hand: ["V1"], playPoints: 1 } }).activate("BP07-102");
    expect([ambush.field(), ambush.cemetery(), ambush.hand(), ambush.pp()]).toEqual([[], ["BP07-102"], ["V1"], 0]);
    const ring = d({ me: { hand: ["BP04-126"], deck: n(2, "V3"), playPoints: 1 } }).play("BP04-126");
    expect([ring.hand(), ring.zone("me", "deck")]).toEqual([["V3"], ["V3"]]);
    // The other player's hand, or both, may be empty.
    const purge = d({ me: { hand: ["BP05-079"], playPoints: 4 }, opp: { field: ["V5"] } }).play("BP05-079");
    expect([purge.field("opp"), purge.cemetery("opp")]).toEqual([[], ["V5"]]);
    const fate = d({ me: { hand: ["BP01-161"], deck: n(2, "V3"), playPoints: 2 }, opp: { deck: ["V1"] } }).play("BP01-161");
    expect([fate.hand(), fate.hand("opp")]).toEqual([["V3"], []]);
    // CR 10.6.2.8.2 — picked when the effect gets there: the card that it has just drawn is discarded.
    const force = d({ me: { hand: ["BP09-058"], deck: n(2, "V3"), playPoints: 2 }, opp: { field: ["V5"] } }).play("BP09-058");
    expect([force.hand(), force.cemetery()]).toEqual([[], ["V3", "BP09-058"]]);
    // CR 10.4.2.2 — a cost has to be paid in full.
    const penguin = (hand: string[]) => d({ me: { field: ["SD03-008"], hand } }).canActivate("SD03-008");
    expect([penguin(["V1"]), penguin(["KILL"])]).toEqual([false, true]);
  });

  it("players asked at the same time choose one after the other, the active player first, whoever's ability it is (BP06-113 Q2, BP06-107 Q2)", () => {
    // BP06-107's Last Words bring my BP06-113 in the opponent's turn (CR 1.3.4, 1.3.4.1).
    const t = cast(d({ turn: 6, me: { field: ["BP06-107"], deck: ["BP06-113", "V3", "V3", "V3"] }, opp: { hand: ["GO"], deck: n(3, "V2") } }), "opp:GO", "BP06-107").pick("BP06-113");
    expect(t.decision?.player).toBe(1);
    t.pick("opp:V2");
    expect([t.decision?.player, t.field("opp")]).toEqual([0, ["V2"]]); // what the active player did is known by now
    expect(t.pick("V3").field()).toEqual(["BP06-113", "V3"]);
    // BP06-107's Fanfare, too, in its controller's turn.
    const keep = d({ turn: 6, me: { field: ["V1", "V2"] }, opp: { hand: ["BP06-107"], field: ["V3"], playPoints: 7 } }).play("opp:BP06-107").pick("opp:V3");
    expect([keep.decision?.player, keep.field("opp"), keep.pick("V2").field()]).toEqual([0, ["V3"], ["V2"]]);
  });
});

describe("choosing options", () => {
  it("an option without a legal target can't be chosen; one whose condition isn't met or whose cost isn't paid can, and does nothing (BP19-088 Q1, CP03-045 Q1, BP20-096 Q1)", () => {
    const options = (t: Driver) => (t.decision?.type === "choose" ? t.decision.options.length : null);
    // CR 5.18.3.1.2 — BP19-088: damage to an enemy follower, or bury the top card: without an enemy follower only the latter.
    const sergeant = (field: string[]) => cast(d({ me: { field: ["BP19-088"], hand: ["GO"], deck: n(2) }, opp: { field } }), "GO", "BP19-088");
    expect(sergeant([]).cemetery()).toEqual(["BP19-088", "GO", "V1"]);
    const some = sergeant(["V5"]);
    expect([options(some), choose(some, 1).stats("opp:V5"), some.cemetery()]).toEqual([2, [5, 5], ["BP19-088", "GO"]]); // no Necrocharge (10)
    // CR 10.6.2.8.2 — CP03-045's second option needs 5 banished cards as it resolves, not to be chosen.
    const trapezist = choose(d({ me: { hand: ["CP03-045"], deck: n(2), playPoints: 2, universe: "vanguard" } }).play("CP03-045"), 2);
    expect([trapezist.hand(), trapezist.keywords("CP03-045")]).toEqual([[], []]);
    // CR 10.4.7.5 — BP20-096's second option costs 1 to do something: it may be declined, and at 0 PP it is chosen for nothing.
    const blessing = (playPoints: number) => choose(cast(d({ me: { field: ["BP20-096"], hand: ["GO"], deck: ["BP20-096"], playPoints } }), "GO", "BP20-096"), 2);
    expect([blessing(1).no().field(), blessing(0).field(), blessing(1).yes().pick("BP20-096").field()]).toEqual([[], [], ["BP20-096"]]);
  });

  it("with a full field nothing enters, and the rest happens: the cost is paid, cards are drawn (BP06-083 Q1, BP01-021 Q3, BP01-014 Q1, BP02-081 Q2, BP10-019 Q1)", () => {
    // CR 4.4.4.2, 1.3.2 — BP01-021 gets +1/+1 for each other follower that enters its field.
    const bats = (others: number) => {
      const t = settle(d({ me: { hand: ["BP06-083"], field: ["BP01-021", ...n(others)], deck: n(3, "V2"), playPoints: 4 } }).play("BP06-083"));
      return [t.field().filter((x) => x === BAT).length, t.hand(), t.stats("BP01-021")];
    };
    expect([bats(4), bats(3)]).toEqual([[0, ["V2", "V2"], [5, 5]], [1, ["V2", "V2"], [6, 6]]]);
    // The Fairy takes the destroyed BP01-107's place before its Last Words is played: that is paid for, but it can't come back.
    const fairy = d({ me: { hand: ["BP01-014"], playedThisTurn: 2, playPoints: 3 }, opp: { field: ["BP01-107", ...n(4)] } });
    fairy.play("BP01-014").none().pick("opp:BP01-107").yes();
    expect([fairy.field("opp"), fairy.leader("opp"), fairy.cemetery("opp")]).toEqual([[...n(4), FAIRY], 17, ["BP01-107"]]);
    // An option without a target can be chosen even if it does nothing (CR 5.18.3.1.2): only room is missing.
    const fangs = d({ me: { hand: ["BP02-081"], field: n(5), playPoints: 2 }, opp: { field: n(5) } }).play("BP02-081").choose("1");
    expect([fangs.field(), fangs.cemetery(), fangs.pp()]).toEqual([n(5), ["BP02-081"], 0]);
    expect(d({ me: { hand: ["BP10-019"], field: n(4), playPoints: 3 } }).play("BP10-019").choose("knight").field()).toEqual([...n(4), "BP10-019"]);
  });

  it("'choose up to N' needs at least one option and takes each one at most once (BP02-045 Q1, BP02-045 Q2, BP19-090 Q2)", () => {
    // CR 5.18.1, 5.18.2.1 — up to 2 of three options, up to 3 with Spellchain (10).
    const accepted = (spells: number, ...ids: string[]) => {
      const t = d({ me: { hand: ["BP02-045"], cemetery: n(spells, "KILL"), playPoints: 4 }, opp: { field: ["V5"] } }).play("BP02-045");
      return validateAnswer(t.decision!, { type: "choose", ids }) === null;
    };
    expect([accepted(9), accepted(9, "3"), accepted(9, "3", "3"), accepted(9, "2", "3"), accepted(9, "1", "2", "3")]).toEqual([false, true, false, true, false]);
    expect([accepted(10), accepted(10, "3", "3"), accepted(10, "1", "2", "3")]).toEqual([false, false, true]);
  });
});

describe("what can be selected", () => {
  it("no zone named is the field, no side named is both sides and the card itself; a cost takes your own cards (CP01-011 Q1, BP20-064 Q1, CP01-003 Q1)", () => {
    // CR 4.4.3
    const zone = d({ me: { hand: ["CP01-011"], field: ["V1", "V3"], ex: ["CP01-009"], cemetery: ["CP01-009"], playPoints: 6 } }).play("CP01-011");
    expect(candidates(zone)).toEqual(["V1@field", "V3@field"]);
    const side = d({ me: { hand: ["BP20-064"], field: ["V1"], playPoints: 2 }, opp: { field: ["V5"] } }).play("BP20-064").none();
    expect(candidates(side)).toEqual(["V1@field", "BP20-064@field", "opp:V5@field"]);
    // CR 10.4.3 — the opponent's Umamusume card can't be returned for it, so with none of mine nothing is asked.
    const cost = (field: string[]) => d({ me: { hand: ["CP01-003"], field, playPoints: 5 }, opp: { field: ["CP01-006", "V5"] } }).play("CP01-003");
    expect(cost([]).decision?.type).toBe("mainPhase");
    const paid = cost(["CP01-006"]).yes();
    expect([paid.hand(), paid.hand("opp"), paid.stats("opp:V5")]).toEqual([["CP01-006"], [], [5, 3]]);
  });

  it("Aura only keeps the other player's abilities from selecting the card: its own player selects it, what doesn't select hits it, followers attack it (BP08-096 Q2, BP04-066 Q1, BP06-107 Q3)", () => {
    // CR 12.15.2
    const own = d({ me: { hand: ["BP08-096"], field: ["BP02-089"], deck: n(1), playPoints: 2 }, opp: { hand: ["KILL"], deck: n(1), maxPlayPoints: 5 } }).play("BP08-096");
    expect([own.stats("BP02-089"), own.end().canPlay("opp:KILL")]).toEqual([[8, 10], false]);
    // BP04-066, played for 5 more, selects V5 and banishes every enemy follower; BP06-107 has its player choose which of them stays.
    const blast = d({ me: { hand: ["BP04-066"], playPoints: 10 }, opp: { field: ["BP02-089", "V5"] } }).play("BP04-066").choose("plus5");
    expect(blast.field("opp")).toEqual([]);
    const mammoth = d({ me: { hand: ["BP06-107"], playPoints: 7 }, opp: { field: ["BP02-089", "BP02-089", "V5"] } }).play("BP06-107").pick("opp:BP02-089");
    expect([mammoth.field("opp"), mammoth.cemetery("opp")]).toEqual([["BP02-089"], ["BP02-089", "V5"]]);
    expect(d({ me: { field: ["V5"] }, opp: { field: [{ card: "BP02-089", engaged: true }] } }).attackTargets("V5")).toContain("BP02-089");
  });

  it("Aura protects a card only while it is on the field; a field of nothing but Aura followers has no target (BP14-014 Q2, BP01-111 Q2)", () => {
    // CR 10.3.5, 12.15.2 — the same card twice; then in the hand.
    const opp = { field: ["BP06-022"], ex: ["BP06-022", "V1"] };
    const t = d({ me: { hand: ["BP14-014"], ex: n(3), playPoints: 3 }, opp }).play("BP14-014").yes();
    expect(candidates(t)).toEqual(["opp:BP06-022@ex", "opp:V1@ex"]);
    expect(t.pick("opp:BP06-022").ex("opp")).toEqual(["V1", FAIRY]);
    const hand = d({ me: { field: ["BP01-110"], evolveDeck: ["BP01-111"], playPoints: 1 }, opp: { hand: ["BP02-089", "V1"] } }).evolve("BP01-110").pick("opp:BP02-089");
    expect(hand.hand("opp")).toEqual(["V1"]);
    const field = d({ me: { hand: ["KILL", "PING-UPTO2", "FAN-DMG"], playPoints: 3 }, opp });
    expect([field.canPlay("KILL"), field.canPlay("PING-UPTO2")]).toEqual([false, true]);
    expect(field.play("FAN-DMG").stats("opp:BP06-022@field")).toEqual([6, 10]);
  });

  it("cards that must be selected when possible take as many of the selections as they can, but force no option (BP03-091 Q4, BP03-091 Q8, BP03-007 Q1)", () => {
    // CR 1.3.2.3 — the legal selections among X cards that must be selected and Y others, written "X+Y".
    const legal = (t: Driver): string[] => {
      const decision = t.decision;
      if (decision?.type !== "selectCards") throw new Error(`expected a selection, got ${decision?.type}`);
      const forced = (id: CardId) => t.game.state.cards[id]!.def === "BP03-091";
      const subsets = decision.candidates.reduce<CardId[][]>((all, id) => [...all, ...all.map((some) => [...some, id])], [[]]);
      const ok = subsets.filter((cards) => validateAnswer(decision, { type: "selectCards", cards }) === null);
      return [...new Set(ok.map((cards) => `${cards.filter(forced).length}+${cards.filter((id) => !forced(id)).length}`))].sort();
    };
    const field = (x: number, y: number) => ({ field: [...n(x, "BP03-091"), ...n(y)] });
    const upTo1 = (x: number, y: number) => legal(d({ me: { field: ["BP06-091"], deck: n(2), playPoints: 6 }, opp: field(x, y) }).end());
    const upTo2 = (x: number, y: number) => legal(d({ me: { hand: ["PING-UPTO2"] }, opp: field(x, y) }).play("PING-UPTO2"));
    expect([upTo1(0, 2), upTo1(1, 2), upTo1(2, 2)]).toEqual([["0+0", "0+1"], ["1+0"], ["1+0"]]);
    expect([upTo2(0, 2), upTo2(1, 2), upTo2(2, 2), upTo2(3, 2)]).toEqual([["0+0", "0+1", "0+2"], ["1+0", "1+1"], ["2+0"], ["2+0"]]);
    expect(legal(d({ me: { hand: ["BP01-168"], playPoints: 3 }, opp: field(1, 1) }).play("BP01-168"))).toEqual(["1+0"]); // not the leader

    // Which options are chosen stays free; only the targets of the chosen ones are affected.
    const experiment = () => d({ me: { hand: ["BP02-045"], deck: n(2), playPoints: 4 }, opp: field(1, 1) }).play("BP02-045");
    const without = experiment().choose("2", "3").none();
    expect([without.stats("opp:BP03-091"), without.field(), without.hand()]).toEqual([[2, 5], [GOLEM], ["V1"]]);
    expect(legal(experiment().choose("1", "3"))).toEqual(["1+0"]);
  });

  it("a card that has to be selected if possible is only where it can be: evolved, with Aura, as an amulet (BP02-041 Q1, Q2, BP04-113 Q1, ECP02-061 Q10)", () => {
    // CR 1.3.2.3. Each time there is a V1 beside BP03-091; another choice than BP03-091 is refused while it can be selected.
    const refused = (t: Driver) => {
      expect(() => t.pick("opp:V1")).toThrow(/required/);
      return true;
    };
    const rimewind = (master: string | FieldCardSpec) => d({ me: { hand: ["BP02-041"], playPoints: 2 }, opp: { field: [master, "V1"] } }).play("BP02-041");
    expect([refused(rimewind("BP03-091")), rimewind({ card: "BP03-091", evolvedInto: "BP03-092" }).hand("opp")]).toEqual([true, ["V1"]]);
    // BP04-113, On Evolve: Aura to another follower of yours.
    const aura = d({ me: { field: ["BP04-112", "BP03-091", "V1"], evolveDeck: ["BP04-113"], deck: n(1), playPoints: 2 }, opp: { hand: ["KILL"], deck: n(1), maxPlayPoints: 1 } });
    expect(offered(settleYes(aura.evolve("BP04-112").pick("BP03-091").end()).play("opp:KILL"))).toEqual(["BP04-112", "V1"]);
    // ECP02-061, On Super-Evolve: an enemy follower becomes an amulet. KILL selects a follower, BP01-169 any card.
    const amulet = () => {
      const t = d({ me: { field: ["ECP02-060"], hand: ["KILL", "BP01-169"], evolveDeck: ["ECP02-061"], playPoints: 5, ...SUPER }, opp: { field: ["BP03-091", "V1"] } });
      return settleYes(t.evolve("ECP02-060", { sep: true }));
    };
    expect([info(amulet(), "opp:BP03-091").type, amulet().play("KILL").field("opp"), refused(amulet().play("BP01-169"))]).toEqual(["amulet", ["BP03-091"], true]);
  });
});
