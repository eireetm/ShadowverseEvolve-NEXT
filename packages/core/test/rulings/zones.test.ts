import { describe, expect, it } from "vitest";
import { ADVANCED, E, banished, d, deck, faceUp, n, settle } from "./setup";

// The hand, the deck, the cemetery and the banished zone.

describe("a card that is being played", () => {
  it("a card being played from the hand has left it: it isn't counted there, can't pay for itself and isn't discarded (BP14-087 Q1, DSD01a-014 Q2, BP04-126 Q2, BP01-170 Q3)", () => {
    // CR 10.6.2.1, 4.1.4 — an empty hand as a condition, 2 cards of the hand revealed as a cost, a card of the hand put into the deck.
    expect(d({ me: { hand: ["BP14-087"], field: ["BP14-074"], playPoints: 1 } }).play("BP14-087").keywords("BP14-074")).toEqual(["storm"]);
    const knowledge = (hand: string[]) => d({ me: { hand, playPoints: 1 } }).canPlay("DSD01a-014");
    expect([knowledge(["DSD01a-014", "BP13-042"]), knowledge(["DSD01a-014", "BP13-042", "BP13-042"])]).toEqual([false, true]);
    const ring = d({ me: { hand: ["BP04-126"], deck: ["V3", "V1"], playPoints: 1 } }).play("BP04-126");
    expect([ring.hand(), ring.zone("me", "deck"), ring.cemetery()]).toEqual([["V3"], ["V1"], ["BP04-126"]]);
    // CR 5.12.1 — its effect draws one card; its ability for being discarded doesn't trigger.
    expect(d({ me: { hand: ["BP01-170"], deck: n(3), playPoints: 2 } }).play("BP01-170").hand()).toEqual(["V1"]);
  });

  it("a spell is not in the cemetery while it resolves (BP08-085 Q1)", () => {
    // BP08-085: you may banish 4 cards from your cemetery. CR 10.6.2.8.2.3.
    const t = d({ me: { hand: ["BP08-085"], cemetery: n(3, "V1"), playPoints: 2 }, opp: { field: ["V5"] } }).play("BP08-085");
    expect([t.decision?.type, t.cemetery()]).toEqual(["mainPhase", ["V1", "V1", "V1", "BP08-085"]]);
  });
});

