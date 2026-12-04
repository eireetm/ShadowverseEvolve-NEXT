import { describe, expect, it } from "vitest";
import type { DriveSpec, Driver } from "../../src/testing";
import { CARROT, DRIVE_POINT, EVOLVED_AMULET, GOLD, SEDIMENT, SUPER, VG, d, faceUp, info, me, n, settleYes } from "./setup";

// Evolving and super-evolving.

describe("evolve abilities and evolution points", () => {
  it("racing and riding are the turn's evolve ability, also with 'any number of Evolves', but no evolving (BP18-001 Q3, Q4, Q5, BP18-014 Q2, Q3)", () => {
    // BP18-001: you may play any number of Evolve abilities per turn. BP18-014: evolves for 0 if a follower on your field evolved this turn.
    const spec = (other: string, card: string) =>
      d({ me: { ...VG, field: ["BP18-001", "BP18-014", other, "CP01-001", "EVOLVER"], evolveDeck: [card, card, "EVOLVER-E", "BP18-015", "CP01-002"], playPoints: 9 } });
    for (const [other, card] of [["CP01-032", CARROT], ["CP03-114", DRIVE_POINT]] as const) {
      // First the race or the ride, then Evolve abilities; another race isn't possible (CR 14.2.2.5, 14.4.9.5, 8.3.2.1).
      const t = spec(other, card).activate(other);
      expect([t.canEvolve("BP18-014"), t.canActivate("CP01-001"), t.canEvolve("EVOLVER")]).toEqual([false, false, true]);
      t.evolve("EVOLVER");
      expect([t.canEvolve("BP18-014"), t.canEvolve("CP01-001")]).toEqual([true, true]);
      // After an Evolve ability, neither a race nor a ride.
      const after = spec(other, card).evolve("EVOLVER");
      expect([after.canActivate(other), after.canActivate("CP01-001"), after.canEvolve("CP01-001")]).toEqual([false, false, true]);
    }
  });

  it("any number of evolve abilities per turn: an evolution point for each, while the card that allows it is there (BP18-001 Q1, Q2, Q6)", () => {
    // CR 8.3.2.1, 8.3.2.2, 12.2.3.
    const t = d({ me: { field: ["BP18-001", ...n(3, "EVOLVER")], hand: ["QUICK-SAC", "BP18-001"], evolveDeck: n(3, "EVOLVER-E"), playPoints: 7, evolutionPoints: 3 } });
    t.evolve("EVOLVER", { ep: true }).evolve("EVOLVER", { ep: true });
    expect([t.pp(), t.game.state.players[0].evolutionPoints, t.canEvolve("EVOLVER")]).toEqual([5, 1, true]);
    expect(t.play("QUICK-SAC").pick("BP18-001").canEvolve("EVOLVER")).toBe(false);
    expect(settleYes(t.play("BP18-001")).canEvolve("EVOLVER")).toBe(true); // with the play point and the evolution point that are left
    // An advanced activated ability is the turn's evolve ability as well (12.16.3), but nothing evolved by it: BP18-014 can evolve
    // only after another evolution this turn (BP14-018 Q1, BP18-014 Q1).
    const adv = d({ me: { field: ["BP18-001", "BP14-018", "BP18-014", "EVOLVER"], evolveDeck: ["BP14-019", "BP18-015", "EVOLVER-E"], cemetery: n(10, "SWORD1"), playPoints: 6 } });
    settleYes(adv.activate("BP14-018").pick("BP14-019"));
    expect([adv.field().includes("BP14-019"), adv.canEvolve("BP18-014"), adv.canEvolve("EVOLVER")]).toEqual([true, false, true]);
    expect(adv.evolve("EVOLVER").canEvolve("BP18-014")).toBe(true);
  });

  it("evolution points pay for evolve abilities only, not for cards or for what an ability costs (BP04-021 Q1)", () => {
    // CR 12.2.3, 3.2.5. BP04-021, On Evolve: pay any number of play points.
    const t = d({ me: { field: ["BP04-020"], hand: ["V5"], evolveDeck: ["BP04-021"], deck: ["BP04-033"], playPoints: 3, evolutionPoints: 2 } });
    expect(t.canPlay("V5")).toBe(false);
    t.evolve("BP04-020").yes();
    expect(t.decision?.type === "choose" && t.decision.options.map((o) => o.id)).toEqual(["0", "1", "2", "3"]);
  });

  it("evolution points have no upper limit and the first player can get them; the super-evolution point is there from the start (BP18-T01 Q2, ECP01-055 Q2, BP22-111 Q1)", () => {
    // CR 3.2.5.1, 6.2.1.11 — player 0 went first: no evolution points.
    const olivia = (side: DriveSpec["me"]) => me(d({ me: { hand: ["BP02-106"], playPoints: 5, ...side } }).play("BP02-106").choose("1")).evolutionPoints;
    expect([olivia({}), olivia({ evolutionPoints: 3 })]).toEqual([1, 4]);
    const early = d({ turn: 5, me: { hand: ["BP22-111"], playPoints: 3 }, opp: { field: ["V5"] } }).play("BP22-111");
    expect([me(early).superEvolutionPoints, early.field("opp"), early.field()]).toEqual([1, [], []]); // its second half needs 0 of them
  });
});

