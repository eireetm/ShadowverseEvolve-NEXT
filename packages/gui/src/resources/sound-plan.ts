// Which sounds an update makes, and when (pure: tested in Node). The files:
//  - common sound effects: public/audio/sfx/<name>.<ext>; a missing one gives way to the more general one (SFX: "heal-3"
//    to "heal"), else stays silent;
//  - what a card says: public/audio/cards/<number>-p (played), -a (attacks), -d (destroyed; followers), -e (evolves), -s<n>
//    (its n-th ability, skill-lines.ts), named by the player. <number> is tried as the printing, then the card's definition
//    (an alternate art may have its own); for an evolved follower, its evolve card's first (a back face's with "_back");
//  - what a leader says: public/audio/cards/<leader's number>-start (its player's turn begins), -hurt-s1 to -s3 (it takes 1-3
//    damage), -hurt-l1, -l2 (4 or more), -hurt (either), and one for each quick chat line (-greet, -thank ...:
//    net/messages.ts QUICK_CHATS, played as it is said, resources/sound.ts). In Cross Craft, the leader the game is played
//    with (in front on the table);
//  - background music: public/audio/bgm/<name>.<ext>, one per screen (BGM).
// What is said takes the place of the common effect for the same thing, which then stays silent; what comes of it (cards
// drawn, damage, tokens ...) sounds as ever. The effects keep to the animation's times (animation/plan.ts): a hit sounds as
// it shows, a destroyed card as it leaves.
import type { CardId, CardType, DefId, PlayerId } from "@sve/core";
import type { LogEntry } from "../engine/protocol";
import type { QuickChatId } from "../net/messages";
import { flightDelay, planFlights, planTimeline, TIMING } from "../game/animation/plan";
import { skillLine } from "./skill-lines";

/** The common sound effects: public/audio/sfx/<name>, and the more general ones played instead when it is missing. */
export const SFX = {
  /** Cards drawn. */
  draw: [],
  /**
   * A card put into a hand in public (searched and revealed, taken from a cemetery), or a card of a hand revealed, is shown on
   * the table (game/animation/reveal.ts): the other player's turning face up, one's own shaking.
   */
  search: [],
  /** A spell played. */
  spell: ["play"],
  /** A follower played. */
  follower: ["play"],
  /** An amulet played. */
  amulet: ["play"],
  /** An activated ability played (CR 10.1.1.1, 8.3.1), but an evolve ability (CR 12.2.1): that one sounds as it evolves. */
  activated: [],
  /** A follower attacks: its red arrow points at the target. */
  "attack-select": ["target"],
  /** ... and strikes it, dealing damage (nothing stopped the attack). */
  attack: [],
  /** Damage to a follower. */
  damage: [],
  /** Damage to a leader. */
  "leader-damage": ["damage"],
  /** A follower or amulet destroyed. */
  destroy: [],
  /** A follower evolves. */
  evolve: [],
  /** A follower super-evolves. */
  "super-evolve": ["evolve"],
  /** A leader heals, or is given defense: 1; 2; 3 or more. */
  heal: [],
  "heal-2": ["heal"],
  "heal-3": ["heal"],
  /** A card gains attack or defense. */
  buff: [],
  /** An effect selects a card (the blue arrows); several. */
  target: [],
  "target-multi": ["target"],
  /** Tokens are created. */
  token: [],
  /** Cards are banished; from a deck. */
  banish: [],
  "banish-deck": ["banish"],
  /** Cards are discarded. */
  discard: [],
  /** A card returns from the field to the hand. */
  bounce: [],
  /** Counters are put on a card; removed from it. */
  counter: [],
  "counter-down": ["counter"],
  /** A deck is shuffled. */
  shuffle: [],
  /** A die is rolled: played as its window's die tumbles (game/board/DiceRoll.tsx). */
  dice: [],
  /** A turn begins; the other player's. */
  turn: [],
  "turn-opponent": ["turn"],
  /** A Quick card or ability resolved: its announcement opens. */
  quick: [],
  /** The game begins (who goes first is known). */
  "game-start": [],
  /** The person at the screen won, lost. */
  win: [],
  lose: [],
  /** A button, a menu item, a checkbox of the interface. */
  click: [],
} as const satisfies Record<string, readonly string[]>;

export type SfxName = keyof typeof SFX;

/** The background music of each screen: menu (main menu, settings, game setup), deck (the deck builder), battle (a game). */
export const BGM = ["menu", "deck", "battle"] as const;
export type BgmName = (typeof BGM)[number];

/** A leader hurt lightly or heavily: its lines, said in turn; "hurt": one for both. */
const HURT = { light: ["hurt-s1", "hurt-s2", "hurt-s3"], heavy: ["hurt-l1", "hurt-l2"] } as const;
/** This much damage at once is heavy. */
const HEAVY = 4;