describe("looking, searching, revealing", () => {
  it("a search may leave a matching card unfound; the deck is shuffled and the rest of the effect is done (BP18-031 Q1, BP17-102 Q1, BP18-038 Q1, BP01-036 Q2)", () => {
    // CR 4.1.2.2, 5.8.2
    const t = d({ me: { hand: ["BP18-031"], field: ["BP18-027"], deck: ["V1", "BP18-020"], playPoints: 1 } }).play("BP18-031").none();
    expect([t.hand(), t.zone("me", "deck").length, t.counters("BP18-027", "gigabyte")]).toEqual([[], 2, 2]);
    expect(t.events.some((e) => e.type === "deckShuffled")).toBe(true);
    // Of two cards to search for each may be left out on its own; the same when neither is there.
    const second = d({ me: { hand: ["BP17-102"], deck: ["BP17-096", "V1"], playPoints: 6 } }).play("BP17-102").none().pick("V1");
    expect([second.field(), second.leader()]).toEqual([["V1"], 22]);
    const neither = d({ me: { hand: ["BP17-102"], deck: ["V5"], playPoints: 6 } }).play("BP17-102");
    expect([neither.field(), neither.leader(), neither.zone("me", "deck")]).toEqual([[], 22, ["V5"]]);
  });

  it("a card looked at and not taken goes back unrevealed, a revealed one that isn't moved goes back face down (BP17-099 Q1, ECP02-063 Q1, BP08-074 Q1)", () => {
    // CR 5.11.1, 5.21.1.1
    const maiden = d({ me: { hand: ["BP17-099"], deck: ["BP17-077", "V1"], playPoints: 1 } }).activate("BP17-099@hand").none();
    expect([maiden.zone("me", "deck"), maiden.events.some((e) => e.type === "cardsRevealed")]).toEqual([["BP17-077", "V1"], false]);
    const vuella = d({ me: { field: ["BP08-074"], deck: ["V3", "V1"], playPoints: 1 } }).activate("BP08-074");
    expect([vuella.zone("me", "deck"), vuella.events.some((e) => e.type === "cardsRevealed"), vuella.game.state.revealed]).toEqual([["V3", "V1"], true, []]);
  });

  it("a top card that is looked at and not taken stays there unrevealed, known to its player only (BP19-044 Q1, SD03-010 Q2, CSD02c-005 Q1)", () => {
    // CR 4.5.2, 5.11.1 — it could have been taken.
    const t = d({ me: { hand: ["BP19-044"], deck: ["BP19-041", "V1"], playPoints: 2 } }).play("BP19-044").none();
    const top = t.game.state.cards[t.game.state.players[0].zones.deck[0]!]!;
    expect([t.zone("me", "deck"), top.knownBy, t.events.some((e) => e.type === "cardsRevealed")]).toEqual([["BP19-041", "V1"], [0], false]);
  });

  it("'you may put the top card of your deck into your cemetery' is decided without seeing the card (BP21-037 Q1)", () => {
    const ask = () => d({ me: { field: ["BP21-037"], deck: ["V3", "V1"] }, opp: { deck: ["V1"] } }).end();
    const t = ask();
    expect([t.decision?.type, t.events.filter((e) => e.type === "cardsLookedAt" || e.type === "cardsRevealed")]).toEqual(["confirm", []]);
    expect(t.game.state.players[0].zones.deck.map((id) => t.game.state.cards[id]!.knownBy ?? [])).toEqual([[], []]);
    expect([t.yes().cemetery(), ask().no().zone("me", "deck")]).toEqual([["V3"], ["V3", "V1"]]);
  });

  it("adding a card to the hand is not drawing it: no draw trigger, possible when drawing is forbidden (BP05-094 Q2, BP10-076 Q4)", () => {
    // BP05-094: +1/+1 whenever you draw a card outside your start phase. BP17-117 takes the top card, FAN-DRAW draws.
    const t = d({ me: { field: ["BP05-094"], hand: ["BP17-117", "FAN-DRAW"], deck: ["BP17-009", "V1"], playPoints: 2 } }).play("BP17-117").pick("BP17-009");
    expect([t.hand(), t.stats("BP05-094")]).toEqual([["FAN-DRAW", "BP17-009"], [3, 7]]);
    expect(settle(t.play("FAN-DRAW")).stats("BP05-094")).toEqual([4, 8]);
    // BP10-076: opponents can't draw outside their start phase. A card revealed to be drawn (BP19-049) stays on top; one may be added.
    const luzen = d({ me: { field: ["V1"], hand: ["BP19-049", "BP17-117"], deck: ["BP17-009", "V1"], playPoints: 6 }, opp: { field: ["BP10-076"] } });
    luzen.play("BP19-049").none().pick("V1");
    expect([luzen.stats("V1"), luzen.hand(), luzen.zone("me", "deck")]).toEqual([[2, 2 + E.db.get("BP17-009").cost!], ["BP17-117"], ["BP17-009", "V1"]]);
    expect(luzen.play("BP17-117").pick("BP17-009").hand()).toEqual(["BP17-009"]);
  });
});

