import { describe, expect, it } from "vitest";
import type { DriveSpec, Driver, FieldCardSpec } from "../../src/testing";
import { CARROT, PRI, VG, d, me, n, settle, triggered } from "./setup";

// Changed types, Boxed followers, extra turns, and what belongs to one universe or mechanic.

describe("a changed type, maneuvering", () => {
  it("on the field a card is what it is now: changed into an amulet it isn't selected as a follower, evolved into one it pays as one (BP05-001 Q5, BP09-096 Q1)", () => {
    // CR 5.25.1 — an opponent who can select BP03-092 has to: not with a spell for followers, but with one for any card.
    const t = d({
      me: { hand: ["BP05-001", "KILL", "BP01-169"], cemetery: n(3, "BP05-001"), playPoints: 10 },
      opp: { field: [{ card: "BP03-091", evolvedInto: "BP03-092" }, "V1", "V5"] },
    });
    t.play("BP05-001").pick("opp:BP03-091").play("KILL");
    expect(t.decision).toMatchObject({ type: "selectCards", candidateDefs: ["V1", "V5"] });
    t.pick("opp:V5").play("BP01-169");
    expect(() => t.pick("opp:V1")).toThrow();
    expect(t.pick("opp:BP03-091").field("opp")).toEqual(["V1"]);
    // CR 5.16.1.2.1 — one Fanfare of BP09-096 costs another amulet: BP08-089, a follower that evolved into the amulet BP08-090.
    const statues = d({ me: { hand: ["BP09-096"], field: [{ card: "BP08-089", evolvedInto: "BP08-090" }], deck: ["BP09-100", "V1"], playPoints: 4 } });
    statues.play("BP09-096").pending().yes().pick("BP09-100").flush();
    expect([statues.field(), statues.cemetery()]).toEqual([["BP09-096", "BP09-100"], ["BP08-089"]]);
  });

  it("a follower changed into an amulet still races, its On Race triggers, and it stays an amulet (BP05-001 Q6, Q7, ECP02-061 Q8, Q9)", () => {
    // BP05-001: with 3 Hunter cards in your cemetery, change an enemy follower into an amulet. CR 5.25.3, 14.2.3.1.
    const t = d({ me: { hand: ["BP05-001"], cemetery: n(3, "BP05-001"), playPoints: 5 }, opp: { field: ["CP01-007"], evolveDeck: [CARROT], deck: ["V1"] } }).play("BP05-001").end();
    t.activate("opp:CP01-007").pick("BP05-001");
    const g = t.game.reader();
    expect([g.info(t.id("opp:CP01-007")).type, g.isRacing(t.id("opp:CP01-007")), t.hand(), t.attackTargets("opp:CP01-007")]).toEqual(["amulet", true, ["BP05-001"], []]);
  });

  it("a maneuvered amulet keeps the keywords it was given, as an amulet and in the next maneuver, but not the changes of its numbers (BP11-T01 Q1, Q2)", () => {
    // CR 5.32.1, 12.15.2 — +1/+1 and Aura in the first maneuver; then the opponent's spell can select each card but this amulet.
    const t = d({
      me: { field: ["BP11-T01", "BP11-019", "BP04-112"], evolveDeck: ["BP04-113"], hand: ["BP10-098"], deck: n(1) },
      opp: { hand: ["BP01-169"], deck: n(2), maxPlayPoints: 4 },
    });
    t.activate("BP11-T01").play("BP10-098").pick("BP11-T01").evolve("BP04-112").pick("BP11-T01");
    expect([t.stats("BP11-T01"), t.keywords("BP11-T01")]).toEqual([[4, 4], ["storm", "aura"]]);
    t.end().quick().play("opp:BP01-169");
    expect([t.stats("BP11-T01"), t.decision]).toMatchObject([[null, null], { type: "selectCards", candidateDefs: ["BP11-019", "BP04-112", "BP10-098"] }]);
    t.pick("BP10-098").end().activate("BP11-T01");
    expect([t.stats("BP11-T01"), t.keywords("BP11-T01")]).toEqual([[3, 3], ["storm", "aura"]]);
  });
});

