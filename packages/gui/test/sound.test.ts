import { describe, expect, it } from "vitest";
import type { CardMove, GameEvent } from "@sve/core";
import type { LogEntry } from "../src/engine/protocol";
import { TIMING } from "../src/game/animation/plan";
import { bgmUrl, setResourceLists, sfxUrls, soundBroken, voiceUrls } from "../src/resources/lookup";
import { planSounds, type SoundContext, type SoundCue } from "../src/resources/sound-plan";

// The sounds: which files are looked for, and which sounds an update makes, when. What plays of them: sound-player.test.ts.

const entry = (event: GameEvent, cards: LogEntry["cards"] = {}): LogEntry => ({ seq: 1, turn: 1, event, cards });
const zone = (player: 0 | 1, name: string) => ({ player, zone: name, faceUp: true }) as CardMove["to"];
const move = (card: string | null, newCard: string | null, from: CardMove["from"], to: CardMove["to"], reason: CardMove["reason"], def = "F"): CardMove => ({
  card,
  newCard,
  def,
  printing: `${def}-P`,
  owner: 0,
  from,
  to,
  reason,
  before: null,
});
const TYPES: Record<string, "follower" | "spell" | "amulet" | "leader"> = { F: "follower", S: "spell", A: "amulet", L: "leader" };
const context = (timed = true, more: Partial<SoundContext> = {}): SoundContext => ({
  perspective: 0,
  typeOf: (def) => TYPES[def],
  // f1 is an evolved follower: its evolve card first.
  shownIds: (id) => (id === "f1" ? ["EV-P", "EV", "F-P", "F"] : []),
  leaderIds: (player) => [`LD${player}-P`, `LD${player}`],
  countBefore: () => 0,
  hurtBefore: () => 0,
  timed,
  ...more,
});
const LEADER = { l2: { def: "L", printing: "L-P" } };
const damage = (kind: "attack" | "combat" | "ability", source: string, target: string, amount: number, cards: LogEntry["cards"] = LEADER): LogEntry =>
  entry({ type: "damageDealt", source, target, amount, kind, combat: kind !== "ability" }, cards);
/** The common sounds of some cues, in order. */
const names = (cues: SoundCue[]) => cues.map((cue) => cue.sfx);

