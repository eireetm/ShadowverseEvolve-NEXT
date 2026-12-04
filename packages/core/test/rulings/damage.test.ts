import { describe, expect, it } from "vitest";
import { ADVANCED, BAT, BEAR, EVOLVED, GINSETSU, d, n, settleYes, triggered } from "./setup";

// Damage, defense and destroying.

describe("what is damage", () => {
  it("-N defense and 'defense becomes N' are not damage: 'takes no damage' doesn't stop them, 'when this takes damage' doesn't trigger (BP12-006 Q1, BP04-087 Q1, BP16-T09 Q1)", () => {
    // CR 5.27.1, 5.27.2, 5.14.1 — -2/-2 in the quick window.
    const immune = d({ me: { field: ["BP12-006"], deck: n(1) }, opp: { hand: ["BP11-075"], playPoints: 1 } });
    immune.attack("BP12-006", "opp:leader").quick("opp:BP11-075");
    expect([immune.stats("BP12-006"), immune.leader("opp")]).toEqual([[4, 4], 16]);
    const fenrir = d({ me: { field: ["BP04-087"] }, opp: { field: ["V5"], hand: ["BP11-075"], playPoints: 1 } });
    fenrir.attack("BP04-087", "opp:leader").quick("opp:BP11-075");
    expect([fenrir.stats("BP04-087"), fenrir.stats("opp:V5")]).toEqual([[1, 3], [5, 5]]);
    // With "your leader takes no ability damage": a cost of -2 is paid and counts as lost defense (13.5.2.2); "defense becomes 1".
    const cost = d({ me: { field: ["BP05-108", "BP03-077"] } }).activate("BP03-077");
    expect([cost.leader(), cost.game.reader().sanguine(0)]).toEqual([18, true]);
    expect(d({ me: { ex: ["BP16-T09"], playPoints: 10 }, opp: { field: ["BP05-108"] } }).play("BP16-T09").leader("opp")).toBe(1);
  });

  it("a follower with negative attack deals no damage: nothing triggers, nothing can be added (BP04-017 Q1, BP16-082 Q1, BP06-074 Q4)", () => {
    // CR 1.3.2.2, 1.3.2.4 — the opponent's Quick spell gives the attacker -2/-2.
    const leader = d({ me: { field: ["BP16-082"] }, opp: { hand: ["BP11-075", "V1"], playPoints: 1 } });
    leader.attack("BP16-082", "opp:leader").quick("opp:BP11-075");
    expect([leader.stats("BP16-082"), leader.leader("opp"), leader.hand("opp")]).toEqual([[-1, 1], 20, ["V1"]]);
    // -1 attack and two "+1 damage": still no damage to add to.
    const more = d({ me: { field: [GINSETSU, GINSETSU] }, opp: { hand: ["BP11-075"], playPoints: 1 } });
    more.attack("BP06-073", "opp:leader").quick("opp:BP11-075").pick("BP06-073");
    expect([more.stats("BP06-073"), more.leader("opp")]).toEqual([[-1, 7], 20]);
    // In combat "whenever this takes damage" doesn't trigger; Bane still destroys (12.14.2.1).
    const fight = d({ me: { field: ["BP16-082"], leaderDefense: 10 }, opp: { field: [{ card: "BP08-059", engaged: true }], hand: ["BP11-075"], playPoints: 1 } });
    fight.attack("BP16-082", "opp:BP08-059").quick("opp:BP11-075");
    expect([fight.cemetery("opp"), fight.leader("opp")]).toEqual([["BP11-075", "BP08-059"], 20]);
  });

  it("damage changed to 0 isn't dealt: it triggers nothing and doesn't count as lost defense (BP10-076 Q5, Q6, BP06-074 Q6, CP04-026 Q2)", () => {
    // CR 1.3.2.2, 5.14.2 — 1 attack damage, -1: no discard.
    const t = d({ me: { field: ["BP16-082"] }, opp: { field: ["BP10-076"], hand: n(2) } }).attack("BP16-082", "opp:leader");
    expect([t.leader("opp"), t.hand("opp")]).toEqual([20, n(2)]);
    // "When this deals attack damage to an enemy leader, you win the game": not while the damage is prevented.
    const win = d({ me: { field: ["BP04-003"] }, opp: { hand: ["BP05-017"], playPoints: 1 } }).attack("BP04-003", "opp:leader").quick("opp:BP05-017");
    expect([win.game.result, win.leader("opp")]).toEqual([null, 20]);
    // "Whenever this deals combat damage, refresh it": the follower it fights takes none.
    const refresh = d({ me: { field: ["BP02-020"] }, opp: { field: ["BP06-021"] } }).attack("BP02-020", "opp:BP06-021");
    expect([refresh.field("opp"), refresh.engaged("BP02-020")]).toEqual([["BP06-021"], true]);
    // 1 damage to one's own leader, -1: it hasn't lost defense this turn (13.5.2.2).
    const own = (...also: string[]) => d({ me: { field: ["BP13-087", ...also], deck: n(1) } }).activate("BP13-087").game.reader().sanguine(0);
    expect([own(), own("BP10-076")]).toEqual([true, false]);
  });

  it("damage dealt one after the other is several damages, each looked at by itself (BP09-041 Q2, CP02-052 Q2)", () => {
    // CR 10.7.2.1 — three times 1 damage: "whenever this takes damage" three times.
    const t = d({ me: { hand: ["BP09-041"], cemetery: n(15, "KILL"), playPoints: 1 }, opp: { field: ["BP08-059"] } }).play("BP09-041").flush();
    expect([t.stats("opp:BP08-059"), t.leader("opp")]).toEqual([[2, 4], 23]);
    // 3 damage, then 2 more: neither is "at least 5 damage".
    const five = d({ me: { hand: ["BP05-033"], playPoints: 2 }, opp: { field: ["CP02-052"], cemetery: n(10), maxPlayPoints: 5 } }).play("BP05-033");
    expect([five.field("opp"), five.game.state.players[1].maxPlayPoints]).toEqual([[], 5]);
  });

  it("damage 'for every N cards' is dealt at once, 'and 1 more' after it (BP10-061 Q1, CP03-087 Q1)", () => {
    // CR 5.29.1. BP08-060 (4/6) and its leader get +1 defense whenever it takes damage: 2 damage for each 5 banished cards, 10 there.
    const every = settleYes(d({ me: { field: ["BP10-060"], evolveDeck: ["BP10-061"], banished: n(10), playPoints: 3 }, opp: { field: [{ card: "BP08-059", evolvedInto: "BP08-060" }] } }).evolve("BP10-060"));
    expect([every.stats("opp:BP08-059"), every.leader("opp")]).toEqual([[4, 3], 17]);
    // BP14-090 (3/7) takes 1 less of each damage: 3, then 2 more for 10 Shadow Paladin cards.
    const more = settleYes(d({ me: { field: ["CP03-086"], evolveDeck: ["CP03-087"], cemetery: n(10, "CP03-093"), playPoints: 1 }, opp: { field: ["BP14-090"] } }).evolve("CP03-086"));
    expect(more.stats("opp:BP14-090")).toEqual([3, 4]);
  });

  it("the attack an effect uses is the one now, and that of a card which has left the field its last one there (BP05-057 Q2, BP02-072 Q1, BP09-063 Q1)", () => {
    // CR 10.11.1. BP05-057 buries a follower as a cost: damage equal to its attack. Evolved 4/4, with +1/+1.
    const t = d({ me: { field: ["BP05-057", EVOLVED], hand: ["BUFF-SOME"] }, opp: { field: [{ card: "BP14-090" }] } }).play("BUFF-SOME").pick("EVOLVER");
    expect(t.activate("BP05-057").pick("opp:BP14-090").stats("opp:BP14-090")).toEqual([3, 3]); // 7 - (5 - 1)
    // BP02-072, On Evolve: destroy an enemy follower, your leader gets its attack as defense.
    const dealer = d({ me: { field: ["BP02-071"], evolveDeck: ["BP02-072"], deck: n(2), playPoints: 2 }, opp: { field: [EVOLVED] } }).evolve("BP02-071");
    expect(dealer.leader()).toBe(24);
  });

  it("Drain heals once, by what the attack has dealt after all changes, not for a Strike's damage (SD05-005 Q1, BP10-080 Q1)", () => {
    // CR 12.13.2, 12.13.2.2, 12.13.3 — from two cards; 5 damage less 1; 2 damage by the Strike and 2 by the attack.
    const two = d({ me: { field: ["SD05-005", "SD05-005", BAT] } }).attack(BAT, "opp:leader");
    expect([two.keywords(BAT), two.leader(), two.leader("opp")]).toEqual([["drain"], 21, 19]);
    const less = d({ me: { field: ["V5"], hand: ["GIVE-DRAIN"] }, opp: { field: ["BP10-076"] } }).play("GIVE-DRAIN").attack("V5", "opp:leader");
    expect([less.leader(), less.leader("opp")]).toEqual([24, 16]);
    const strike = d({ me: { field: ["BP10-080"] } }).attack("BP10-080", "opp:leader");
    expect([strike.leader(), strike.leader("opp")]).toEqual([22, 16]);
  });
});