describe("lost abilities and Boxed followers", () => {
  it("changed values, given traits and a Stand Trigger's 'can't attack leaders' are no abilities: they stay (CP04-T08 Q1, BP11-018 Q5, CP03-072 Q1)", () => {
    // CP04-055 (2/2) equips a CP04-T08: "when a follower equips this": +2/+2. BP02-T07 gives +0/+1 and the Armed trait.
    const t = d({ me: { hand: ["CP04-055", "MUTE"], playPoints: 9, maxPlayPoints: 9 }, opp: { field: ["V5"] } });
    expect(settle(t.play("CP04-055")).play("MUTE").pick("CP04-055").stats("CP04-055")).toEqual([4, 4]);
    const armed = d({ me: { field: ["BP01-081", "BP02-T07"], hand: ["MUTE"] } }).activate("BP02-T07").play("MUTE");
    expect([armed.stats("BP01-081"), armed.game.reader().info(armed.id("BP01-081")).traits]).toEqual([[2, 3], ["ドラゴニュート", "武装"]]);
    // CP03-072 "can't attack" loses its abilities with the Trigger that refreshed it: only leaders stay forbidden (CR 14.4.5.1.3.3).
    const stand = d({ me: { ...VG, field: ["CP03-072", "CP03-086"], deck: ["CP03-017"] }, opp: { field: [{ card: "V5", engaged: true }] } });
    expect(stand.attack("CP03-086", "opp:leader").yes().pick("CP03-072").attackTargets("CP03-072")).toEqual(["V5"]);
  });

  it("a Boxed follower has everything back when the state ends, what it was given and its damage too, also if it was no follower meanwhile (BP16-093 Q3, Q4, BP11-018 Q4)", () => {
    // CR 5.31.2, 5.25.2.1 — it is a follower by its own ability: an amulet while Boxed; +1/+1, 1 damage and the given Ward wait.
    // It was engaged already when the ability selected it (1.3.2.1).
    const t = d({
      me: { field: [{ card: "BP16-093", counters: { prayer: 4 }, damage: 1, engaged: true }], hand: ["BP10-098", "BP01-149"], deck: n(1) },
      opp: { field: ["BP11-018"], deck: n(2) },
    });
    const state = () => [t.game.reader().info(t.id("BP16-093")).type, t.stats("BP16-093"), t.keywords("BP16-093"), t.engaged("BP16-093")];
    t.play("BP10-098").pick("BP16-093").play("BP01-149").end().activate("opp:BP11-018").end();
    expect(state()).toEqual(["amulet", [null, null], [], true]);
    t.end();
    expect(state()).toEqual(["follower", [6, 5], ["ward"], true]);
  });

  it("Drive, Single Drive and the Rush of a race come back when the follower is no longer Boxed (BP11-018 Q1)", () => {
    // BP11-018: engage an enemy follower; Boxed until the end of its controller's next turn.
    for (const [card, state, keywords] of [
      ["CP03-019", { rode: true }, ["drive", "singleDrive", "rush"]],
      ["CP01-007", { racing: 1 }, ["rush"]],
    ] as const) {
      const t = d({ me: { field: ["BP11-018"], deck: n(2, "V1") }, opp: { ...VG, field: [{ card, ...state }], deck: n(2, "V1") } }).activate("BP11-018");
      expect([t.keywords(`opp:${card}`), t.engaged(`opp:${card}`)]).toEqual([[], true]);
      expect(t.end().keywords(`opp:${card}`)).toEqual([]);
      expect(t.end().keywords(`opp:${card}`)).toEqual(keywords);
    }
  });
});