describe("sound files", () => {
  it("finds a common effect, then the more general ones; a card's lines by printing then definition; each screen's music", () => {
    setResourceLists(
      ["audio/sfx/play.mp3", "audio/sfx/damage.ogg", "audio/cards/BP01-001-a.mp3", "audio/cards/BP01-SL01-a.wav", "audio/cards/BP01-001-d.mp3", "audio/bgm/battle.mp3"],
      [],
    );
    expect(sfxUrls("follower")).toEqual(["/audio/sfx/play.mp3"]);
    expect(sfxUrls("leader-damage")).toEqual(["/audio/sfx/damage.ogg"]);
    expect(sfxUrls("draw")).toEqual([]);
    // An alternate art may have its own; else the card's (definition's).
    expect(voiceUrls({ ids: ["BP01-SL01", "BP01-001"], kinds: ["a"] })).toEqual(["/audio/cards/BP01-SL01-a.wav", "/audio/cards/BP01-001-a.mp3"]);
    expect(voiceUrls({ ids: ["BP01-P01", "BP01-001"], kinds: ["a"] })).toEqual(["/audio/cards/BP01-001-a.mp3"]);
    expect(voiceUrls({ ids: ["BP01-001"], kinds: ["p"] })).toEqual([]);
    expect(bgmUrl("battle")).toBe("/audio/bgm/battle.mp3");
    expect(bgmUrl("menu")).toBeNull();
  });

  it("the finer common effects give way to the general one that is there", () => {
    const general = ["attack", "banish", "counter", "evolve", "heal", "target", "turn"];
    setResourceLists(general.map((name) => `audio/sfx/${name}.wav`), []);
    const url = (name: string) => [`/audio/sfx/${name}.wav`];
    expect(sfxUrls("attack-select")).toEqual(url("target"));
    expect(sfxUrls("heal-2")).toEqual(url("heal"));
    expect(sfxUrls("heal-3")).toEqual(url("heal"));
    expect(sfxUrls("target-multi")).toEqual(url("target"));
    expect(sfxUrls("banish-deck")).toEqual(url("banish"));
    expect(sfxUrls("counter-down")).toEqual(url("counter"));
    expect(sfxUrls("turn-opponent")).toEqual(url("turn"));
    expect(sfxUrls("super-evolve")).toEqual(url("evolve"));
    // Its own first, once there is one.
    setResourceLists(["audio/sfx/heal.wav", "audio/sfx/heal-3.mp3"], []);
    expect(sfxUrls("heal-3")).toEqual(["/audio/sfx/heal-3.mp3", "/audio/sfx/heal.wav"]);
    expect(sfxUrls("heal-2")).toEqual(url("heal"));
  });

  it("a file that didn't play isn't offered again until the resources are read again", () => {
    const files = ["audio/sfx/heal.wav", "audio/sfx/heal-3.wav"];
    setResourceLists(files, []);
    soundBroken("/audio/sfx/heal-3.wav");
    expect(sfxUrls("heal-3")).toEqual(["/audio/sfx/heal.wav"]);
    setResourceLists(files, []);
    expect(sfxUrls("heal-3")).toHaveLength(2);
  });

  it("finds a leader's voices by its number: its player's turn, each quick chat line, hurt (the kinds in their order)", () => {
    setResourceLists(["audio/cards/BP01-LD03-start.ogg", "audio/cards/BP01-LD03-greet.mp3", "audio/cards/BP01-LD03-hurt-s1.mp3", "audio/cards/BP01-LD03-hurt.m4a"], []);
    const urls = (...kinds: Parameters<typeof voiceUrls>[0]["kinds"]) => voiceUrls({ ids: ["BP01-LD03"], kinds });
    expect(urls("start")).toEqual(["/audio/cards/BP01-LD03-start.ogg"]);
    expect(urls("greet")).toEqual(["/audio/cards/BP01-LD03-greet.mp3"]);
    expect(urls("thank")).toEqual([]);
    expect(urls("hurt-s2", "hurt-s3", "hurt-s1", "hurt")).toEqual(["/audio/cards/BP01-LD03-hurt-s1.mp3", "/audio/cards/BP01-LD03-hurt.m4a"]);
  });
});

