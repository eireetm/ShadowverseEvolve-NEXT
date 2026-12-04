import { describe, expect, it } from "vitest";
import type { FieldCardSpec } from "../../src/testing";
import { BAT, FAIRY, GHOST, GOLD, PUPPET, SEDIMENT, banished, cast, d, n, noWard, settle, waiting } from "./setup";

// Cards that are put onto the field or into the EX area, and tokens.

describe("playing a card and putting it onto the field", () => {
  it("putting a card onto the field isn't playing it, an ability used in the EX area isn't playing the spell there (CP03-084 Q3, CP04-013 Q1, BP18-057 Q2)", () => {
    // CR 5.5.1 — no additional cost; what was buried for BP03-085's Fanfare wasn't paid for it, so it doesn't evolve.
    const put = d({ me: { hand: ["BP03-085"], field: ["CP03-086"], cemetery: ["CP03-084"], evolveDeck: ["CP03-085"], playPoints: 7 } }).play("BP03-085").yes();
    expect([put.field(), put.stats("CP03-084"), put.game.state.players[0].cardsPlayed.count]).toEqual([["BP03-085", "CP03-084"], [4, 3], 1]);
    const early = { turnsPassed: 4, playPoints: 1 }; // too early to be played
    expect(d({ me: { hand: ["CP04-013"], ...early } }).canPlay("CP04-013")).toBe(false);
    const theirs = d({ turn: 4, me: { deck: ["CP04-013", "V1", "V1"], ...early }, opp: { hand: ["BP06-113"], deck: n(3, "AMULET"), playPoints: 6 } });
    expect(theirs.play("opp:BP06-113").pick("CP04-013").field()).toEqual(["CP04-013"]);
    // CP01-027 waits for spells being played (-1/-1 to an enemy follower). The ability deals 1 damage, the spell draws.
    const ex = (act: boolean) => d({ me: { field: ["CP01-027"], ex: ["BP18-057"], deck: n(1), playPoints: 2 }, opp: { field: ["V5"] } })[act ? "activate" : "play"]("BP18-057");
    expect([ex(true).stats("opp:V5"), ex(false).stats("opp:V5")]).toEqual([[5, 4], [4, 4]]);
  });

  it("a card played by an effect is played: it counts and triggers like one, and wasn't put onto the field by an ability (BP06-008 Q2, BP07-020 Q1, Q3, BP03-005 Q2)", () => {
    // CR 10.6.2 — BP06-008 gets Storm if an ability put it onto the field. BP05-019 (8 play points) plays a card in an opponent's cemetery.
    const OCTRICE: FieldCardSpec = { card: "BP05-018", evolvedInto: "BP05-019" };
    const cleaver = d({ me: { field: [OCTRICE], playPoints: 8 }, opp: { cemetery: ["BP06-008"] } }).activate("BP05-018");
    expect([cleaver.field(), cleaver.keywords("BP06-008")]).toEqual([["BP05-018", "BP06-008"], []]);
    expect(d({ me: { hand: ["BP01-115"], cemetery: ["BP06-008"], playPoints: 6 } }).play("BP01-115").keywords("BP06-008")).toContain("storm");
    // What can't be played stays where it is: a follower with a full field (CR 10.6.2.6).
    const full = d({ me: { field: [OCTRICE, ...n(4)], playPoints: 8 }, opp: { cemetery: ["V5"] } }).activate("BP05-018");
    expect([full.pp(), full.field().length, full.cemetery("opp")]).toEqual([0, 5, ["V5"]]);
    // The spell BP07-020 plays triggers CP02-046 (2 damage for a spell played) and is the second card for the Combo (3) of BP01-014.
    const strike = d({ me: { hand: ["BP07-020", "BP01-014"], field: ["CP02-046"], cemetery: ["BP07-028"], playPoints: 9 }, opp: { field: ["V5", "V3"] } });
    settle(strike.play("BP07-020").pick("opp:V3")); // the spell's 6 damage
    expect([strike.field("opp"), strike.stats("opp:V5"), strike.cemetery()]).toEqual([["V5"], [5, 3], ["BP07-028"]]);
    expect(settle(strike.play("BP01-014")).field("opp")).toEqual([FAIRY]);
    // A follower put onto the field by an ability isn't a card played.
    const put = d({ me: { hand: ["BP01-115", "BP01-014"], cemetery: ["V1"], playPoints: 9 }, opp: { field: ["V5"] } }).play("BP01-115");
    expect(settle(put.play("BP01-014")).field("opp")).toEqual(["V5"]);
  });

  it("'put onto the field by an ability' is any player's ability in any turn, but not playing it from the EX area, which is 'not from your hand' (BP21-023 Q1, BP17-095 Q1, CP04-011 Q1)", () => {
    // CR 5.5.1, 5.5.3
    const theirs = d({ turn: 4, me: { deck: ["BP21-023", "V1", "V1", "V2"], evolveDeck: ["BP21-024"] }, opp: { hand: ["BP06-113"], deck: n(4, "AMULET"), playPoints: 6 } });
    theirs.play("opp:BP06-113").pick("BP21-023");
    expect(theirs.keywords("BP21-023")).toEqual(["storm"]);
    expect(theirs.end().canEvolve("BP21-023")).toBe(true);
    const played = (card: string) => d({ me: { ex: [card], evolveDeck: ["BP21-024"], playPoints: 3 } }).play(card);
    expect([played("BP21-023").keywords("BP21-023"), played("BP21-023").canEvolve("BP21-023")]).toEqual([[], false]);
    expect(played("CP04-011").counters("CP04-011", "bunclie")).toBe(2);
  });

  it("put onto the field engaged, a card never becomes engaged; engaged for Ward as it enters, it does (BP01-150 Q2, BP09-108 Q2)", () => {
    // CR 12.8.2 — put there reserved, then engaged. BP09-108: leader +1 when it becomes engaged.
    const ward = () => d({ me: { hand: ["BP09-108"], playPoints: 2 } }).play("BP09-108");
    expect([ward().pick("BP09-108").leader(), ward().none().leader()]).toEqual([21, 20]);
    // BP13-106 puts it into the EX area and from there onto the field engaged: no choice for Ward, no trigger.
    const israfil = (field: string[], ex: string[] = []) =>
      d({ me: { field: ["BP13-105", ...field], ex, evolveDeck: ["BP13-106"], playPoints: 1 } }).evolve("BP13-105");
    const t = israfil(["BP09-108"]);
    expect([t.decision?.type, t.engaged("BP09-108"), t.leader()]).toEqual(["mainPhase", true, 20]);
    // With a full EX area it isn't moved at all.
    const full = israfil(["BP09-108"], n(5));
    expect([full.field(), full.engaged("BP09-108")]).toEqual([["BP13-105", "BP09-108"], false]);
  });
});