describe("changes of damage", () => {
  it("'N more damage' without a kind counts for attack, combat and ability damage, also of an ability it was given, and once for each copy (BP17-T06 Q2, BP06-074 Q1, Q8)", () => {
    // CR 5.14.3.4, 5.14.2, 10.10.2.3 — 3 attack and two "+1": the 5/5 is destroyed by the Strike it was given, or in combat; 5 to the leader.
    const strike = d({ me: { field: [GINSETSU, GINSETSU, "BP06-080"], hand: ["BP03-083"] }, opp: { field: ["V5"] } });
    strike.play("BP03-083").pick("BP06-080").attack("BP06-080", "opp:leader");
    expect([strike.field("opp"), strike.leader("opp")]).toEqual([[], 15]);
    const combat = d({ me: { field: [GINSETSU, GINSETSU, "BP06-080"] }, opp: { field: [{ card: "V5", engaged: true }] } });
    expect(combat.attack("BP06-080", "opp:V5").field("opp")).toEqual([]);
  });

  it("several changes of one damage: the damaged side's player picks the order, with each limit asked at its turn (CP04-T02 Q3, BP10-092 Q1)", () => {
    // CR 10.10.2, 10.10.2.1 — 5 attack with "+2 damage", to a leader that takes 4 instead of 5 or more: 4, or 4 + 2.
    const leader = d({ turn: 6, me: { field: ["BP05-101"] }, opp: { field: [{ card: "V5", equipped: ["CP04-T02"] }] } });
    leader.attack("opp:V5", "leader").quick("BP05-101");
    const options = (t: typeof leader) => (t.decision?.type === "choose" ? [t.decision.player, ...t.decision.options.map((o) => o.label)] : []);
    expect(options(leader)).toEqual([0, "Take 4 damage", "Take 6 damage"]);
    expect(leader.choose("Take 4 damage").leader()).toBe(16);
    // 4 combat damage, "-2" and "3 instead of 4 or more": 2 (then the limit has nothing to do), or 3 - 2.
    const follower = d({ turn: 6, me: { field: ["BP10-092", { card: "BP08-114", engaged: true }] }, opp: { field: ["BP10-030"] } }).attack("opp:BP10-030", "BP08-114");
    expect(options(follower)).toEqual([0, "Take 2 damage", "Take 1 damage"]);
  });

  it("a limit on damage holds for each damage by itself, not for the turn (BP05-101 Q1, BP10-092 Q3)", () => {
    // CR 5.14.2 — 5, 6 and 2 damage to a leader that takes at most 4 at a time this turn.
    const t = d({ turn: 6, me: { field: ["BP05-101"] }, opp: { field: ["V5", "BP04-077", "V1"] } });
    t.attack("opp:V5", "leader").quick("BP05-101").attack("opp:BP04-077", "leader").attack("opp:V1", "leader");
    expect(t.leader()).toBe(20 - 4 - 4 - 2);
  });

  it("a limit on damage also holds when another effect raises the damage above it (BP06-074 Q5, BP10-092 Q1)", () => {
    // CR 10.10.1, 10.10.2 — 3 attack damage + 1 = 4, to a follower that takes 3 instead of 4 or more: no choice, 3 has nothing to limit.
    const t = d({ me: { field: [GINSETSU, "BP06-080"] }, opp: { field: ["BP10-092", { card: "V5", engaged: true }] } }).attack("BP06-080", "opp:V5");
    expect(t.stats("opp:V5")).toEqual([5, 2]);
  });

  it("effects for 'the next damage' wait for damage, and a second one for what the first leaves (BP05-017 Q1, BP20-099 Q1, CP03-040 Q1)", () => {
    // CR 1.3.2.2, 10.10.1 — an attack with 0 uses neither of two "takes no damage"; then one for each attack.
    const none = d({ me: { field: n(2, "BP20-099"), deck: n(1) }, opp: { field: ["ZERO", "V5", "V3", "V1"], deck: n(1) } }).end().flush();
    none.attack("opp:ZERO", "leader").attack("opp:V5", "leader").attack("opp:V3", "leader");
    expect(none.leader()).toBe(20);
    expect(none.attack("opp:V1", "leader").leader()).toBe(18);
    // Two "5 less": both are used for 6 damage, only one for 5.
    const less = (first: string) => {
      const t = d({ turn: 6, me: { hand: n(2, "CP03-040"), playPoints: 4 }, opp: { field: [first, "V3"] } });
      t.attack(`opp:${first}`, "leader").quick("CP03-040").choose("2").quick("CP03-040").choose("2"); // no question which of the two is used
      return t.attack("opp:V3", "leader").leader();
    };
    expect([less("BP04-077"), less("V5")]).toEqual([17, 20]);
  });
});

