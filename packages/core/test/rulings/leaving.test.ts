import { describe, expect, it } from "vitest";
import type { DriveSpec, Driver } from "../../src/testing";
import { FAIRY, PRI, PUPPET, STEED, VAL, banished, cast, d, main, n, next, settle, triggered } from "./setup";

// Cards that leave the field: what triggers, what stays.

describe("what triggers as a card leaves", () => {
  // CR 10.7.4.1.2, 5.25.1 — BP05-001 changes the enemy V5 into an amulet, which is then put into the cemetery; `mine`, `theirs`: who watches.
  const amuletLeaves = (mine: string[], theirs: string[]) => {
    const t = d({ me: { hand: ["BP05-001", "GO"], field: mine, cemetery: n(3, "BP05-001"), playPoints: 5 }, opp: { field: ["V5", "V1", ...theirs] } });
    return cast(t.play("BP05-001").pick("opp:V5"), "GO", "opp:V5");
  };
  /** A vehicle is destroyed while it is maneuvered (CR 5.32). */
  const vehicleDestroyed = (hand: string[], field: string[]) =>
    d({ me: { field: [VAL, "V1", "V1", ...field], hand: ["BREAK", ...hand], playPoints: 4 }, opp: { field: ["V5"] } }).activate(VAL).play("BREAK").pick(VAL);

  it("a follower buried as a cost has been put from the field into the cemetery (BP05-076 Q2, BP13-108 Q3)", () => {
    // CR 10.4.2, 10.7.2 — both abilities that wait for it.
    const t = d({ me: { field: ["BP01-109", "BP05-076", "BP13-108"], cemetery: ["V3"] } }).activate("BP01-109").flush();
    expect([t.hand(), t.stats("BP05-076"), t.leader("opp")]).toEqual([["V3"], [3, 3], 19]);
  });

  it("burying is not destroying: a follower that can't be destroyed by abilities is buried and can pay costs, and 'when destroyed' doesn't see it (BP06-022 Q1, BP06-079 Q3, BP22-088 Q1, CP01-066 Q1)", () => {
    // BP01-106 waits for an enemy follower being destroyed (CR 5.6, 5.34); BP02-089 also has Aura, which forbids only selecting (12.15.2).
    const devil = { card: "BP01-105", evolvedInto: "BP01-106" };
    const yuzuki = d({ me: { field: [devil], hand: ["BP06-079"], playPoints: 6 }, opp: { field: ["BP02-089"] } }).play("BP06-079");
    expect([yuzuki.field("opp"), yuzuki.cemetery("opp"), yuzuki.leader(), yuzuki.leader("opp")]).toEqual([[], ["BP02-089"], 20, 20]);
    expect(cast(d({ me: { field: ["BP22-088"], hand: ["GO"] }, opp: { field: ["BP02-089"] } }), "GO", "BP22-088").field("opp")).toEqual([]);
    const mcqueen = d({ me: { field: ["BP02-091"], hand: ["CP01-066"], playPoints: 4, universe: "umamusume" } }).play("CP01-066").none().yes();
    expect([mcqueen.cemetery(), mcqueen.leader("opp")]).toEqual([["BP02-091"], 17]);
    // Destroyed at the same time as two enemy followers, it sees both, not its own side's; BP02-089 stays (CR 10.7.4.2, 1.3.3).
    const all = d({ me: { field: [devil, "V1"], hand: ["ALL-BREAK"] }, opp: { field: ["V5", "V3", "BP02-089"] } }).play("ALL-BREAK").flush();
    expect([all.field(), all.field("opp"), all.leader(), all.leader("opp")]).toEqual([[], ["BP02-089"], 22, 18]);
  });

  it("BP15-006 also triggers for a token follower that leaves together with it (CR 10.7.4.2, as BP13-108 Q1, BP19-074 Q1)", () => {
    const t = d({ me: { field: ["BP15-006", PUPPET], hand: ["OWN-GO"] }, opp: { field: ["V5"] } }).play("OWN-GO").flush();
    expect(t.stats("opp:V5")).toEqual([4, 4]);
  });

  it("a card that leaves the field together with cards that leave the EX area still triggers (CR 10.7.4.2, as BP08-003 Q1, BP13-108 Q1)", () => {
    const t = d({ me: { field: ["BP22-017"], ex: ["V1", "V3"], hand: ["BP13-107"], deck: n(10), playPoints: 8 }, opp: { deck: n(10) } }).play("BP13-107").flush();
    expect(t.ex()).toEqual([FAIRY, FAIRY]);
  });

  it("a card that leaves the field together with what is put into the EX area still triggers (CR 10.7.4.2, as BP08-003 Q1, BP18-004 Q1)", () => {
    // BP09-005_back puts BP11-008 and a Mount card into the EX area at the same time: 3 damage to an enemy follower.
    const t = d({ me: { field: ["BP09-004", "BP11-008", STEED], evolveDeck: ["BP09-005"], playPoints: 1 }, opp: { field: ["V5"] } });
    t.evolve("BP09-004", { into: "BP09-005_back" }).pick("BP11-008", STEED).flush();
    expect(t.stats("opp:V5")).toEqual([5, 2]);
  });

  it.each<{ what: string; run: () => unknown; expected: unknown }>([
    { what: "an enemy follower changed into an amulet isn't one (BP22-025)", run: () => triggered(amuletLeaves(["BP22-025"], []), "BP22-025"), expected: 0 },
    { what: "nor is one of yours (BP04-122: no counter)", run: () => amuletLeaves([], ["BP04-122"]).counters("opp:BP04-122", "soul"), expected: 0 },
    { what: "that is an amulet of yours (BP04-108)", run: () => triggered(amuletLeaves([], ["BP04-108"]), "BP04-108"), expected: 1 },
    { what: "a vehicle destroyed while maneuvered was a destroyed follower (BP02-033: 4 damage)", run: () => vehicleDestroyed(["BP02-033"], []).play("BP02-033").stats("opp:V5"), expected: [5, 1] },
    { what: "and one put from the field into the cemetery (BP04-122: a counter)", run: () => vehicleDestroyed([], ["BP04-122"]).counters("BP04-122", "soul"), expected: 1 },
    {
      what: "so is an amulet that is a follower by its own ability (BP16-093 Q8)",
      run: () => {
        const t = cast(d({ me: { field: [{ card: "BP16-093", counters: { prayer: 4 } }, "BP18-095", "BP04-108"], hand: ["GO"] } }), "GO", "BP16-093");
        return [triggered(t, "BP18-095"), triggered(t, "BP04-108")];
      },
      expected: [1, 0],
    },
    {
      what: "a card that a text names is that card, whatever its type (BP08-003's Puppet)",
      run: () => {
        const t = d({ me: { hand: ["BP05-001"], cemetery: n(3, "BP05-001"), playPoints: 5 }, opp: { field: ["BP08-003", PUPPET], hand: ["GO"], deck: n(1) } });
        return cast(t.play("BP05-001").pick(`opp:${PUPPET}`).end(), "opp:GO", `opp:${PUPPET}`).ex("opp"); // "once on each of your turns"
      },
      expected: ["BP08-T01"],
    },
  ])("a card leaves the field as what it was there (BP07-005 Q1, BP05-001 Q1): $what", ({ run, expected }) => {
    expect(run()).toEqual(expected);
  });

  it("'a follower with Ward' that leaves the field is one that had it there, also given by another card, but not one that had lost it (BP06-090 Q2, Q3)", () => {
    // CR 10.7.4.1.2 — reserved, destroyed on its own player's turn; then one that the opponent has Boxed.
    const given = d({ me: { field: ["BP06-090", "V1"], hand: ["BP01-149", "QUICK-SAC"] } }).play("BP01-149").pick("V1").play("QUICK-SAC").pick("V1");
    expect(given.leader("opp")).toBe(19);
    const lost = d({ turn: 6, me: { field: ["BP06-090", "WARD"], hand: ["QUICK-SAC"], deck: n(1) }, opp: { field: ["BP11-018"], deck: n(1) } });
    lost.activate("opp:BP11-018").pick("WARD").end().quick().play("QUICK-SAC").pick("WARD");
    expect([lost.cemetery(), lost.leader("opp")]).toEqual([["WARD", "QUICK-SAC"], 20]);
  });

  it.each([
    ["BP02-015", { me: { field: ["BP02-014", "SNARE"], evolveDeck: ["BP02-015"], playPoints: 1 }, opp: { field: ["V5"] } }, (t: Driver) => t.evolve("BP02-014"), 2],
    ["BP09-031", { me: { hand: ["BP09-031"], field: ["SNARE"], playPoints: 3 }, opp: { field: ["V5"] } }, (t: Driver) => t.play("BP09-031"), 3],
  ] as [string, DriveSpec, (t: Driver) => Driver, number][])("%s: 'this follower's attack' is the one it had when it left the field (CR 10.11.1, CSD03b-010 Q1)", (_def, spec, act, defense) => {
    const t = act(d(spec)).pending("SNARE").flush();
    expect(t.stats("opp:V5")).toEqual([5, defense]);
  });

  it("a card that lost its abilities has no Last Words, those it was given before neither; given later or twice, they work (BP11-041 Q3, BP11-018 Q8, BP13-119 Q1)", () => {
    // BP13-119 gives Last Words: leader +2 and a card (CR 10.7.2, 5.31.2.1); LW-DRAW has Last Words of its own: a card.
    const after = (...spells: string[]) => {
      const t = d({ me: { field: ["LW-DRAW"], hand: [...spells, "BREAK"], deck: n(5), playPoints: 2 } });
      for (const id of [...spells, "BREAK"]) t.play(id);
      t.flush();
      return [t.leader(), t.hand().length];
    };
    expect(after("MUTE")).toEqual([20, 0]);
    expect(after("BP13-119", "MUTE")).toEqual([20, 0]);
    expect(after("MUTE", "BP13-119")).toEqual([22, 1]);
    expect(after("BP13-119", "BP13-119")).toEqual([24, 3]);
  });

  it("'when this is returned to hand' triggers whoever returned it, but not if its abilities were lost then (BP03-005 Q1, BP11-018 Q7, BP11-041 Q2, CP04-004 Q1)", () => {
    // BP03-005: when returned, you may put a Forestcraft follower costing 2 or less from your hand onto your field. The opponent
    // returns it in their turn; CP04-001's Union Burst Fanfare (leader +1) is executed then, which CP04-097 sees (1 damage).
    const t = d({ me: { ...PRI, field: ["BP03-005", "CP04-097"], hand: ["CP04-001"], deck: ["V1"] }, opp: { hand: ["BACK"], deck: ["V1"] } }).end();
    settle(t.play("opp:BACK").pick("BP03-005").yes().pick("CP04-001"));
    expect([t.field(), t.hand(), t.leader(), t.leader("opp")]).toEqual([["CP04-097", "CP04-001"], ["BP03-005"], 21, 19]);
    // CR 10.7.4.1.2: boxed (BP11-018) or without abilities for the turn (BP11-041) when it left.
    const lost = (how: (t: Driver) => Driver) => {
      const u = d({ me: { hand: ["BACK", "BP11-041"], field: ["BP11-018"] }, opp: { field: ["BP03-005"], hand: ["BP03-014"] } });
      how(u).play("BACK").pick("opp:BP03-005");
      return [u.decision?.type, u.hand("opp")];
    };
    expect(lost((u) => u.activate("BP11-018"))).toEqual(["mainPhase", ["BP03-014", "BP03-005"]]);
    expect(lost((u) => u.play("BP11-041"))).toEqual(["mainPhase", ["BP03-014", "BP03-005"]]);
  });

  it("a follower banished instead was not buried 'this way' (CR 10.10.1.1, BP18-061 Q2)", () => {
    // BP17-040 buries my Machina followers that cost 6 or more, for one that costs 6 a token; their BP18-061 has mine banished instead.
    const t = d({ me: { hand: ["BP17-040"], field: ["BP07-103"], playPoints: 0 }, opp: { field: ["BP18-061"] } }).play("BP17-040");
    expect([t.field(), t.cemetery(), banished(t)]).toEqual([["BP17-040"], [], ["BP07-103"]]);
  });

  it("a cost whose process is replaced is paid all the same (BP18-061 Q1, Q2)", () => {
    // BP12-083 pays by being buried; the opponent's BP18-061 has it banished instead (CR 10.6.2.5.2, 10.10.1): no Last Words either.
    const t = d({ me: { field: ["BP12-083"], deck: n(3), playPoints: 1 }, opp: { field: ["BP18-061", "V5"] } }).activate("BP12-083");
    expect([t.cemetery(), banished(t), t.field("opp"), main(t)]).toEqual([["V1", "V1"], ["BP12-083"], ["BP18-061", "V5"], true]);
  });
});