/**
 * What a card says: played ("p"), attacks ("a"), destroyed ("d"), evolves ("e"), its n-th ability ("s2"); a leader: its
 * player's turn ("start"), hurt, a quick chat line.
 */
export type VoiceKind = "p" | "a" | "d" | "e" | `s${number}` | "start" | (typeof HURT)["light" | "heavy"][number] | "hurt" | QuickChatId;

/** A line to look for: the numbers and kinds it may be under, the first there is (lookup.ts). */
export interface Voice {
  ids: string[];
  kinds: VoiceKind[];
}

/** A sound to play: what is said if there is a file for it (`voice`), else the common effect. */
export interface SoundCue {
  /** Null: nothing in the line's place (an automatic ability). */
  sfx: SfxName | null;
  voice?: Voice;
  /** A line of another moment that stands for this effect too: with a file for it, this one is silent. */
  said?: Voice;
  /** `voice` is an ability's: it waits for the lines being said (sound.ts). */
  skill?: true;
  /** When (ms after the update is shown). */
  at: number;
}

export interface SoundContext {
  /** Whose side "win" and "lose" are told from. */
  perspective: PlayerId;
  /** A definition's card type (the catalog). */
  typeOf(def: DefId): CardType | undefined;
  /** The numbers to look up for a card on the table now or just before the update: an evolved follower's evolve card first. */
  shownIds(id: CardId): string[];
  /** The numbers to look up for a player's leader (its voices). */
  leaderIds(player: PlayerId): string[];
  /** How many of these counters a card had before the update. */
  countBefore(id: CardId, counter: string): number;
  /** How many times this leader has been hurt this way before (its lines take turns): counts this one. */
  hurtBefore(id: CardId, heavy: boolean): number;
  /** Keep to the animation's times (animations on); else everything sounds at once. */
  timed: boolean;
}

const PLAYED: Partial<Record<CardType, SfxName>> = { spell: "spell", follower: "follower", amulet: "amulet" };

/**
 * A card an update put into a hand in public (GameUpdate.toHand) or revealed in a hand (GameUpdate.handReveals, `inHand`), and
 * whether it is hidden there for the person (face down).
 */
export interface RevealedCard {
  id: CardId;
  hidden: boolean;
  inHand?: boolean;
}

/** The numbers of a card to look up: the printing, then the definition (no duplicates, none empty). */
const numbers = (...ids: (string | null | undefined)[]): string[] => [...new Set(ids.filter((id): id is string => !!id && !id.includes(":")))];

/**
 * The sounds of an update (`skip`: the Quick play its announcement shows, which sounds as it opens; `revealed`: the cards it
 * put into a hand in public).
 */