describe("too few cards", () => {
  it("an effect does as much as it can: a full EX area, an empty hand or deck skip only their part (BP14-077 Q1, Q2, BP11-071 Q4, BP03-073 Q2)", () => {
    // BP14-077, twice: the top card of the deck into the EX area, banish a card from the hand (CR 1.3.2, 4.8.3.2).
    const noHand = d({ me: { hand: ["BP14-077"], deck: ["V1", "V2", "V3"], playPoints: 1 } }).play("BP14-077");
    expect([noHand.ex(), banished(noHand), deck(noHand)]).toEqual([["V1", "V2"], [], ["V3"]]);
    const fullEx = d({ me: { hand: ["BP14-077", "V2", "V3"], ex: n(5), deck: n(2, "V5"), playPoints: 1 } }).play("BP14-077").pick("V2");
    expect([fullEx.ex(), banished(fullEx), deck(fullEx)]).toEqual([n(5), ["V2", "V3"], ["V5", "V5"]]);
    const noDeck = d({ me: { hand: ["BP14-077", "V2", "V3"], playPoints: 1 } }).play("BP14-077").pick("V2");
    expect([banished(noDeck), noDeck.game.state.result]).toEqual([["V2", "V3"], null]); // not a draw: nobody loses (CR 5.10.1.1)
    // Two copies want to go from the cemetery into the EX area, with one place free: the second one stays.
    const two = d({ me: { field: n(2, "BP11-071"), ex: n(4), hand: ["OWN-GO"], deck: n(3, "V2") } }).play("OWN-GO").flush();
    expect([two.ex(), two.cemetery()]).toEqual([[...n(4), "BP11-071"], ["BP11-071", "OWN-GO", "V2", "V2"]]);
  });

  it("what can't be done is skipped, the rest is done as far as possible (BP10-076 Q2, BP06-079 Q1, BP12-037 Q1)", () => {
    // CR 1.3.2, 1.3.3 — BP02-046 draws a card and discards one: its player can't draw (BP10-076), but discards.
    const craig = d({ me: { hand: ["BP02-046", "V1", "V2"], deck: n(3) }, opp: { field: ["BP10-076"] } }).play("BP02-046").pick("V1");
    expect([craig.hand(), craig.zone("me", "deck").length]).toEqual([["V2"], 3]);
    // Two followers are to be buried, one is there.
    expect(d({ me: { hand: ["BP06-079"], cemetery: n(10), playPoints: 6 }, opp: { field: ["V5"] } }).play("BP06-079").field("opp")).toEqual([]);
    // A follower and a spell may be taken, the cards are all followers: one of them.
    const daria = d({ me: { hand: ["BP12-037"], deck: n(3, "BP12-042"), playPoints: 3 } }).play("BP12-037").pick("BP12-042");
    expect([daria.decision?.type, settle(daria).hand()]).toEqual(["orderCards", ["BP12-042"]]);
  });

  it("with too few cards in the deck as much as possible is done, and nobody loses without drawing (BP04-044 Q1, SD05-015 Q2, BP14-046 Q2, BP05-018 Q1)", () => {
    // CR 1.3.2, 5.11.1, 5.10.1.1 — looking at 5 cards; the top card into the cemetery; the top 2 into the EX area.
    const chain = (deck: string[]) => d({ me: { hand: ["BP04-044"], deck, playPoints: 2 } }).play("BP04-044");
    expect(chain(["V1", "BP04-046"]).pick("BP04-046").hand()).toEqual(["BP04-046"]);
    expect([chain([]).cemetery(), chain([]).game.result]).toEqual([["BP04-044"], null]);
    const mill = d({ me: { hand: ["SD05-015"], playPoints: 2 }, opp: { field: ["V5"] } }).play("SD05-015");
    expect([mill.stats("opp:V5"), mill.game.result]).toEqual([[5, 2], null]);
    const put = d({ me: { hand: ["BP14-046"], deck: ["V1"], playPoints: 7 } }).play("BP14-046");
    expect([put.ex(), put.decision?.type]).toEqual([["V1"], "mainPhase"]);
  });

  it("drawing from an empty deck loses the game, after all of the ability is done; both players at once is a draw (BP15-092 Q1, CP04-072 Q1, SD03-015 Q1)", () => {
    // CR 11.2.2 at the next Confirmation Timing, 1.2.2 — 1 card for "bury the top 2, then draw".
    const t = d({ me: { hand: ["BP15-092"], field: ["V1"], deck: ["V3"], playPoints: 4 }, opp: { field: ["V5"] } }).play("BP15-092").yes();
    expect([t.field("opp"), t.leader(), t.cemetery()]).toEqual([[], 21, ["V1", "V3"]]);
    expect(t.game.state.result).toEqual({ winner: 1, losses: [{ player: 0, reason: "deckOut" }] });
    const draw = (mine: string[], theirs: string[]) => d({ me: { hand: ["CP04-072"], deck: mine, playPoints: 1 }, opp: { deck: theirs } }).play("CP04-072").game.state.result;
    expect([draw([], ["V1"])?.winner, draw(["V1"], [])?.winner, draw([], [])?.winner, draw(["V1"], ["V1"])]).toEqual([1, 0, null, null]);
  });
});

describe("advanced followers", () => {
  it("put into the EX area, an advanced follower stays there; of an evolved one the evolved card goes faceup into the evolve deck (BP11-043 Q2, CP04-070 Q5, BP01-155 Q2)", () => {
    // CR 9.2.2, 5.16.3, 11.6.1. BP01-155, 156: an enemy follower into its owner's EX area; evolved, banish a card from there.
    const t = d({ me: { hand: ["BP01-155"], evolveDeck: ["BP01-156"], playPoints: 5 }, opp: { field: [ADVANCED], deck: n(1) } }).play("BP01-155");
    expect([t.ex("opp"), faceUp(t, 1)]).toEqual([[ADVANCED], []]);
    t.evolve("BP01-155");
    expect([t.ex("opp"), t.zone("opp", "banished"), faceUp(t, 1)]).toEqual([[], [], [ADVANCED]]);
    // The unevolved card in the EX area is a new one (4.1.4): no damage, no counters.
    const evolved = d({ me: { hand: ["BP01-155"], playPoints: 4 }, opp: { field: [{ card: "BP20-020", evolvedInto: "BP20-021", counters: { fusion: 2 }, damage: 1 }] } }).play("BP01-155");
    const card = evolved.game.state.cards[evolved.id("opp:BP20-020@ex")]!;
    expect([evolved.ex("opp"), faceUp(evolved, 1), card.counters, card.damage]).toEqual([["BP20-020"], ["BP20-021"], {}, 0]);
  });
});