describe("the sounds of an update", () => {
  it("draws, a follower played (its line first), an attack of an evolved follower, the leader hit as the attacker strikes", () => {
    const cues = planSounds(
      [
        entry({ type: "cardsMoved", moves: [move(null, "h1", zone(0, "deck"), zone(0, "hand"), "draw")] }),
        entry({ type: "cardPlayed", player: 0, card: "r1", def: "F", from: "hand" }, { r1: { def: "F", printing: "F-P" } }),
        entry({ type: "attackDeclared", player: 0, attacker: "f1", target: "l2" }, { f1: { def: "F", printing: "F-P" }, ...LEADER }),
        damage("attack", "f1", "l2", 2, { f1: { def: "F", printing: "F-P" }, ...LEADER }),
        entry({ type: "attackEnded", attacker: "f1" }),
      ],
      context(),
    );
    const attacks = { ids: ["EV-P", "EV", "F-P", "F"], kinds: ["a"] };
    const strike = TIMING.lunge + TIMING.strike;
    expect(cues).toEqual([
      { sfx: "draw", at: 0 },
      { sfx: "follower", at: 0, voice: { ids: ["F-P", "F"], kinds: ["p"] } },
      { sfx: "attack-select", at: 0, voice: attacks },
      // The strike itself: silent for a card that has said its line.
      { sfx: "attack", at: strike, said: attacks },
      { sfx: "leader-damage", at: strike, voice: { ids: ["L-P", "L"], kinds: ["hurt-s1", "hurt-s2", "hurt-s3", "hurt"] } },
    ]);
  });

  it("an attack stopped before its combat only sounds as declared; the combat's damage sounds both ways as the attacker strikes", () => {
    const declared = entry({ type: "attackDeclared", player: 0, attacker: "f1", target: "f3" });
    expect(names(planSounds([declared, entry({ type: "attackEnded", attacker: "f1" })], context()))).toEqual(["attack-select"]);
    // Its combat in a later update, where an effect hit the target first.
    const followers = { f1: { def: "F", printing: null }, f3: { def: "F", printing: null } };
    const cues = planSounds([damage("ability", "f9", "f3", 1, followers), damage("attack", "f1", "f3", 2, followers), damage("combat", "f3", "f1", 2, followers)], context());
    expect(cues.map((cue) => [cue.sfx, cue.at])).toEqual([
      ["damage", TIMING.strike],
      ["attack", TIMING.strike],
      ["damage", TIMING.strike],
      ["damage", TIMING.strike],
    ]);
    // No damage, no strike.
    expect(planSounds([damage("attack", "f1", "f3", 0, followers)], context())).toEqual([]);
  });

  it("a leader hurt: light lines up to 3, heavy ones from 4, in turn; one for all the damage of an update", () => {
    const hurt = (amount: number, before: number) => planSounds([damage("ability", "f9", "l2", amount)], context(true, { hurtBefore: () => before }))[0]!.voice!.kinds;
    expect(hurt(3, 0)).toEqual(["hurt-s1", "hurt-s2", "hurt-s3", "hurt"]);
    expect(hurt(1, 4)).toEqual(["hurt-s2", "hurt-s3", "hurt-s1", "hurt"]);
    expect(hurt(4, 0)).toEqual(["hurt-l1", "hurt-l2", "hurt"]);
    expect(hurt(9, 1)).toEqual(["hurt-l2", "hurt-l1", "hurt"]);
    const asked: boolean[] = [];
    const cues = planSounds([damage("ability", "f9", "l2", 1), damage("ability", "f9", "l2", 5)], context(true, { hurtBefore: (_, heavy) => (asked.push(heavy), 0) }));
    expect(cues).toEqual([
      { sfx: "leader-damage", at: 0, voice: { ids: ["L-P", "L"], kinds: ["hurt-s1", "hurt-s2", "hurt-s3", "hurt"] } },
      { sfx: "leader-damage", at: 0, said: { ids: ["L-P", "L"], kinds: ["hurt-s1", "hurt-s2", "hurt-s3", "hurt"] } },
    ]);
    expect(asked).toEqual([false]);
  });

  it("a spell's target is hit after its arrow, and a follower destroyed sounds as it leaves (its own sound first)", () => {
    const log = [
      entry({ type: "cardPlayed", player: 1, card: "r2", def: "S", from: "hand" }, { r2: { def: "S", printing: null } }),
      entry({ type: "cardsSelected", player: 1, cards: ["f3"], source: "r2" }),
      entry({ type: "damageDealt", source: "r2", target: "f3", amount: 3, kind: "ability", combat: false }, { f3: { def: "F", printing: "F-P" } }),
      entry({ type: "cardsMoved", moves: [{ ...move("f3", "c3", zone(0, "field"), zone(0, "cemetery"), "destroy"), before: { abilityDef: "F", controller: 0, counters: {}, names: [], type: "follower" } }] }),
    ];
    const arrow = TIMING.landed + (TIMING.fromCorner - TIMING.landed);
    const hit = arrow + TIMING.strike;
    expect(planSounds(log, context())).toEqual([
      { sfx: "spell", at: 0, voice: { ids: ["S"], kinds: ["p"] } },
      { sfx: "damage", at: hit },
      { sfx: "destroy", at: hit + TIMING.leave, voice: { ids: ["F-P", "F"], kinds: ["d"] } },
      { sfx: "target", at: arrow },
    ]);
    // Animations off: everything at once.
    expect(planSounds(log, context(false)).every((cue) => cue.at === 0)).toBe(true);
    // A Quick play its announcement shows sounds as it opens (the announcement's own sound), not by its arrow.
    expect(planSounds(log, context(), "r2").some((cue) => cue.sfx === "target")).toBe(false);
  });

  it("an amulet destroyed has no line; super-evolving, healing, tokens, the end of the game", () => {
    const cues = planSounds(
      [
        entry({ type: "cardsMoved", moves: [move("a1", "c1", zone(1, "field"), zone(1, "cemetery"), "destroy", "A"), move(null, "t1", null, zone(0, "field"), "effect")] }),
        entry({ type: "evolved", card: "f1", evolveCard: "e1", superEvolved: true, follower: true }, { e1: { def: "EV", printing: "EV-P" } }),
        entry({ type: "leaderDefenseChanged", player: 0, defense: 18, delta: 2 }),
        entry({ type: "gameEnded", result: { winner: 1, reason: "defense" } as never }),
      ],
      context(),
    );
    expect(cues.map((cue) => [cue.sfx, cue.voice ?? null])).toEqual([
      ["destroy", null],
      ["token", null],
      ["super-evolve", { ids: ["EV-P", "EV", "F-P", "F"], kinds: ["e"] }],
      ["heal-2", null],
      ["lose", null],
    ]);
  });

  it("finer sounds: how much is healed, counters put on or removed, cards banished from a deck, several cards selected", () => {
    const heal = (delta: number) => names(planSounds([entry({ type: "leaderDefenseChanged", player: 0, defense: 18, delta })], context()))[0];
    expect([1, 2, 3, 7].map(heal)).toEqual(["heal", "heal-2", "heal-3", "heal-3"]);
    expect(heal(-3)).toBeUndefined();
    // From two before the update: two more, then one off, though there are more than before.
    const counters = (count: number) => entry({ type: "countersChanged", card: "a1", counter: "stack", count });
    expect(names(planSounds([counters(4), counters(3)], context(true, { countBefore: () => 2 })))).toEqual(["counter", "counter-down"]);
    expect(names(planSounds([counters(1)], context(true, { countBefore: () => 2 })))).toEqual(["counter-down"]);
    const banish = (from: string) => names(planSounds([entry({ type: "cardsMoved", moves: [move("x1", "b1", zone(0, from), zone(0, "banished"), "banish")] })], context()));
    expect(banish("deck")).toEqual(["banish-deck"]);
    expect(banish("field")).toEqual(["banish"]);
    const select = (...cards: string[]) => names(planSounds([entry({ type: "cardsSelected", player: 0, cards, source: "f9" })], context()));
    expect(select("f3")).toEqual(["target"]);
    expect(select("f3", "f4")).toEqual(["target-multi"]);
  });

  it("a turn begins: its player's leader's voice, else the common sound (the other player's turn has its own)", () => {
    const begins = (player: 0 | 1) => planSounds([entry({ type: "turnStarted", turn: 3, player })], context());
    expect(begins(0)).toEqual([{ sfx: "turn", at: 0, voice: { ids: ["LD0-P", "LD0"], kinds: ["start"] } }]);
    expect(begins(1)).toEqual([{ sfx: "turn-opponent", at: 0, voice: { ids: ["LD1-P", "LD1"], kinds: ["start"] } }]);
  });

  it("an ability played says its line (by its place in the card's script); not an evolve ability (it sounds as it evolves)", () => {
    const played = (ability: LogEntry["ability"], cards: LogEntry["cards"] = {}): LogEntry => ({ ...entry({ type: "abilityPlayed", player: 0, source: "f1", sourceDef: "F", ability: 1 }, cards), ability });
    // An activated one (CR 10.1.1.1) has a common sound, an automatic one hasn't.
    expect(planSounds([played({ kind: "activated" })], context())).toEqual([{ sfx: "activated", at: 0, voice: { ids: ["F"], kinds: ["s2"] }, skill: true }]);
    expect(planSounds([played({ kind: "automatic" })], context())).toEqual([{ sfx: null, at: 0, voice: { ids: ["F"], kinds: ["s2"] }, skill: true }]);
    // An alternate art of the card may have its own; evolved (another card now), the ability is still the one before.
    expect(planSounds([played({ kind: "automatic" }, { f1: { def: "F", printing: "F-P" } })], context())[0]!.voice!.ids).toEqual(["F-P", "F"]);
    expect(planSounds([played({ kind: "automatic" }, { f1: { def: "EV", printing: "EV-P" } })], context())[0]!.voice!.ids).toEqual(["F"]);
    const evolved = entry({ type: "evolved", card: "f1", evolveCard: "e1", superEvolved: false, follower: true });
    expect(names(planSounds([played({ kind: "activated", evolve: true }), evolved], context()))).toEqual(["evolve"]);
    // An entry of an older message, which doesn't say what it is; an ability given by an effect, which is no card's.
    expect(planSounds([played(undefined)], context())).toEqual([]);
    const given: LogEntry = { ...entry({ type: "abilityPlayed", player: 0, source: "f1", sourceDef: "BP01-001:given", ability: 0 }), ability: { kind: "activated" } };
    expect(planSounds([given], context())).toEqual([{ sfx: "activated", at: 0 }]);
  });

  it("a line that tells a result is only said once the ability has had it", () => {
    // BP02-001: Fanfare, with 3 combo: summon a BP02-T01 (none without room on the field).
    const fanfare: LogEntry = { ...entry({ type: "abilityPlayed", player: 0, source: "f1", sourceDef: "BP02-001", ability: 1 }), ability: { kind: "automatic" } };
    const summoned = (player: 0 | 1, def = "BP02-T01") => entry({ type: "cardsMoved", moves: [move(null, "t1", null, zone(player, "field"), "effect", def)] });
    const says = (...log: LogEntry[]) => planSounds(log, context()).some((cue) => cue.voice?.kinds[0] === "s2");
    expect(says(fanfare, summoned(0))).toBe(true);
    expect(says(fanfare)).toBe(false);
    expect(says(fanfare, summoned(1))).toBe(false);
    expect(says(fanfare, summoned(0, "BP01-T01"))).toBe(false);
    // Another card's doing, after it.
    expect(says(fanfare, entry({ type: "cardPlayed", player: 0, card: "r1", def: "S", from: "hand" }), summoned(0))).toBe(false);
  });

  it("a card put into a hand in public sounds as the table shows it, once it has landed; one's own only with the animations on", () => {
    // The other player's card searched and revealed (no id leaves a deck), and one's own taken from the cemetery: an effect of
    // a card on the table selected it, so it waits for the arrow and the hit before it flies.
    const log = [
      entry({ type: "cardsMoved", moves: [move(null, "h1", zone(1, "deck"), zone(1, "hand"), "effect")] }),
      entry({ type: "cardsSelected", player: 0, cards: ["c2"], source: "f9" }),
      entry({ type: "cardsMoved", moves: [move("c2", "h2", zone(0, "cemetery"), zone(0, "hand"), "effect")] }),
    ];
    const revealed = [
      { id: "h1", hidden: true },
      { id: "h2", hidden: false },
    ];
    const searched = (timed: boolean) => planSounds(log, context(timed), null, revealed).filter((cue) => cue.sfx === "search");
    expect(searched(true)).toEqual([
      { sfx: "search", at: TIMING.flight },
      { sfx: "search", at: TIMING.fromTable + TIMING.strike + TIMING.leave + TIMING.flight },
    ]);
    // Animations off: the other player's card shows face up at once; one's own isn't shaken.
    expect(searched(false)).toEqual([{ sfx: "search", at: 0 }]);
    expect(planSounds(log, context()).some((cue) => cue.sfx === "search")).toBe(false);
  });
});
