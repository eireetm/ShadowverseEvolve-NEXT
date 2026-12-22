import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardView, GameEvent, PlayerView } from "@sve/core";
import type { Catalog } from "../src/app/catalog";
import type { CardInfo, GameUpdate, LogEntry } from "../src/engine/protocol";
import { SIDE_ZONES } from "../src/engine/view-utils";
import { TIMING } from "../src/game/animation/plan";
import { setResourceLists } from "../src/resources/lookup";
import { playBgm, playUpdateSounds, setInBackground } from "../src/resources/sound";

// What plays of an update's sounds (src/resources/sound.ts; which sounds, and when: sound.test.ts), with stand-in audio
// elements that note what they are asked to play.

/** The files asked for, by name ("F-p.mp3"), in order. */
let played: string[] = [];
/** Files that don't play. */
let broken = new Set<string>();
/** The audio elements still playing, by file. */
let playing = new Map<string, EventTarget>();
/** The one of this file ends. */
const ends = (file: string) => playing.get(file)!.dispatchEvent(new Event("ended"));

beforeEach(() => {
  played = [];
  broken = new Set();
  playing = new Map();
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      volume = 1;
      readonly file: string;
      constructor(url: string) {
        super();
        this.file = url.split("/").pop()!;
      }
      async play() {
        played.push(this.file);
        if (!broken.has(this.file)) return void playing.set(this.file, this);
        this.dispatchEvent(new Event("error"));
        throw new Error("not supported");
      }
      pause() {}
    },
  );
});