describe("0 defense and destroying", () => {
  it("a follower at 0 defense is on the field until the ability has resolved, a destroyed one isn't (BP05-108 Q2, BP10-076 Q8, BP05-068 Q1)", () => {
    // CR 11.1.2, 11.3.1 — 5 damage to it and 2 to its leader: "your leader takes no ability damage" / "1 less damage" still holds.
    const dance = (follower: string) => d({ me: { hand: ["BP02-120"], playPoints: 4 }, opp: { field: [follower] } }).play("BP02-120");
    expect(["BP05-108", "BP10-076"].map((f) => [dance(f).field("opp"), dance(f).leader("opp")])).toEqual([[[], 20], [[], 19]]);
    // Destroy it, then 3 damage to its leader.
    const destroy = d({ me: { hand: ["BP01-073"], cemetery: n(10, "KILL"), playPoints: 4 }, opp: { field: ["BP05-108"] } }).play("BP01-073");
    expect([destroy.field("opp"), destroy.leader("opp")]).toEqual([[], 17]);
    // "If there's a ... on your field", asked after the damage to it.
    const galmieux = d({ me: { hand: ["BP05-068"], field: [{ card: "BP05-052", damage: 3 }], playPoints: 2 }, opp: { field: ["V5"] } }).play("BP05-068");
    expect([galmieux.field(), galmieux.stats("opp:V5")]).toEqual([[], [5, 1]]);
  });

  it("0 defense destroys a follower only once the effect is over: more damage of that effect still hits it and triggers (BP05-033 Q1)", () => {
    // BP05-033: 3 damage, the top card of the follower's player into the cemetery, and with 10 cards there 2 more damage. BP05-053, at
    // 2 defense, deals 3 itself each time it takes ability damage in its player's turn (CR 11.1.2, 11.3.1).
    const galmieux = (cemetery: number) => {
      const t = d({ me: { field: [{ card: "BP05-052", evolvedInto: "BP05-053", damage: 4 }], cemetery: n(cemetery), deck: n(3) }, opp: { hand: ["BP05-033"], deck: n(3), playPoints: 2 } });
      t.end().quick("opp:BP05-033");
      return [triggered(t, "BP05-053"), t.flush().leader("opp"), t.cemetery().includes("BP05-052")];
    };
    expect([galmieux(9), galmieux(5)]).toEqual([[2, 14, true], [1, 17, true]]);
  });

  it("a leader at 0 defense loses in the rules handling after the ability: the same ability can still heal it, the other player's waiting one can't (BP15-086 Q2, BP15-094 Q1)", () => {
    // CR 11.1.2, 11.2.1
    const heal = d({ me: { hand: ["BP15-086"], deck: ["BP15-076", "V1"], leaderDefense: 1 } }).play("BP15-086").pick("BP15-076");
    expect([heal.game.result, heal.leader()]).toEqual([null, 2]);
    expect(d({ me: { hand: ["BP15-086"], deck: n(1), leaderDefense: 1 } }).play("BP15-086").game.result?.winner).toBe(1);

    // CR 10.5.2.1-10.5.2.3 — at the start of the main phase the active player's 2 damage comes before the +2 of the other's leader.
    const start = (leaderDefense: number) => d({ turn: 4, me: { field: ["BP05-T02"], deck: n(2) }, opp: { field: ["BP15-094"], leaderDefense, deck: n(1) } }).end().none();
    expect([start(2).game.result?.winner, start(3).leader("opp")]).toEqual([0, 3]);
  });

  it("'destroyed this way' are only the cards that were destroyed; their Last Words come after the whole ability (BP17-006 Q1, Q2, BP19-094 Q1)", () => {
    // BP17-006, On Evolve: destroy each other follower, and a bear for each on its side. ADVANCED isn't destroyed.
    const t = d({ me: { field: ["BP17-005", "V1"], evolveDeck: ["BP17-006"], playPoints: 3 }, opp: { field: [ADVANCED, "V3"] } }).evolve("BP17-005");
    expect([t.field(), t.field("opp")]).toEqual([["BP17-005", BEAR], [ADVANCED, BEAR]]);
    // BP01-107's Last Words, 3 defense of the leader: put it back onto the field, which is full of bears by then (CR 10.7.1, 4.4.4.2).
    const full = settleYes(d({ me: { field: ["BP17-005"], evolveDeck: ["BP17-006"], playPoints: 3 }, opp: { field: ["BP01-107", ...n(4)] } }).evolve("BP17-005"));
    expect([full.field("opp"), full.cemetery("opp"), full.leader("opp")]).toEqual([n(5, BEAR), ["BP01-107", ...n(4)], 17]);
    // BP19-094: destroy your amulets; X damage to each enemy, leader +X. BP02-091 isn't destroyed by abilities.
    const amulets = settleYes(d({ me: { field: ["BP19-093", "AMULET", "BP02-091"], evolveDeck: ["BP19-094"], playPoints: 1 }, opp: { field: ["V5"] } }).evolve("BP19-093"));
    expect([amulets.field(), amulets.stats("opp:V5"), amulets.leader("opp"), amulets.leader()]).toEqual([["BP19-093", "BP02-091"], [5, 4], 19, 21]);
  });

  // BP18-061: enemy followers that would go from the field into the cemetery are banished instead. What was replaced didn't happen
  // (CR 10.10.1.1), so they weren't destroyed, and no Last Words trigger (BP18-061 Q2).
  it("a follower banished instead of being destroyed was not 'destroyed this way' (CR 10.10.1.1, BP17-006 Q1)", () => {
    const bears = d({ me: { field: ["BP17-005", "V1"], evolveDeck: ["BP17-006"], playPoints: 3 }, opp: { field: ["BP18-061"] } }).evolve("BP17-005");
    expect([bears.zone("me", "banished"), bears.field(), bears.field("opp")]).toEqual([["V1"], ["BP17-005"], [BEAR]]);
    // CP03-007, Fanfare: destroy up to 2 enemy followers, 1 damage to the enemy leader for each.
    const damage = d({ me: { hand: ["CP03-007"], field: ["BP18-061"], playPoints: 8 }, opp: { field: ["V1", "V3"] } }).play("CP03-007").pick("opp:V1", "opp:V3");
    expect([damage.zone("opp", "banished"), damage.leader("opp")]).toEqual([["V1", "V3"], 20]);
  });

  it("play points end at their maximum; the leader's defense and evolution points have none (BP10-056 Q2, BP03-067 Q1, BP01-177 Q1)", () => {
    // CR 5.15.1.1; 2.8.3.1, 3.2.5.1 — at the start of the main phase BP10-056 is put onto the field: maximum +1 to 7, recover 2 of 1.
    const aiela = d({ turn: 6, me: { field: ["BP01-083"], deck: ["V1", "BP10-056"], maxPlayPoints: 5 }, opp: { deck: n(2) } }).end().yes().choose("points");
    expect([aiela.pp(), aiela.game.state.players[0].maxPlayPoints]).toEqual([7, 7]);
    const t = d({ me: { hand: ["BP03-067", "BP01-177"], evolutionPoints: 3, playPoints: 8 } }).play("BP03-067").play("BP01-177");
    expect([t.game.state.players[0].evolutionPoints, t.leader()]).toEqual([4, 21]);
  });
});