describe("what evolving is and isn't", () => {
  it("an evolving card doesn't enter the field, whatever it becomes (BP01-021 Q2, BP08-089 Q1, BP09-094 Q1)", () => {
    // CR 5.16.2 — it is the same card as before. BP01-021 gets +1/+1 for each other follower that enters.
    const follower = d({ me: { field: ["BP01-021", "EVOLVER"], hand: ["V1"], evolveDeck: ["EVOLVER-E"], playPoints: 3 } }).evolve("EVOLVER");
    expect([follower.stats("BP01-021"), follower.play("V1").stats("BP01-021")]).toEqual([[5, 5], [6, 6]]);
    // BP09-094 heals 1 for the turn's first amulet that enters; BP08-089 is a follower and becomes an amulet (5.16.1.2.1).
    const priestess = { card: "BP09-093", evolvedInto: "BP09-094" };
    const amulet = d({ me: { field: [priestess, "BP08-089"], hand: ["AMULET"], evolveDeck: ["BP08-090"], playPoints: 3 } }).evolve("BP08-089");
    expect([info(amulet, "BP08-089").type, amulet.leader(), amulet.play("AMULET").leader()]).toEqual(["amulet", 20, 21]);
  });

  it("how often something happened this turn counts from the start of the turn; super-evolving is evolving (BP18-003 Q1, Q2, BP16-018 Q1)", () => {
    // BP18-003: the turn's 1st evolution of your followers draws a card, the 2nd gives it Storm. It came after the 1st; CR 12.2.4.2.
    const t = d({ me: { field: ["BP18-001", "EVOLVER", "EVOLVER"], hand: ["BP18-003"], evolveDeck: n(2, "EVOLVER-E"), deck: n(2), playPoints: 6, ...SUPER } });
    settleYes(t.evolve("EVOLVER").play("BP18-003").evolve("EVOLVER", { sep: true }));
    expect([t.hand(), t.keywords("BP18-003"), t.leader("opp")]).toEqual([[], ["storm"], 19]);
    // BP16-018: choose one, or up to 2 if a follower of yours evolved this turn, also when that one is gone.
    const most = (x: Driver) => x.play("BP16-018").decision?.type === "choose" && (x.decision as { max: number }).max;
    const spec: DriveSpec = { me: { field: ["EVOLVER"], hand: ["BP16-018", "QUICK-SAC"], evolveDeck: ["EVOLVER-E"], playPoints: 3, ...SUPER } };
    expect([most(d(spec)), most(d(spec).evolve("EVOLVER", { sep: true })), most(d(spec).evolve("EVOLVER", { sep: true }).play("QUICK-SAC"))]).toEqual([1, 2, 2]);
  });

  it("an On Evolve ability played by another ability isn't triggered: 'they don't trigger' doesn't stop it, and its own cost is paid (BP14-023 Q1, Q2)", () => {
    // BP14-023, On Evolve: banish 2 Glittering Gold: a Festive card of the top 5 into the EX area. Activate (1): play that ability.
    // With ECP01-010 on their field your On Evolve abilities don't trigger.
    const jiemon = (gold: number) => {
      const field = [{ card: "BP14-022", evolvedInto: "BP14-023" }];
      return d({ me: { field, ex: n(gold, GOLD), deck: ["V1", "BP14-008", "V3"], playPoints: 1 }, opp: { field: ["ECP01-010"] } }).activate("BP14-022");
    };
    expect(settleYes(jiemon(2).yes().pick("BP14-008")).ex()).toEqual(["BP14-008"]);
    expect([jiemon(1).decision?.type, jiemon(1).ex(), jiemon(1).zone("me", "deck")]).toEqual(["mainPhase", [GOLD], ["V1", "BP14-008", "V3"]]);
  });
});