afterEach(() => {
  playBgm(null);
  setResourceLists([], []);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TYPES: Record<string, string> = { F: "follower", S: "spell", L: "leader" };
const catalog = { def: (id: string) => ({ type: TYPES[id], backFace: id === "EV" ? "EV_back" : undefined }) } as unknown as Catalog;
const side = (player: 0 | 1, more: Record<string, unknown> = {}) => ({ id: player, leader: { id: `l${player}`, def: "L", printing: "L-P" }, ...Object.fromEntries(SIDE_ZONES.map((zone) => [zone, []])), ...more });
const view = (own: Record<string, unknown> = {}) => ({ players: [side(0, own), side(1)], resolution: [] }) as unknown as PlayerView;
const LEADER = { l1: { def: "L", printing: "L-P" } };
const FOLLOWER = { f1: { def: "F", printing: "F" } };

type Event_ = [event: GameEvent, cards?: Record<string, CardInfo>, ability?: LogEntry["ability"]];
function update(events: Event_[], more: Partial<GameUpdate> = {}): void {
  const log = events.map(([event, cards = {}, ability], i): LogEntry => ({ seq: i + 1, turn: 1, event, cards, ...(ability ? { ability } : {}) }));
  playUpdateSounds({ perspective: 0, view: view(), log, logReset: false, announcement: null, ...more } as GameUpdate, null, catalog, null);
}
const files = (...names: string[]) => setResourceLists(names.map((name) => (/^[A-Z]/.test(name) ? `audio/cards/${name}.mp3` : `audio/sfx/${name}.wav`)), []);

const play: Event_ = [{ type: "cardPlayed", player: 0, card: "r1", def: "F", from: "hand" }, { r1: { def: "F", printing: "F" } }];
const declare: Event_ = [{ type: "attackDeclared", player: 0, attacker: "f1", target: "l1" }, { ...FOLLOWER, ...LEADER }];
const strike = (amount: number): Event_ => [{ type: "damageDealt", source: "f1", target: "l1", amount, kind: "attack", combat: false }, { ...FOLLOWER, ...LEADER }];
const evolve: Event_ = [{ type: "evolved", card: "f1", evolveCard: "e1", superEvolved: true, follower: true }, { ...FOLLOWER, e1: { def: "EV", printing: "EV" } }];
const destroy: Event_ = [
  { type: "cardsMoved", moves: [{ card: "f1", newCard: "c1", def: "F", printing: "F", owner: 0, from: { player: 0, zone: "field", faceUp: true }, to: { player: 0, zone: "cemetery", faceUp: true }, reason: "destroy", before: null }] },
];
const ability = (n: number, kind: "activated" | "automatic", def = "F"): Event_ => [{ type: "abilityPlayed", player: 0, source: "f1", sourceDef: def, ability: n - 1 }, {}, { kind }];

describe("what is said takes the place of the common effect", () => {
  const common = ["play", "attack-select", "attack", "leader-damage", "super-evolve", "destroy"];

  it("a card with its lines says them, and makes no common sound for the same thing", () => {
    files(...common, "F-p", "F-a", "EV-e", "F-d", "L-hurt-s1");
    for (const [event, line] of [[play, "F-p.mp3"], [declare, "F-a.mp3"], [strike(2), "L-hurt-s1.mp3"], [evolve, "EV-e.mp3"], [destroy, "F-d.mp3"]] as const) {
      played = [];
      update([event]);
      vi.advanceTimersByTime(5000);
      expect(played).toEqual([line]);
    }
  });

  it("without lines, the common sounds: a light one as an attack is declared, its own as it strikes", () => {
    files(...common);
    update([play, declare]);
    expect(played).toEqual(["play.wav", "attack-select.wav"]);
    played = [];
    update([strike(2)]);
    expect(played).toEqual([]);
    vi.advanceTimersByTime(TIMING.strike);
    expect(played).toEqual(["attack.wav", "leader-damage.wav"]);
    played = [];
    update([evolve, destroy]);
    expect(played).toEqual(["super-evolve.wav", "destroy.wav"]);
  });

  it("a file that is broken gives way to the next, and isn't tried again", async () => {
    files("play", "F-p", "evolve", "EV-e", "F-e");
    broken = new Set(["F-p.mp3", "EV-e.mp3", "F-e.mp3"]);
    update([play]);
    expect(played).toEqual(["F-p.mp3", "play.wav"]);
    update([play]);
    expect(played).toEqual(["F-p.mp3", "play.wav", "play.wav"]);
    played = [];
    // The evolve card's line, the follower's, then the common sound of evolving (there is none of super-evolving).
    update([evolve]);
    expect(played).toEqual(["EV-e.mp3", "F-e.mp3", "evolve.wav"]);
    // Nothing is left to be said: an ability's line doesn't wait for one.
    files("F-s1");
    played = [];
    update([ability(1, "automatic")]);
    await vi.advanceTimersByTimeAsync(200);
    expect(played).toEqual(["F-s1.mp3"]);
  });

  it("a back face has its own lines, before its front's follower's", () => {
    files("EV-a", "EV_back-a", "F-a");
    const follower = { id: "f1", def: "F", printing: "F", controller: 0, evolvedWith: "e1", backFace: false, hidden: false } as unknown as CardView;
    const evolved = { id: "e1", def: "EV", printing: "EV", controller: 0, evolvedWith: null, backFace: true, hidden: false } as unknown as CardView;
    update([declare], { view: view({ field: [follower], evolveZone: [evolved] }) });
    expect(played).toEqual(["EV_back-a.mp3"]);
  });
});

describe("a leader hurt", () => {
  it("says its lines in turn, light and heavy apart, once for all the damage of an update; afresh in another game", () => {
    files("leader-damage", "L-hurt-s1", "L-hurt-s2", "L-hurt-s3", "L-hurt-l1", "L-hurt-l2");
    const hit = (...amounts: number[]) => {
      played = [];
      update(amounts.map((amount): Event_ => [{ type: "damageDealt", source: "f9", target: "l1", amount, kind: "ability", combat: false }, LEADER]));
      return played;
    };
    expect([hit(1), hit(3), hit(2), hit(1)]).toEqual([["L-hurt-s1.mp3"], ["L-hurt-s2.mp3"], ["L-hurt-s3.mp3"], ["L-hurt-s1.mp3"]]);
    expect([hit(4), hit(8), hit(5)]).toEqual([["L-hurt-l1.mp3"], ["L-hurt-l2.mp3"], ["L-hurt-l1.mp3"]]);
    expect(hit(1, 1, 1)).toEqual(["L-hurt-s2.mp3"]);
    update([], { logReset: true });
    expect(hit(1)).toEqual(["L-hurt-s1.mp3"]);
    // One line for both.
    files("leader-damage", "L-hurt");
    expect([hit(1), hit(9)]).toEqual([["L-hurt.mp3"], ["L-hurt.mp3"]]);
    // Paying defense isn't being hurt.
    played = [];
    update([[{ type: "leaderDefenseChanged", player: 1, defense: 18, delta: -2 }]]);
    expect(played).toEqual([]);
  });
});

describe("an ability's line", () => {
  it("waits until nobody speaks; of a chain, one waits, and an activated ability left out has its common sound", () => {
    files("activated", "F-p", "F-s1", "F-s2", "F-s3");
    update([play, ability(1, "automatic"), ability(2, "automatic"), ability(3, "activated")]);
    expect(played).toEqual(["F-p.mp3", "activated.wav"]);
    vi.advanceTimersByTime(1000);
    expect(played).toHaveLength(2);
    ends("F-p.mp3");
    vi.advanceTimersByTime(100);
    expect(played).toEqual(["F-p.mp3", "activated.wav", "F-s1.mp3"]);
    vi.advanceTimersByTime(5000);
    expect(played).toHaveLength(3);
  });

  it("takes the common sound's place when it is said; the same one isn't said twice at once; not long after", () => {
    files("activated", "F-p", "F-s1");
    update([ability(1, "activated")]);
    vi.advanceTimersByTime(200);
    expect(played).toEqual(["F-s1.mp3"]);
    ends("F-s1.mp3");
    update([ability(1, "activated")]);
    vi.advanceTimersByTime(200);
    expect(played).toEqual(["F-s1.mp3", "activated.wav"]);
    // Somebody speaks for a long time: too late for it.
    vi.advanceTimersByTime(2000);
    played = [];
    update([play, ability(1, "automatic")]);
    vi.advanceTimersByTime(4000);
    ends("F-p.mp3");
    vi.advanceTimersByTime(4000);
    expect(played).toEqual(["F-p.mp3"]);
  });

  it("isn't said once the game is left, or in the background", () => {
    files("F-s1");
    update([ability(1, "automatic")]);
    playBgm("menu");
    vi.advanceTimersByTime(5000);
    update([ability(1, "automatic")]);
    setInBackground(true);
    vi.advanceTimersByTime(5000);
    setInBackground(false);
    vi.advanceTimersByTime(5000);
    expect(played).toEqual([]);
  });
});

it("a Quick announcement is heard among many sounds at once", () => {
  files("quick", "play", "heal", "buff", "counter", "shuffle");
  update(
    [
      play,
      [{ type: "deckShuffled", player: 0 }],
      [{ type: "leaderDefenseChanged", player: 0, defense: 20, delta: 1 }],
      [{ type: "statsGained", card: "f1", attack: 1, defense: 1 }],
      [{ type: "countersChanged", card: "f1", counter: "stack", count: 1 }],
    ],
    { announcement: { seq: 3, player: 1, card: { def: "S", printing: null }, ability: null, source: "q1", targets: [], choices: [] } },
  );
  expect(played).toEqual(["quick.wav", "play.wav", "shuffle.wav", "heal.wav"]);
});