describe("full zones", () => {
  it("a move into a full EX area doesn't happen: the card stays where it was (BP10-114 Q1, BP11-043 Q1, BP03-109 Q17)", () => {
    // CR 4.8.3.2 — each of the two cards goes to its owner's EX area, or not.
    const shot = (mine: number, theirs: number) => {
      const t = d({ me: { hand: ["BP10-114"], cemetery: ["BP03-109"], ex: n(mine) }, opp: { field: ["V5"], ex: n(theirs) } }).play("BP10-114");
      return [t.ex().includes("BP03-109"), t.cemetery().includes("BP03-109"), t.ex("opp").includes("V5"), t.field("opp").includes("V5")];
    };
    expect([shot(5, 4), shot(4, 5), shot(5, 5)]).toEqual([[false, true, true, false], [true, false, false, true], [false, true, false, true]]);
    // One space for two followers: who plays the spell decides which one goes. If none does, the leader gets nothing either.
    const torrent = (ex: number) => d({ me: { hand: ["BP05-007"], ex: n(ex), field: [FAIRY, "BP01-011"] } }).play("BP05-007").pick(FAIRY, "BP01-011");
    const one = torrent(4).pick("BP01-011");
    expect([one.field(), one.ex(), one.leader()]).toEqual([[FAIRY], [...n(4), "BP01-011"], 22]);
    const none = torrent(5);
    expect([none.field(), none.leader()]).toEqual([[FAIRY, "BP01-011"], 20]);
    // A stolen follower goes to its owner's EX area (CR 5.22.5): when that is full it stays, although its controller's is empty.
    const stolen = (theirs: number) => {
      const t = d({ me: { hand: ["TAKE", "BP05-007"] }, opp: { field: ["BP01-011"], ex: n(theirs) } }).play("TAKE").play("BP05-007").pick("BP01-011");
      return [t.field(), t.ex(), t.ex("opp").length, t.leader()];
    };
    expect([stolen(4), stolen(5)]).toEqual([[[], [], 5, 22], [["BP01-011"], [], 5, 20]]);
  });

  it("what has no room in a full zone stays where and as it is, the rest of the effect is done, and it can't pay a cost (CP04-070 Q7, CP01-035 Q1, BP18-057 Q1, BP13-018 Q1, BP15-013 Q1)", () => {
    // CR 4.8.3.2 — the attack target stays evolved and damaged on its field, so the two fight: 3 damage to its 4/3, 4 to the 3/2.
    const me = { field: ["CP04-070"], universe: "princessConnect" as const };
    const fight = (ex: string[]) => {
      const t = d({ me, opp: { field: [{ card: "EVOLVER", evolvedInto: "EVOLVER-E", damage: 1, engaged: true }], ex } }).attack("CP04-070", "opp:EVOLVER");
      return [t.field(), t.field("opp"), t.ex("opp")];
    };
    expect(fight(n(4))).toEqual([["CP04-070"], [], [...n(4), "EVOLVER"]]);
    expect(fight(n(5))).toEqual([[], [], n(5)]);
    // A card from the hand stays there, at its cost; a spell that would go there itself is put into the cemetery (CR 10.6.2.8.2.3).
    const hand = d({ me: { field: ["CP01-035"], hand: ["CP01-031"], ex: n(5), playPoints: 0 }, opp: { field: ["V5"] } }).activate("CP01-035").pick("CP01-031");
    expect([hand.hand(), hand.canPlay("CP01-031")]).toEqual([["CP01-031"], false]);
    const spell = d({ me: { hand: ["BP18-057"], ex: n(5), deck: ["V3"], playPoints: 2 } }).play("BP18-057");
    expect([spell.cemetery(), spell.hand()]).toEqual([["BP18-057"], ["V3"]]);
    // No token on a full field (CR 4.4.4.2), but the rest of the Fanfare; a cost that moves a card there can't be paid (CR 10.4.2.2).
    const archer = d({ me: { hand: ["BP13-018"], field: n(4), deck: ["BP13-013"], playPoints: 2 } }).play("BP13-018").pick("BP13-013");
    expect([archer.field(), archer.hand()]).toEqual([[...n(4), "BP13-018"], ["BP13-013"]]);
    const healer = d({ me: { hand: ["BP15-013"], field: [FAIRY], ex: n(5), playPoints: 2 } }).play("BP15-013");
    expect([healer.decision?.type, healer.field(), healer.leader()]).toEqual(["mainPhase", [FAIRY, "BP15-013"], 20]);
  });

  it("with too little room as many as fit must go, the effect's controller chooses which; separate instructions go one after the other (BP20-030 Q1, BP19-052 Q1, BP17-044 Q2)", () => {
    // CR 4.4.4.2 — 3 found, room for 1 (the amulet has left the field as the cost): the others never leave the deck.
    const found = d({ me: { field: [{ card: "BP20-030", counters: { fusion: 1 } }, ...n(4)], deck: ["BP05-018", "BP05-025", "BP05-029", "V3"] } });
    found.activate("BP20-030").pick("BP05-018").pick("BP05-025").pick("BP05-029");
    expect(found.decision).toMatchObject({ type: "selectCards", min: 1, max: 1 });
    found.pick("BP05-025");
    expect([found.field(), found.zone("me", "deck").sort()]).toEqual([[...n(4), "BP05-025"], ["BP05-018", "BP05-029", "V3"]]);
    // 3 tokens, room for 2: which ones is a choice, how many isn't (CR 1.3.2).
    const golems = d({ me: { field: ["BP19-052", { card: SEDIMENT, counters: { stack: 2 } }, "V1"], playPoints: 5 } }).activate("BP19-052");
    golems.choose("Guardform Golem").choose("Strikeform Golem").choose("Guardform Golem");
    expect(golems.decision).toMatchObject({ type: "choose", min: 2, max: 2 });
    expect(golems.choose("1", "2").field()).toEqual(["BP19-052", SEDIMENT, "V1", "BP01-T08", "BP01-T09"]);
    // CR 10.6.2.8.2 — two instructions: the first takes the last place without a question.
    const spell = noWard(d({ me: { hand: ["BP17-044"], ex: n(3, "BP17-041"), field: n(4), playPoints: 5 } }).play("BP17-044").choose("plus2"));
    expect([spell.decision?.type, spell.field()]).toEqual(["mainPhase", [...n(4), "BP12-T03"]]);
  });
});