describe("what an evolved card keeps", () => {
  it("what a follower was given, and the damage on it, go on after it evolves or super-evolves (BP03-098 Q2, BP01-115 Q1, BP03-112 Q2)", () => {
    // CR 5.16.2, 5.16.2.1 — 4/4, +1/+1 until the end of the turn, +1/+1 for the super-evolution (12.2.4.1), 1 damage.
    const t = d({
      me: { field: [{ card: "EVOLVER", damage: 1 }], hand: ["GIVE-DRAIN", "GIVE-STORM", "BUFF-SOME"], evolveDeck: ["EVOLVER-E"], deck: n(2), playPoints: 2, ...SUPER },
      opp: { deck: n(2) },
    });
    t.play("GIVE-DRAIN").play("GIVE-STORM").play("BUFF-SOME").pick("EVOLVER").evolve("EVOLVER", { sep: true });
    expect([t.stats("EVOLVER"), t.keywords("EVOLVER")]).toEqual([[6, 5], ["drain", "storm"]]);
    t.end(); // only what was for this turn ends (Storm here, too)
    expect([t.stats("EVOLVER"), t.keywords("EVOLVER")]).toEqual([[5, 4], ["drain"]]);
    // BP03-112 puts a follower from the hand onto the field, until the end phase puts it on the bottom of the deck: the evolved
    // card stays behind (5.16.3, 11.6.1).
    const back = d({ me: { hand: ["BP03-112", "EVOLVER"], evolveDeck: ["EVOLVER-E"], deck: n(2), playPoints: 6 }, opp: { deck: n(2) } });
    back.play("BP03-112").yes().evolve("EVOLVER").end();
    expect([back.field(), back.zone("me", "deck"), faceUp(back)]).toEqual([["BP03-112"], ["V1", "V1", "EVOLVER"], ["EVOLVER-E"]]);
  });

  it("what an effect took from a follower or forbids it stays so after it evolves; how often an ability was used doesn't (ECP01-054 Q1, BP03-039 Q2)", () => {
    // Boxed by BP11-018 it has lost its abilities (CR 5.31.2). Evolved by ECP01-054's Last Words, it has lost the evolved card's too
    // (10.9.1.1.1, 10.9.1.2): no Ward, and its On Evolve ability, which takes an amulet from the cemetery, doesn't trigger.
    const evolved = (box: boolean) => {
      const t = d({ me: { field: ["BP11-018"], hand: ["BP01-169"], playPoints: 4 }, opp: { field: ["CP01-066", "ECP01-054"], evolveDeck: ["CP01-067"] } });
      if (box) t.activate("BP11-018");
      t.play("BP01-169").pick("opp:ECP01-054").yes();
      return [info(t, "opp:CP01-066").evolved, t.keywords("opp:CP01-066"), t.hand("opp")];
    };
    expect([evolved(false), evolved(true)]).toEqual([[true, ["ward"], ["ECP01-054"]], [true, [], []]]);
    // BP03-039's Activate ability (bury a Chess follower) forbids its Activate abilities but Evolve for the rest of the turn.
    const king = () => d({ me: { field: ["BP03-039", "BP03-051", "BP03-051"], evolveDeck: ["BP03-040"], playPoints: 2 }, opp: { field: ["V5", "V5"] } });
    const used = king().activate("BP03-039").pick("opp:V5").pick("BP03-051").evolve("BP03-039").none();
    expect([used.field(), used.field("opp"), used.canActivate("BP03-039")]).toEqual([["BP03-039", "BP03-051"], ["V5"], false]);
    expect(king().evolve("BP03-039").canActivate("BP03-039")).toBe(true);
    // "Once per turn" is counted for the ability, and the evolved card's is another one, however alike (5.16.2.2.1): +1/+1, then +2/+2.
    const golem = d({ me: { field: ["BP12-046", "BP07-047", { card: SEDIMENT, counters: { stack: 2 } }], evolveDeck: ["BP12-047"], playPoints: 5 } }).activate("BP12-046");
    expect(golem.canActivate("BP12-046")).toBe(false);
    settleYes(golem.evolve("BP12-046")).activate("BP12-046").pick("BP07-047");
    expect([golem.stats("BP07-047"), golem.canActivate("BP12-046")]).toEqual([[5, 4], false]);
  });

  it("a follower that becomes an amulet by evolving is a follower that evolved; from then on it pays as an amulet (BP09-112 Q3, BP09-090 Q1)", () => {
    const t = settleYes(d({ me: { field: ["BP02-083", "BP08-089"], evolveDeck: ["BP08-090"], playPoints: 2 } }).evolve("BP08-089"));
    expect([info(t, "BP08-089").type, t.leader("opp"), t.game.reader().followerEvolvedThisTurn(0)]).toEqual(["amulet", 18, true]);
    // BP09-090, On Evolve: bury an amulet of yours: your leader gets 4 defense.
    const paid = d({ me: { field: ["BP09-089", EVOLVED_AMULET], evolveDeck: ["BP09-090"] } }).evolve("BP09-089", { into: "BP09-090" }).yes();
    expect([paid.leader(), paid.field(), paid.cemetery(), faceUp(paid)]).toEqual([24, ["BP09-089"], ["BP08-089"], ["BP08-090"]]);
  });

  // BP05-001's Fanfare changes an enemy follower into an amulet; BP02-083 deals 2 to the enemy leader when a follower of yours evolves.
  // What evolves is an amulet before and after, so no follower has evolved (CR 5.25.1, 5.25.3).
  it("a follower that was changed into an amulet evolves as an amulet: no follower of yours evolved (BP05-001 Q2, ECP02-061 Q12)", () => {
    const t = d({ me: { hand: ["BP05-001"], cemetery: n(3, "BP05-004"), playPoints: 5 }, opp: { field: ["BP02-083", "EVOLVER"], evolveDeck: ["EVOLVER-E"], deck: n(2), maxPlayPoints: 5 } });
    settleYes(t.play("BP05-001").pick("opp:EVOLVER").end().evolve("opp:EVOLVER"));
    expect([info(t, "opp:EVOLVER").evolved, info(t, "opp:EVOLVER").type, t.leader(), t.game.reader().followerEvolvedThisTurn(1)]).toEqual([true, "amulet", 20, false]);
  });
});