export function planSounds(entries: readonly LogEntry[], ctx: SoundContext, skip: CardId | null = null, revealed: readonly RevealedCard[] = []): SoundCue[] {
  const plan = planTimeline(entries, skip);
  const time = (at: number) => (ctx.timed ? at : 0);
  const hitAt = (id: CardId | null): number | undefined => (id !== null ? plan.hits.get(id) : undefined);
  const cues: SoundCue[] = [];
  const cue = (sfx: SoundCue["sfx"], at = 0, lines: Omit<SoundCue, "sfx" | "at"> = {}) => cues.push({ sfx, at: time(at), ...lines });
  /** Each card's counters as the entries so far left them (an update may put some on and take some off). */
  const counts = new Map<string, number>();
  /** The leaders hurt so far in this update, and their line: one for all of it. */
  const hurt = new Map<CardId, Voice>();
  for (const [index, { event, cards, ability }] of entries.entries()) {
    const idsOf = (id: CardId): string[] => numbers(...ctx.shownIds(id), cards[id]?.printing, cards[id]?.def);
    switch (event.type) {
      case "gameStarted":
        cue("game-start");
        break;
      case "turnStarted":
        cue(event.player === ctx.perspective ? "turn" : "turn-opponent", 0, { voice: { ids: ctx.leaderIds(event.player), kinds: ["start"] } });
        break;
      case "deckShuffled":
        cue("shuffle");
        break;
      case "cardPlayed": {
        const sfx = PLAYED[ctx.typeOf(event.def) ?? "spell"] ?? "spell";
        cue(sfx, 0, { voice: { ids: numbers(cards[event.card]?.printing, event.def), kinds: ["p"] } });
        break;
      }
      case "abilityPlayed": {
        // An evolve ability sounds as the follower evolves; an automatic one has no common sound.
        if (ability?.evolve || (ability?.kind !== "activated" && ability?.kind !== "automatic")) break;
        const sfx = ability.kind === "activated" ? "activated" : null;
        const voice = skillLine(entries, index);
        if (voice) cue(sfx, 0, { voice, skill: true });
        else if (sfx) cue(sfx);
        break;
      }
      case "attackDeclared":
        // A light sound: it may still be stopped (the Quick window follows, CR 8.4.7).
        cue("attack-select", 0, { voice: { ids: idsOf(event.attacker), kinds: ["a"] } });
        break;
      case "damageDealt": {
        if (event.amount <= 0) break;
        // An attack's damage, both ways (CR 8.4.9), sounds as the attacker strikes, whatever hit the same card before.
        const attacker = event.kind === "attack" ? event.source : event.kind === "combat" ? event.target : null;
        const lunge = attacker !== null ? plan.lunges.find((l) => l.attacker === attacker) : undefined;
        const at = lunge ? lunge.at + TIMING.strike : (hitAt(event.target) ?? 0);
        if (event.kind === "attack" && event.source !== null) cue("attack", at, { said: { ids: idsOf(event.source), kinds: ["a"] } });
        const target = cards[event.target];
        if (target === undefined || ctx.typeOf(target.def) !== "leader") {
          cue("damage", at);
          break;
        }
        const said = hurt.get(event.target);
        if (said) {
          cue("leader-damage", at, { said });
          break;
        }
        const heavy = event.amount >= HEAVY;
        const lines = heavy ? HURT.heavy : HURT.light;
        const turn = ctx.hurtBefore(event.target, heavy) % lines.length;
        const voice: Voice = { ids: idsOf(event.target), kinds: [...lines.slice(turn), ...lines.slice(0, turn), "hurt"] };
        hurt.set(event.target, voice);
        cue("leader-damage", at, { voice });
        break;
      }
      case "leaderDefenseChanged":
        if (event.delta > 0) cue(event.delta >= 3 ? "heal-3" : event.delta === 2 ? "heal-2" : "heal");
        break;
      case "statsGained":
        if (event.attack > 0 || event.defense > 0) cue("buff", hitAt(event.card) ?? 0);
        break;
      case "evolved":
        cue(event.superEvolved ? "super-evolve" : "evolve", 0, { voice: { ids: numbers(...idsOf(event.evolveCard), ...idsOf(event.card)), kinds: ["e"] } });
        break;
      case "countersChanged": {
        const key = `${event.card} ${event.counter}`;
        const before = counts.get(key) ?? ctx.countBefore(event.card, event.counter);
        counts.set(key, event.count);
        cue(event.count < before ? "counter-down" : "counter");
        break;
      }
      case "cardsMoved":
        for (const move of event.moves) {
          // A card hit on its way out sounds as it leaves (animation/plan.ts).
          const struck = hitAt(move.card);
          const leaves = struck !== undefined ? struck + TIMING.leave : 0;
          if (move.reason === "draw" && move.to.zone === "hand") cue("draw");
          else if (move.card === null && move.from === null) cue("token");
          else if (move.reason === "destroy" && move.from?.zone === "field") {
            const follower = (move.before?.type ?? ctx.typeOf(move.def)) === "follower";
            const ids = move.card !== null ? numbers(...ctx.shownIds(move.card), move.printing, move.def) : numbers(move.printing, move.def);
            cue("destroy", leaves, follower ? { voice: { ids, kinds: ["d"] } } : {});
          } else if (move.reason === "banish") cue(move.from?.zone === "deck" ? "banish-deck" : "banish", leaves);
          else if (move.reason === "discard") cue("discard");
          else if (move.from?.zone === "field" && move.to.zone === "hand") cue("bounce", leaves);
        }
        break;
      case "gameEnded":
        if (event.result.winner !== null) cue(event.result.winner === ctx.perspective ? "win" : "lose");
        break;
      default:
        break;
    }
  }
  if (plan.selections.length > 0) cue(plan.selections.length > 1 ? "target-multi" : "target", Math.min(...plan.selections.map((s) => s.at)));
  // Cards put into a hand in public, as the table shows them: once each has landed (its flight may wait for an arrow
  // pointing at it, game/animation/reveal.ts), a hand's revealed cards once the flights have landed; one's own, face up
  // anyway, is only shaken with the animations on.
  if (revealed.length > 0) {
    const landing = new Map(planFlights(entries).flatMap((f) => (f.card !== null ? [[f.card, flightDelay(f, plan) + TIMING.flight] as const] : [])));
    for (const { id, hidden, inHand } of revealed) if (hidden || ctx.timed) cue("search", inHand ? TIMING.flight : (landing.get(id) ?? 0));
  }
  return cues;
}