describe("the EX area, tokens, transforming", () => {
  it("a card keeps its changes from the EX area onto the field, put there or played; back there, or created anew with its name, it has none (BP06-003 Q1, Q2, BP05-083 Q1, BP12-007 Q3)", () => {
    // CR 4.8.3.3, 10.6.2.1.3, 10.6.2.8.1.1; 4.1.4; 9.1.2.3
    const elf = d({ me: { hand: ["BP13-009"], ex: [FAIRY], evolveDeck: ["BP13-010"], playPoints: 5 } }).play("BP13-009").evolve("BP13-009").pick(FAIRY);
    expect([elf.field(), elf.stats(FAIRY)]).toEqual([["BP13-009", FAIRY], [2, 2]]);
    const t = d({ me: { hand: ["BP06-003", "BP05-083", "BP05-007"], playPoints: 10 } });
    const fairies = (zone: string) => t.ids(`${FAIRY}@${zone}`).map((id) => [t.game.reader().info(id).attack, t.game.reader().info(id).defense]);
    t.play("BP06-003").play("BP05-083");
    expect(fairies("ex")).toEqual([[2, 2], [1, 1]]);
    t.play(`${FAIRY}@ex`);
    expect(fairies("field")).toEqual([[2, 2]]);
    t.play("BP05-007").pick(FAIRY);
    expect([fairies("ex"), t.field()]).toEqual([[[1, 1], [1, 1]], ["BP06-003", "BP05-083"]]);
    // Damage, counters and given abilities as well; a card transformed into a token is another card, too (CR 5.17.1).
    const s = d({ me: { hand: ["GIVE-STORM", "BP05-007"], field: [{ card: "BP01-011", damage: 2, counters: { fable: 1 } }] } });
    s.play("GIVE-STORM").play("BP05-007").pick("BP01-011");
    expect([s.ex(), s.stats("BP01-011"), s.counters("BP01-011", "fable"), s.keywords("BP01-011")]).toEqual([["BP01-011"], [2, 3], 0, []]);
    const dragon = d({ me: { hand: ["BP06-003", "BP02-061"], playPoints: 6 } }).play("BP06-003").play("BP02-061");
    expect([dragon.ex(), dragon.stats("BP01-T11")]).toEqual([["BP01-T11"], [5, 5]]);
  });

  it("a token reaches the cemetery or the banished zone before it is gone: what waits for that triggers (BP22-037 Q5, BP13-108 Q2, BP04-122 Q1)", () => {
    // CR 9.1.4.4 — one Ghost is destroyed (BP13-108: 1 damage to the leader), the other banishes itself in the end phase (BP22-037: 1
    // damage to the follower); neither ability sees the other's.
    const t = cast(d({ me: { field: ["BP22-037", "BP13-108", GHOST, GHOST], hand: ["BREAK"], deck: n(3) }, opp: { field: ["V5"], deck: n(3) } }), "BREAK", GHOST);
    expect([t.leader("opp"), t.stats("opp:V5"), t.cemetery()]).toEqual([19, [5, 5], ["BREAK"]]);
    t.end();
    expect([t.leader("opp"), t.stats("opp:V5"), banished(t)]).toEqual([19, [5, 4], []]);
  });

  it("a token put from the field into the cemetery was put there: it triggers, counts, and uses up 'once on each of your turns' (CP03-081 Q1, CP03-077 Q1, BP13-108 Q4, BP14-071 Q3)", () => {
    // CR 9.1.1.1, 9.1.4.4 — it is eliminated right after.
    const t = d({ me: { field: ["CP03-081", "CP03-077"], hand: ["KILL", "KILL"], deck: ["V3", "V2"], playPoints: 2 }, opp: { field: [BAT, "V1"] } });
    expect(t.canActivate("CP03-077")).toBe(false);
    t.play("KILL").pick(`opp:${BAT}`).pick("V3");
    expect([t.cemetery("opp"), t.hand(), t.canActivate("CP03-077")]).toEqual([[], ["KILL"], true]);
    t.play("KILL");
    expect([t.cemetery("opp"), t.hand(), t.zone("me", "deck")]).toEqual([["V1"], [], ["V2"]]);
    // 5 damage to each follower: the token, another one and the watching card itself leave together (CR 10.7.4.2).
    const storm = (card: string) => d({ me: { field: [card, BAT, "V1"], hand: ["BP01-089"], playPoints: 5 }, opp: { field: [BAT, "V1"] } }).play("BP01-089").flush();
    expect([storm("BP13-108").leader("opp"), storm("BP14-071").leader("opp"), storm("BP14-071").leader()]).toEqual([17, 18, 22]);
  });

  it("a cost is paid first: what it takes off the field makes room; a token pays and triggers like a card, then it is gone (BP01-058 Q1, BP01-063 Q1, BP01-103 Q1, BP09-026 Q1)", () => {
    // CR 10.6.2.5, 13.3.3.2 — the last Stack counter is the cost, and the amulet is gone before the tokens come.
    const lab = d({ me: { field: ["BP01-058", SEDIMENT, ...n(3)] } }).activate("BP01-058", 1).choose("Strikeform Golem");
    expect(lab.field()).toEqual(["BP01-058", ...n(3), "BP01-T08"]);
    const golems = d({ me: { hand: ["BP01-063"], field: [SEDIMENT, ...n(3)], playPoints: 4 } }).play("BP01-063").yes().none();
    expect([golems.field(), golems.stats("BP01-T09")]).toEqual([[...n(3), "BP01-T09", "BP01-T09"], [3, 4]]);
    // Tokens are put into the cemetery like cards (CR 9.1.1.1) and are gone right after (9.1.4.4); BP05-076: +1 attack for each follower.
    const atomy = settle(d({ me: { hand: ["BP01-103"], field: [...n(4, BAT), "BP05-076"], playPoints: 0 } }).play("BP01-103").pick(BAT, BAT, BAT, BAT));
    expect([atomy.field(), atomy.stats("BP05-076"), atomy.cemetery()]).toEqual([["BP05-076", "BP01-103"], [6, 3], []]);
  });

  it("a token spell is played like any spell, for nothing too: what waits for a spell triggers, the token is gone afterwards (BP14-T02 Q1, CP02-T01 Q1)", () => {
    // CR 8.2.1, 9.1.4.3, 9.1.4.4 — CP01-027 again.
    const play = (token: string) => d({ me: { field: ["CP01-027"], ex: [token], deck: ["V3"], playPoints: 4 }, opp: { field: ["V5"] } }).play(token);
    const [gold, item] = [play(GOLD), play("CP02-T01")];
    expect([gold.stats("opp:V5"), gold.pp(), gold.leader(), gold.ex(), gold.cemetery()]).toEqual([[4, 4], 4, 20, [], []]);
    expect([item.stats("opp:V5"), item.pp(), item.leader(), item.ex(), item.cemetery()]).toEqual([[4, 4], 0, 21, [], []]);
  });

  it("cards transformed together leave together, and as many tokens come (BP22-017 Q1)", () => {
    // BP08-011 transforms both Puppets in the EX area into BP08-T01 and BP08-T02; BP22-017 then puts in a Fairy for each (CR 5.17.1).
    const t = d({ me: { field: ["BP22-017"], hand: ["BP08-011"], ex: n(2, PUPPET), playPoints: 3 } }).play("BP08-011").pick(PUPPET);
    expect(t.ex().sort()).toEqual([FAIRY, FAIRY, "BP08-T01", "BP08-T02"]);
  });

  it("transforming is banishing and creating: cards left that zone and tokens were put into it, whoever did it (BP22-017 Q1, BP14-014 Q1)", () => {
    // CR 5.17.1, 9.1.2.1, 9.1.2.2 — BP22-017 waits for my cards leaving my EX area on my turn, BP21-071 for cards put there.
    const field = ["BP21-071", "BP22-017"];
    const mine = d({ me: { hand: ["BP01-001"], field, ex: [FAIRY, FAIRY, "V1"], playPoints: 8 }, opp: { field: ["V5"] } }).play("BP01-001").pick(FAIRY, FAIRY);
    expect(waiting(mine)).toEqual(field);
    expect([mine.flush().ex(), mine.leader()]).toEqual([["V1", "BP01-T01", "BP01-T01", FAIRY, FAIRY], 22]);
    const theirs = d({ turn: 4, me: { field, ex: ["V1", "V3"] }, opp: { hand: ["BP14-014"], ex: n(3), playPoints: 3 } }).play("opp:BP14-014").yes().pick("V3");
    expect([theirs.ex(), theirs.leader(), theirs.field("opp")]).toEqual([["V1", FAIRY], 22, []]);
  });
});