describe("extra and skipped turns", () => {
  /** Whose the next 3 turns are after `copies` of BP01-057 (an extra turn each) and BP05-086's evolving for the next turn being skipped. */
  const turnsAfterShifts = (copies: number) => {
    const t = d({
      me: { field: ["BP05-086"], evolveDeck: ["BP05-087"], hand: n(copies, "BP01-057"), cemetery: n(12 * copies, "KILL"), deck: n(4), playPoints: 7 * copies },
      opp: { field: ["V5"], deck: n(4) },
    });
    if (copies === 2) t.play("BP01-057").choose("banish10").pick(...n(10, "KILL"));
    t.play("BP01-057").pick(...n(10, "KILL")).evolve("BP05-086");
    return [1, 2, 3].map(() => {
      t.end();
      if (t.decision?.type === "selectCards") t.none(); // evolved it has Ward: not engaged
      return t.game.state.activePlayer;
    });
  };

  it("an extra turn taken in an extra turn is taken too; the turn that is skipped can be an extra one (BP01-057 Q2, BP05-086 Q1)", () => {
    // CR 5.28.1
    const t = d({ me: { hand: ["BP01-057", "BP01-057"], cemetery: n(20, "KILL"), deck: n(4), playPoints: 10 }, opp: { deck: ["V1"] } });
    const turn = () => [t.game.state.turn, t.game.state.activePlayer];
    expect([turn(), t.play("BP01-057").pick(...n(10, "KILL")).end() && turn()]).toEqual([[5, 0], [6, 0]]);
    expect([t.play("BP01-057").pick(...n(10, "KILL")).end() && turn(), t.end() && turn()]).toEqual([[7, 0], [8, 1]]);
    // CR 5.26.2 — BP05-086 evolves for the next turn being skipped.
    expect(turnsAfterShifts(1)).toEqual([1, 0, 1]);
  });

  it("an extra turn that is skipped doesn't delay the other one: it still comes before the opponent's turn (BP05-086 Q1, BP01-057 Q2)", () => {
    // CR 5.26.1, 5.28.1.1
    expect(turnsAfterShifts(2)).toEqual([0, 1, 0]);
  });

  it("a player's turn count is the turns that they have begun: a skipped one isn't counted, an extra one is (BP22-092 Q3, BP22-092 Q2)", () => {
    // BP22-092 costs 9, less the turn count. CR 3.3.2.1 — BP05-086 evolves for the next turn being skipped, its owner's turn 5 comes after two of the opponent's.
    const skip = d({
      me: { field: ["BP05-086"], evolveDeck: ["BP05-087"], hand: ["BP22-092"], deck: n(3), turnsPassed: 4, playPoints: 0, maxPlayPoints: 4 },
      opp: { field: ["V5"], deck: n(3) },
    });
    const turn = (t: Driver) => [t.game.state.activePlayer, me(t).turnsPassed, t.pp()];
    expect([skip.evolve("BP05-086").end().none() && turn(skip), skip.end() && turn(skip), skip.end() && turn(skip)]).toEqual([
      [1, 4, 0],
      [1, 4, 0],
      [0, 5, 6],
    ]);
    expect(skip.play("BP22-092").pp()).toBe(2);
    // CR 3.3.2.2
    const extra = d({
      me: { hand: ["BP01-057", "BP22-092"], cemetery: n(10, "KILL"), deck: n(2), turnsPassed: 6, playPoints: 7 },
      opp: { field: ["V5"], deck: ["V1"] },
    });
    expect([extra.play("BP01-057").end() && turn(extra), extra.play("BP22-092").pp()]).toEqual([[0, 7, 8], 6]);
  });
});

