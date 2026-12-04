import { describe, expect, it } from "vitest";
import type { DriveSpec } from "../../src/testing";
import { BAT, FAIRY, PRI, SUPER, VG, canEnd, d, main, n, settle } from "./setup";

// Attacks, the quick window and the end phase.

describe("who attacks whom", () => {
  it("'while ..., this has Rush / Storm' comes and goes at once, but a declared attack goes on without it (BP13-059 Q1, BP15-097 Q2, CP01-004 Q1)", () => {
    // CR 10.1.1.3, 10.3.3 — entered this turn, the amulet comes after it.
    const roy = d({ me: { hand: ["BP13-059", "AMULET"], playPoints: 4 }, opp: { field: [{ card: "V5", engaged: true }] } }).play("BP13-059");
    expect([roy.attackTargets("BP13-059"), roy.play("AMULET").attackTargets("BP13-059")]).toEqual([[], ["V5"]]);
    // Storm with 3 cards on your field: it is the 3rd, then one leaves.
    const sarissa = d({ me: { hand: ["BP15-097", "QUICK-SAC"], field: n(2), playPoints: 2 } }).play("BP15-097").none();
    expect([sarissa.attackTargets("BP15-097"), sarissa.play("QUICK-SAC").pick("V1").attackTargets("BP15-097")]).toEqual([["opp:leader"], []]);
    // CR 8.4.2.1 is checked when the attacker is chosen. 8 cards on the field, 7 after the opponent's quick spell.
    const city = d({ me: { hand: ["CP01-004"], field: n(4), playPoints: 4 }, opp: { field: n(3), hand: ["QUICK-SAC"] } }).play("CP01-004");
    expect(city.attackTargets("CP01-004")).toEqual(["opp:leader"]);
    city.attack("CP01-004", "opp:leader").quick("opp:QUICK-SAC").pick("opp:V1");
    expect([city.keywords("CP01-004"), city.leader("opp")]).toEqual([[], 17]);
  });

  it("a follower that entered in the opponent's turn attacks in your next main phase, the leader too (BP12-085 Q2)", () => {
    // CR 8.4.2.1 — it has been there since your turn started.
    const t = d({ turn: 4, me: { hand: ["BP12-085"], deck: n(1), playPoints: 3 }, opp: { field: ["V5"], deck: n(1) } }).end().quick("BP12-085");
    while (t.decision?.type === "quick") t.quick();
    expect([t.game.state.turn, t.field(), t.attackTargets("BP04-T01")]).toEqual([5, ["BP04-T01"], ["opp:leader"]]);
  });

  it("an engaged follower with Ward and Intimidate can't be attacked and doesn't have to be (BP06-054 Q2)", () => {
    // CR 12.8.2 (iii) "if possible", 12.12.2
    const t = d({ me: { field: ["V1"] }, opp: { field: ["BP06-054", { card: "BP01-085", engaged: true }, { card: "V2", engaged: true }] } });
    expect([t.keywords("opp:BP01-085"), t.attackTargets("V1")]).toEqual([["intimidate", "ward"], ["V2", "opp:leader"]]);
  });

  it("Assail only adds the reserved followers; 'must select this' is about abilities, not attacks (SD01-002 Q3, BP03-091 Q5)", () => {
    // CR 12.11.2, 8.4.3.1
    const t = d({ me: { field: ["SD01-013"] }, opp: { field: ["BP03-091", "V1", { card: "V2", engaged: true }] } });
    expect(t.attackTargets("SD01-013")).toEqual(["BP03-091", "V1", "V2", "opp:leader"]);
  });

  it("'must attack once per turn if able': followers that enter later too, once for several such effects, nothing else forbidden (CP04-012 Q1, Q2, Q3, Q5, Q8)", () => {
    // CP04-012 Nea (2/3): Union Burst Activate, engage this — in the opponent's next turn, while it is engaged, their followers must attack.
    const after = (opp: DriveSpec["opp"]) =>
      d({ me: { ...PRI, field: ["CP04-012", "CP04-012"], deck: ["V1"] }, opp: { deck: n(3, "V1"), maxPlayPoints: 9, ...opp } }).activate("CP04-012").activate("CP04-012").end();
    // CP05-025 (Storm, 4/4) refreshes with its CP04-T03 when it attacks: both Neas ask for one attack only (Q8).
    const t = after({ field: [{ card: "CP05-025", equipped: ["CP04-T03"] }], hand: ["BACK", "ZERO"] });
    expect([canEnd(t), t.canPlay("opp:ZERO")]).toEqual([false, true]);
    t.attack("opp:CP05-025", "CP04-012").flush();
    expect([canEnd(t), t.field(), t.engaged("opp:CP05-025"), t.attackTargets("opp:CP05-025")]).toEqual([true, ["CP04-012"], false, ["CP04-012"]]);
    // A follower that can't attack this turn isn't held to it; one played again is a new card (CR 4.1.4) and must attack (Q3, Q5).
    expect(canEnd(t.play("opp:ZERO"))).toBe(true);
    expect(canEnd(t.play("opp:BACK").pick("opp:CP05-025").play("opp:CP05-025"))).toBe(false);
    expect([canEnd(settle(t.attack("opp:CP05-025", "CP04-012"))), t.field()]).toEqual([true, []]);
    expect(canEnd(after({ field: ["CP03-072"] }))).toBe(true); // "can't attack" (Q1)
    // It may be engaged for something else instead (Q2, Q6): BP09-065 engages itself to deal 3 damage.
    const engage = after({ field: ["BP09-065", "BP17-062", "DSD01b-T01"] });
    expect([canEnd(engage), canEnd(engage.activate("opp:BP09-065").pick("CP04-012"))]).toEqual([false, true]);
  });
});