describe("what stays and what ends", () => {
  it("what an effect gave without a duration lasts until the card leaves its zone; the card that comes back is a new one, without its counters too (BP04-108 Q1, BP02-030 Q1, BP03-073 Q4, BP05-001 Q3, BP15-021 Q2)", () => {
    // CR 10.9.2, 4.1.4 — BP04-108: +2/+2 and Assail when an amulet leaves, once per turn; two turns later it still has them.
    const t = d({ me: { field: ["BP04-108", "AMULET", "AMULET"], hand: ["GO", "BACK", "BACK"], deck: n(3), playPoints: 5, maxPlayPoints: 5 }, opp: { deck: n(3) } });
    cast(t, "GO", "AMULET").end().end();
    expect([t.stats("BP04-108"), t.keywords("BP04-108")]).toEqual([[7, 7], ["rush", "assail"]]);
    cast(t, "BACK", "BP04-108").play("BP04-108");
    expect([t.stats("BP04-108"), t.keywords("BP04-108")]).toEqual([[5, 5], ["rush"]]);
    expect(cast(t, "BACK", "AMULET").stats("BP04-108")).toEqual([7, 7]); // a new card's ability may trigger again this turn
    // Changed into an amulet by BP05-001, BP01-107 comes back by its Last Words as a follower.
    const m = d({ me: { hand: ["BP05-001", "GO"], cemetery: n(3, "BP05-001"), playPoints: 5 }, opp: { field: ["BP01-107"] } }).play("BP05-001");
    const type = () => m.game.reader().info(m.id("opp:BP01-107")).type;
    expect(type()).toBe("amulet");
    cast(m, "GO", "opp:BP01-107").yes();
    expect([m.field("opp"), type(), m.leader("opp")]).toEqual([["BP01-107"], "follower", 17]);
    // BP15-021 collects counters; its Last Words put it into the EX area, where it has none.
    const samurai = cast(d({ me: { field: [{ card: "BP15-021", counters: { fightingSpirit: 2 } }], hand: ["GO"] } }), "GO", "BP15-021");
    expect([samurai.ex(), samurai.counters("BP15-021", "fightingSpirit")]).toEqual([["BP15-021"], 0]);
  });

  it("a Fanfare and Last Words waiting together are played in either order, each for the card that left (BP08-071 Q5, BP11-071 Q1, Q2, Q3)", () => {
    // BP08-071 puts BP11-071 onto the field and destroys it: both abilities wait, the card is in the cemetery (CR 10.7.3.1, 10.7.7).
    const nephthys = () => d({ me: { hand: ["BP08-071"], deck: ["BP11-071", "V1"], cemetery: [...n(9), "BP11-008"], playPoints: 7 } }).play("BP08-071").pick("BP11-071");
    // The Fanfare first, for the card itself: a new card comes back (CR 4.1.4), which the old one's Last Words don't move.
    const itself = next(next(nephthys(), "BP11-071", 0).pick("BP11-071").yes(), "BP11-071", 1);
    expect([itself.field(), itself.ex()]).toEqual([["BP08-071", "BP11-071"], []]);
    expect(itself.no().field()).toEqual(["BP08-071", "BP11-071"]); // the new card's own Fanfare
    // The Fanfare first, for another card: not on the field, it isn't banished for it, and its Last Words move it.
    const other = next(nephthys(), "BP11-071", 0).pick("BP11-008").yes();
    expect([other.field(), other.ex(), banished(other), main(other)]).toEqual([["BP08-071", "BP11-008"], ["BP11-071"], [], true]);
    // Last Words first: in the EX area it can no longer be selected in the cemetery.
    const last = next(nephthys(), "BP11-071", 1).yes();
    expect([last.field(), last.ex(), banished(last)]).toEqual([["BP08-071", "BP11-008"], ["BP11-071"], []]);
  });

  it("a given ability, a duration and 'when it ... this turn' stay when the card they come from has left (BP08-106 Q1, CP04-045 Q1, BP15-058 Q4, BP22-049 Q1, BP15-001 Q1)", () => {
    // CR 10.2.1.2 — BP08-106 gives the follower it summons an ability to go back to the hand at the end: that follower's own ...
    const summon = (hand: string[], playPoints: number) => d({ me: { hand: ["BP08-106", "V3", ...hand], deck: n(3), playPoints, maxPlayPoints: 10 }, opp: { deck: n(3) } }).play("BP08-106").pick("V3");
    const gone = cast(summon(["GO"], 6), "GO", "BP08-106").end();
    expect([gone.field(), gone.hand()]).toEqual([[], ["V3"]]);
    // ... but not that of the new card, when it went back earlier and is played again (CR 4.1.4, 10.9.2).
    const again = cast(summon(["BACK"], 10), "BACK", "V3").play("V3").end();
    expect(again.field()).toEqual(["BP08-106", "V3"]);
    // CP04-045 gives such an ability to a card in the EX area.
    const kyoka = d({ me: { hand: ["CP04-045", "GO"], cemetery: ["CP04-018"], deck: n(1), playPoints: 2, universe: "princessConnect" }, opp: { deck: n(1) } }).play("CP04-045");
    expect(kyoka.ex()).toEqual(["CP04-018"]);
    expect([cast(kyoka, "GO", "CP04-045").end().ex(), kyoka.cemetery()]).toEqual([[], ["CP04-045", "GO", "CP04-018"]]);

    // CR 10.2.1.2 — effects with a duration: BP15-058 for the opponent's next turn (+1 to play), BP22-049 for this turn (-3).
    const filene = cast(d({ me: { hand: ["BP15-058", "GO"], deck: n(1), playPoints: 7, maxPlayPoints: 7 }, opp: { hand: ["V1"], deck: n(1) } }).play("BP15-058"), "GO", "BP15-058").end();
    const before = filene.pp("opp");
    expect(before - filene.play("opp:V1").pp("opp")).toBe(2);
    const golem = cast(d({ me: { field: ["BP22-049"], ex: ["BP16-T01"], hand: ["GO"], playPoints: 3 } }).activate("BP22-049"), "GO", "BP22-049");
    expect([golem.pp(), golem.canPlay("BP16-T01")]).toEqual([0, true]);

    // CR 10.7.5 — a delayed trigger: BP15-001 left before, or leaves together with the follower it watches; one per activation;
    // not when the follower leaves in another way.
    const watched = (spells: string[], sources = 1) => {
      const t = d({ me: { field: n(sources, "BP15-001"), hand: spells }, opp: { field: ["V5"] } });
      for (let i = 0; i < sources; i++) t.activate("BP15-001");
      spells.forEach((id, i) => cast(t, id, i === spells.length - 1 ? "opp:V5" : "BP15-001"));
      return t.flush().ex().length;
    };
    expect([watched(["GO", "GO"]), watched(["ALL-GO"]), watched(["BREAK"], 2), watched(["OUT"]), watched(["BACK"])]).toEqual([1, 1, 2, 0, 0]);
  });

  it("'while this is on the field' ends as its card leaves, also in the middle of the effect that removes it (BP05-108 Q8, BP14-090 Q4, BP12-082 Q4)", () => {
    // BP05-108: its leader takes no ability damage; BP01-073 destroys a follower, then deals 3 damage to its leader (CR 10.3.5, 10.6.2.8.2).
    const embrace = (target: string) => d({ me: { hand: ["BP01-073"], cemetery: n(10, "BP01-073"), playPoints: 4 }, opp: { field: ["BP05-108", "V5"] } }).play("BP01-073").pick(`opp:${target}`).leader("opp");
    expect([embrace("BP05-108"), embrace("V5")]).toEqual([17, 20]);
    // BP14-090: 1 damage less to its leader; BP13-090 banishes a follower, then deals 3 damage to its leader.
    const jatelant = (target: string) => d({ me: { hand: ["BP13-090"], cemetery: n(2, "AMULET"), playPoints: 6 }, opp: { field: ["BP14-090", "V5"] } }).play("BP13-090").yes().pick(`opp:${target}`).leader("opp");
    expect([jatelant("BP14-090"), jatelant("V5")]).toEqual([17, 18]);
    // BP12-082 takes at most 1 damage while BP07-072 is there: 2 damage destroy it once that one has left.
    const t = d({ me: { hand: ["BP01-071", "BP01-071", "GO"], playPoints: 4 }, opp: { field: ["BP07-072", "BP12-082"] } }).play("BP01-071").pick("opp:BP12-082");
    expect(t.stats("opp:BP12-082")).toEqual([1, 2]);
    expect(cast(t, "GO", "opp:BP07-072").play("BP01-071").field("opp")).toEqual([]);
  });
});