describe("Union Burst abilities and equipment (CR 14.5)", () => {
  // CP04-097 Clear: whenever a Union Burst ability of another follower on your field is executed, 1 damage to the enemy leader.
  const CLEAR = "CP04-097";
  /** CP04-113 evolves into CP04-114 after two Union Bursts (CP04-105: leader +2 each): execute one of `target`'s without its cost. */
  const ameth = (target: string | FieldCardSpec, before: (t: Driver) => Driver = (t) => t, me: DriveSpec["me"] = {}) => {
    const t = d({ me: { ...PRI, field: ["CP04-113", target], evolveDeck: ["CP04-114"], hand: ["CP04-105", "CP04-105", "MUTE"], playPoints: 5, ...me }, opp: { field: ["V5", "V5"] } });
    before(settle(t.play("CP04-105")).play("CP04-105")).evolve("CP04-113");
    if (t.decision?.type === "choose") t.choose(t.decision.options[1]!.id);
    return t.pick(typeof target === "string" ? target : target.card);
  };
  const mute = (card: string) => (t: Driver) => t.play("MUTE").pick(card);

  it("a Union Burst ability that was played is executed even if nothing comes of it; one that wasn't played isn't (CP04-104 Q1, CP04-096 Q1, CP04-093 Q1, CP04-112 Q1, CP04-008 Q1)", () => {
    const played = (card: string, me: DriveSpec["me"] = {}) => d({ me: { ...PRI, playPoints: 7, hand: [card], ...me, field: [CLEAR, ...(me.field ?? [])] } }).play(card);
    const evolved = (card: string, into: string, me: DriveSpec["me"], opp: DriveSpec["opp"] = {}) =>
      d({ me: { ...PRI, evolveDeck: [into], ...me, field: [card, CLEAR, ...(me!.field ?? [])] }, opp }).evolve(card);
    // X chosen as 0: no amulet engaged, no target (CR 10.6.2.3.2).
    const zero = evolved("CP04-103", "CP04-104", { field: ["AMULET"], playPoints: 2 }, { field: ["V5"] }).yes().none().none();
    expect([zero.engaged("AMULET"), zero.stats("opp:V5"), zero.leader("opp")]).toEqual([false, [5, 5], 19]);
    // A full field: the selected follower stays in the cemetery (CR 4.4.4.2).
    const full = evolved("CP04-095", "CP04-096", { field: n(3, "V1"), cemetery: ["CP04-001"], playPoints: 2 }).yes();
    expect([full.cemetery(), full.leader("opp")]).toEqual([["CP04-001"], 19]);
    // Nothing found although there is an amulet (CR 4.1.2.2); none selected from an empty cemetery; no enemy to divide damage between.
    const unfound = played("CP04-093", { deck: ["AMULET"] }).none();
    expect([unfound.hand(), unfound.leader("opp"), played("CP04-112").leader("opp"), played("CP04-111").leader("opp")]).toEqual([[], 19, 19, 19]);
    // The cost not paid, or no target to select: not executed (CR 14.5.1.3).
    const makoto = (opp: string[]) => d({ me: { ...PRI, field: [CLEAR, "V1"], hand: ["CP04-008"], playPoints: 2 }, opp: { field: opp } }).play("CP04-008");
    expect([makoto(["V5"]).no().leader("opp"), makoto([]).leader("opp"), makoto(["V5"]).yes().flush().leader("opp")]).toEqual([20, 20, 17]);
  });

  it("a Union Burst Fanfare or On Evolve ability is a Fanfare or On Evolve ability: 'they don't trigger' stops it, so nothing is executed (ECP01-010 Q1)", () => {
    // ECP01-010: opponents' Fanfare and On Evolve abilities don't trigger. CR 14.5.1.1.1.
    const t = d({ me: { ...PRI, hand: ["CP04-105", "CP04-105", "MUTE"], field: ["CP04-097", "CP04-116"], evolveDeck: ["CP04-117"], playPoints: 5 }, opp: { field: ["ECP01-010"] } });
    t.play("CP04-105").evolve("CP04-116");
    expect([t.leader(), t.leader("opp"), t.engaged("opp:ECP01-010")]).toEqual([20, 20, false]);
    settle(t.play("MUTE").pick("opp:ECP01-010").play("CP04-105"));
    expect([t.leader(), t.leader("opp")]).toEqual([22, 19]);
  });

  it("the follower whose Union Burst is executed doesn't see it as another follower's, only the one that executes it (CP04-114 Q13)", () => {
    // CP04-004: Union Burst Fanfare, 4 damage and the top card into the EX area; another follower's Union Burst: the top card into the EX area.
    const t = ameth("CP04-004", undefined, { deck: n(6, "V1"), playPoints: 5 });
    settle(t.pick("opp:V5"));
    expect([t.ex().length, triggered(t, "CP04-004")]).toEqual([4, 3]); // two CP04-105, Ameth's and its own effect
  });

  it("a Union Burst ability the follower has lost can't be executed, an equipment token's neither (CP04-114 Q5, Q7, Q8, Q9)", () => {
    // CP04-001: Union Burst Fanfare, leader +1. CP04-T04 gives "Union Burst Activate (1), engage this: each 1-cost follower +1/+0".
    expect(ameth("CP04-001").leader()).toBe(25);
    expect(ameth({ card: "CP04-001", evolvedInto: "CP04-002" }).leader()).toBe(24); // CR 5.16.2.2
    expect(ameth("CP04-001", mute("CP04-001")).leader()).toBe(24);
    const queen = { card: "CP04-095", equipped: ["CP04-T04"] };
    const t = ameth(queen);
    expect([t.stats("CP04-095"), t.engaged("CP04-095"), t.pp()]).toEqual([[2, 1], false, 0]);
    expect(ameth(queen, mute("CP04-095")).stats("CP04-095")).toEqual([1, 1]);
  });

  it("two copies of an equipment token are both linked and both work (CP04-114 Q11)", () => {
    // CP04-058: Union Burst Fanfare — draw, discard; with Overflow, equip a CP04-T09 (Storm; Strike: 3 damage to up to 2).
    const t = settle(ameth({ card: "CP04-058", equipped: ["CP04-T09"] }, undefined, { deck: n(3, "V1"), maxPlayPoints: 7, playPoints: 5 }));
    expect(t.zone("me", "equipmentZone")).toEqual(["CP04-T09", "CP04-T09"]);
    t.attack("CP04-058", "opp:leader").pending().pick("opp:V5", "opp:V5").pick("opp:V5", "opp:V5");
    expect([t.cemetery("opp"), t.leader("opp")]).toEqual([["V5", "V5"], 18]);
  });
});