describe("the course of an attack", () => {
  it("what triggers on an attack resolves before the quick window, with the conditions as they are then (BP14-T07 Q2, BP08-007 Q1, BP18-060 Q1)", () => {
    // CR 8.4.6, 8.4.7 — the Strike counted 3 followers before one of them was destroyed.
    const t = d({ me: { field: ["BP08-007", "V1", "V1"] }, opp: { hand: ["QUICK-KILL"], playPoints: 1 } }).attack("BP08-007", "opp:leader");
    expect([t.decision?.type, t.stats("BP08-007")]).toEqual(["quick", [4, 3]]);
    expect(t.quick("opp:QUICK-KILL").pick("V1").leader("opp")).toBe(16);

    // The other player's abilities that trigger on the attack too, after the attacking player's (10.5.2.2, 10.5.2.3).
    const both = d({ me: { field: ["STRIKE"], deck: n(1), playPoints: 0 }, opp: { field: ["BP06-121"], ex: ["BP14-T07"], deck: n(1), playPoints: 1 } });
    both.attack("STRIKE", "opp:leader");
    expect([both.hand(), both.cemetery(), both.decision?.type]).toEqual([["V1"], ["STRIKE"], "quick"]);
    expect(both.events.flatMap((e) => (e.type === "abilityPlayed" ? [e.sourceDef] : []))).toEqual(["STRIKE", "BP06-121"]);
  });

  it("Drive and Strike resolve in any order, both before the quick window (CP03-001 Q2, Q3, CP03-009 Q1, Q2)", () => {
    // CP03-009 rode: Single Drive and "Strike: 2 damage on the 3rd Aqua Force attack". The defender could answer with QUICK-KILL.
    const third = () =>
      d({
        me: { ...VG, field: [{ card: "CP03-009", rode: true }, "CP03-011", "CP03-013"], deck: ["CP03-018"], leaderDefense: 10 },
        opp: { field: ["V5"], hand: ["QUICK-KILL"], playPoints: 1, maxPlayPoints: 5 },
      })
        .attack("CP03-011", "opp:leader").quick()
        .attack("CP03-013", "opp:leader").quick()
        .attack("CP03-009", "opp:leader");
    const strikeFirst = third().pending("CP03-009");
    expect([strikeFirst.stats("opp:V5"), strikeFirst.leader(), strikeFirst.decision?.type]).toEqual([[5, 3], 10, "confirm"]);
    expect(strikeFirst.yes().decision).toMatchObject({ type: "quick", player: 1 });
    const t = third();
    const drive = t.game.state.pending.find((p) => p.sourceDef !== "CP03-009")!;
    t.answer({ type: "selectPending", id: drive.id }).yes();
    expect([t.leader(), t.stats("opp:V5"), t.decision]).toMatchObject([13, [5, 3], { type: "quick", player: 1 }]);
  });

  it("a card that a Strike removed no longer applies in the quick window (CP05-040 Q1)", () => {
    // CP05-040 super-evolved (3/5): its controller's quick cards cost 1 less while it is on the field. They have 3 play points in my
    // turn and a quick spell for 4. CP04-T09: Strike — 3 damage to up to 2 enemy followers. CR 8.4.6, 8.4.7.
    const attack = (equipped: string[]) => {
      const t = d({
        turn: 4,
        me: { field: [{ card: "V1", equipped }], deck: ["V1"] },
        opp: { field: ["CP05-039"], evolveDeck: ["CP05-040"], hand: ["BP01-056"], playPoints: 1, maxPlayPoints: 4, ...SUPER },
      });
      settle(t.evolve("opp:CP05-039", { sep: true })).end().attack("V1", "opp:leader");
      while (t.decision?.type === "selectPending" || t.decision?.type === "selectCards") main(t.flush()) || t.pick("opp:CP05-039");
      return [t.pp("opp"), t.field("opp"), t.decision?.type];
    };
    expect(attack([])).toEqual([3, ["CP05-039"], "quick"]);
    expect(attack(["CP04-T09", "CP04-T09"])).toEqual([3, [], "mainPhase"]);
  });

  it("the attacker is engaged in the quick window, unless its Strike has refreshed it (BP04-109 Q1, BP07-022 Q1)", () => {
    // CR 8.4.4, 8.4.7 — Intimidate and Aura "while reserved" are gone: it can be selected.
    const aura = d({ turn: 6, me: { hand: ["QUICK-KILL"], playPoints: 1 }, opp: { field: ["BP07-022"] } });
    expect(aura.attack("opp:BP07-022", "leader").quick("QUICK-KILL").field("opp")).toEqual([]);
    // Damage to each engaged enemy follower: the attacker, but not one that was refreshed by then.
    const spec = (attacker: NonNullable<DriveSpec["opp"]>["field"]) => d({ turn: 6, me: { hand: ["BP04-109"], playPoints: 4 }, opp: { field: attacker } });
    expect(spec(["V5"]).attack("opp:V5", "leader").quick("BP04-109").stats("opp:V5")).toEqual([5, 2]);
    const albert = spec([{ card: "BP02-018", evolvedInto: "BP02-019" }]).attack("opp:BP02-018", "leader").quick("BP04-109");
    expect([albert.stats("opp:BP02-018"), albert.engaged("opp:BP02-018"), albert.leader()]).toEqual([[3, 5], false, 17]);
  });

  it("after each card played in the quick window come its triggered abilities, the rules handling and the window again (BP10-030 Q2, CP02-046 Q2)", () => {
    // CR 8.4.8 — the attacker has Aura until the first spell has destroyed the follower that gives it.
    const aura = d({ turn: 6, me: { hand: n(2, "QUICK-KILL"), playPoints: 2 }, opp: { field: ["BP10-030", "SWORD1"] } });
    aura.attack("opp:SWORD1", "leader").quick("QUICK-KILL");
    expect([aura.field("opp"), aura.decision?.type]).toEqual([["SWORD1"], "quick"]);
    aura.quick("QUICK-KILL");
    expect([aura.field("opp"), aura.leader()]).toEqual([[], 20]);

    // "Whenever you play a spell": 2 damage to the attacker before it deals its own.
    const spell = d({ turn: 6, me: { field: ["CP02-046"], ex: ["BP14-T07"], deck: n(1), playPoints: 1 }, opp: { field: ["V1"] } });
    spell.attack("opp:V1", "leader").quick("BP14-T07");
    expect([spell.field("opp"), spell.leader()]).toEqual([[], 20]);
  });

  it("in a quick window cards are played one after another, also one that was just drawn (BP06-106 Q1, BP06-106 Q2, SD03-005 Q1)", () => {
    // CR 7.4.6 — the opponent's end phase; 2 play points.
    const t = d({ me: { hand: ["BP06-106"], deck: ["SD03-005", "QUICK-KILL"], playPoints: 2 }, opp: { field: ["V5"], deck: ["V1"] } }).end().end();
    t.quick("BP06-106").quick("SD03-005").quick("QUICK-KILL");
    expect([t.leader(), t.field("opp")]).toEqual([21, []]);
  });

  it("an attack goes on at its target whatever its followers lose or gain on the way (BP15-097 Q1, BP05-108 Q1, BP06-054 Q3)", () => {
    // CR 8.4.3, 8.4.9 — the target is selected once. The attacker has lost Storm when it deals its damage to the leader.
    const storm = d({ me: { field: [{ card: "BP15-097", enteredThisTurn: true }, "V1", "V1"] }, opp: { hand: ["QUICK-KILL"], playPoints: 1 } });
    storm.attack("BP15-097", "opp:leader").quick("opp:QUICK-KILL").pick("V1");
    expect([storm.keywords("BP15-097"), storm.leader("opp")]).toEqual([["ward"], 18]);

    // A follower with Ward that becomes engaged in the quick window doesn't draw the attack on its leader.
    const ward = d({ me: { field: ["BP05-108"], hand: ["BP01-149"], deck: n(1) }, opp: { field: ["V5"], deck: n(2) } });
    ward.play("BP01-149").end().none().attack("opp:V5", "leader").quick("BP05-108");
    expect([ward.keywords("BP05-108"), ward.engaged("BP05-108"), ward.stats("BP05-108"), ward.leader()]).toEqual([["ward"], true, [2, 5], 15]);

    // The follower that had to be attacked because of Ward stays the target when the Strike takes its Ward away.
    const strike = d({ me: { field: ["V5"], hand: ["BP03-083"] }, opp: { field: ["BP06-054", { card: "BP07-056", engaged: true }] } });
    strike.play("BP03-083").attack("V5", "opp:BP07-056").pick("opp:BP06-054");
    expect([strike.field("opp"), strike.leader("opp")]).toEqual([[], 20]);
  });

  it("a declared attack goes on when the attacker loses Storm, Rush or Assail, and it counts although the attacker is gone (BP07-003 Q1, BP09-072 Q1, BP02-098 Q1, CP03-001 Q5)", () => {
    const opp = { hand: ["QUICK-KILL"], field: ["V5"], deck: n(3), playPoints: 1 };
    const fresh = (card: string) => ({ card, enteredThisTurn: true });
    // CR 8.4.2.1, 8.4.3.1 — asked as the attack is declared, not again later. The card that gave the keyword is destroyed.
    const storm = d({ me: { field: ["BP07-003", fresh(FAIRY)] }, opp }).attack(FAIRY, "opp:leader").quick("opp:QUICK-KILL").pick("BP07-003");
    expect([storm.field(), storm.keywords(FAIRY), storm.leader("opp")]).toEqual([[FAIRY], [], 19]);
    const assail = d({ me: { field: ["BP09-072", fresh(BAT)] }, opp }).attack(BAT, "opp:V5").quick("opp:QUICK-KILL").pick("BP09-072");
    expect([assail.field(), assail.stats("opp:V5")]).toEqual([[], [5, 4]]);

    // BP02-098 counts attacks (CR 8.4.5): the third attacker is destroyed before it deals damage.
    const t = d({ me: { field: ["BP02-098", "V1", "V2", "V3"], deck: n(5) }, opp });
    t.attack("V1", "opp:leader").quick().attack("V2", "opp:leader").quick().attack("V3", "opp:leader").quick("opp:QUICK-KILL").pick("V3");
    expect([t.leader("opp"), t.field()]).toEqual([16, ["BP02-098", "V1", "V2"]]);
    expect(t.end().hand()).toEqual(n(3));
  });

  it("an attack ends when its target or its attacker leaves the field, also if the card comes back at once (BP05-007 Q4)", () => {
    // CR 8.4.5.1, 8.4.9, 4.1.4 — summoned again by its Last Words it is a new card: nobody fights it, and it isn't attacking.
    const target = d({ me: { field: ["V5"], hand: ["BP03-083"] }, opp: { field: [{ card: "BP19-003", engaged: true }] } });
    target.play("BP03-083").attack("V5", "opp:BP19-003"); // the Strike's 5 damage destroys it; its Fanfare then deals 4 to V5
    expect([target.stats("opp:BP19-003"), target.engaged("opp:BP19-003"), target.stats("V5"), target.engaged("V5")]).toEqual([[4, 5], false, [5, 1], true]);
    expect(target.events.some((e) => e.type === "fought" || (e.type === "damageDealt" && e.kind !== "ability"))).toBe(false);

    const attacker = d({ me: { field: ["BP19-003"] }, opp: { hand: ["QUICK-KILL"], playPoints: 1 } });
    attacker.attack("BP19-003", "opp:leader").quick("opp:QUICK-KILL");
    expect([attacker.field(), attacker.leader("opp"), attacker.attackTargets("BP19-003")]).toEqual([["BP19-003"], 20, []]);
  });

  it("a follower changed into an amulet before the damage doesn't fight: no damage either way, and no Bane (BP05-001 Q11)", () => {
    // CR 8.4.9, 5.25.1, 11.3.2 — V5 (5/5) attacks BANE (1/1), and in the quick window one of the two is changed.
    const fight = (changed: string) =>
      d({ me: { field: ["V5"] }, opp: { field: [{ card: "BANE", engaged: true }], hand: ["STONE"] } }).attack("V5", "opp:BANE").quick("opp:STONE").pick(changed);
    for (const t of [fight("V5"), fight("opp:BANE")]) expect([main(t), t.field(), t.field("opp")]).toEqual([true, ["V5"], ["BANE"]]);
    expect(fight("opp:BANE").stats("V5")).toEqual([5, 5]);
  });
});

describe("the end phase and Quick abilities", () => {
  it("abilities that trigger, then engaging Ward followers, then the quick window, then the hand limit (BP14-091 Q1)", () => {
    // CR 7.4.1-7.4.7 — the opponent's ability in their EX area, my follower with Ward and "when this is engaged", their Quick spell, my 8 cards.
    const t = d({ me: { field: ["BP09-108"], hand: n(8), deck: n(1) }, opp: { ex: ["BP14-091"], hand: ["QUICK-KILL"], playPoints: 3, deck: n(2) } }).end().yes();
    expect([t.leader(), t.leader("opp"), t.decision]).toMatchObject([18, 22, { type: "selectCards", reason: "wardEngage", player: 0 }]);
    t.pick("BP09-108");
    expect([t.leader(), t.decision]).toMatchObject([19, { type: "quick", player: 1 }]);
    expect(t.quick("opp:QUICK-KILL").cemetery()).toEqual(["BP09-108"]);
    expect(t.decision).toMatchObject({ type: "selectCards", reason: "handLimitDiscard", player: 0 });
  });

  it("a Quick ability isn't a Quick card: its follower can't be played on the opponent's turn, the ability can be used on the field (BP02-027 Q1, BP02-037 Q1)", () => {
    // CR 12.3.2, 12.3.3
    const window = (field: string[]) => {
      const t = d({ turn: 6, me: { hand: ["BP02-027", "QUICK-KILL"], field, playPoints: 5 }, opp: { field: ["V1"] } });
      t.end(); // the opponent's main phase
      return t.decision?.type === "quick" ? t.decision.actions.flatMap((a) => (a.type === "pass" ? [] : [`${a.type} ${t.game.state.cards[a.card]!.def}`])) : null;
    };
    expect([window([]), window(["BP02-027"])]).toEqual([["play QUICK-KILL"], ["play QUICK-KILL", "activate BP02-027"]]);
  });
});