describe("races and Drive (CR 14.2, 14.4)", () => {
  it("racing 3 times is 3 races for every ability that waits for a race (CP01-032 Q1, CP01-082 Q2)", () => {
    // CP01-042 (4/4) races 3 times: its On Race, +2/+1; CP01-082: +1/+1 to a follower that races; CP01-032: another one races. CR 14.2.3.1.
    const t = d({ me: { field: ["CP01-042", "CP01-082", "CP01-032"], evolveDeck: n(3, CARROT), deck: n(4, "V1"), playPoints: 3 } });
    settle(t.activate("CP01-042", 2));
    expect([t.stats("CP01-042"), triggered(t, "CP01-042"), triggered(t, "CP01-032")]).toEqual([[13, 10], 3, 3]);
  });

  it("serving a Carrot is not playing a spell (CP01-027 Q3)", () => {
    // CP01-027: whenever you play a spell, an enemy follower gets -1/-1. The Carrot is put into the race zone as a cost (CR 14.2.2.3).
    const t = d({ me: { field: ["CP01-027", "CP01-032"], hand: ["BUFF-SOME"], evolveDeck: [CARROT], playPoints: 1 }, opp: { field: ["V5"] } }).activate("CP01-027");
    expect([t.keywords("CP01-027"), t.stats("opp:V5")]).toEqual([["rush"], [5, 5]]);
    expect(t.play("BUFF-SOME").none().stats("opp:V5")).toEqual([4, 4]);
  });

  it("'whenever a follower drive checks' triggers for each check of Twin Drive, after both; 'whenever you drive check a Trigger' only if it is resolved (CP03-039 Q1, Q2, CP03-072 Q2)", () => {
    // CP03-039: +1 attack for each drive check. CP03-072: loses all abilities when a Trigger is resolved. CR 10.7.1, 14.4.5.1.4, 14.4.6.3.
    const t = d({ me: { ...VG, field: ["CP03-106", "CP03-039", "CP03-072"], deck: ["CP03-018", "CP03-018", "V1"], leaderDefense: 10 } });
    t.attack("CP03-106", "opp:leader").yes();
    expect([t.leader(), t.stats("CP03-106"), t.decision]).toMatchObject([13, [4, 4], { type: "confirm", reason: "driveTrigger" }]);
    settle(t.no());
    expect([t.leader(), t.leader("opp"), triggered(t, "CP03-039"), triggered(t, "CP03-072")]).toEqual([13, 14, 2, 1]);
    const no = d({ me: { ...VG, field: ["CP03-086", "CP03-072"], deck: ["CP03-018", "V1"] } }).attack("CP03-086", "opp:leader").no();
    expect([triggered(no, "CP03-072"), no.attackTargets("CP03-072")]).toEqual([0, []]);
  });
});
