// The sounds: background music for each screen, and sound effects for what happens in a game and for
// the interface's buttons. Silent unless the player put the files in public/audio. Which effects an update makes, and
// when, is planned in sound-plan.ts (what is said takes the place of the common effect); this plays them.
import type { CardId, PlayerId, PlayerView } from "@sve/core";
import type { Catalog } from "../app/catalog";
import { getSettings, subscribeSettings } from "../app/settings";
import type { GameUpdate } from "../engine/protocol";
import { findCard } from "../engine/view-utils";
import { displayOf } from "../game/card/display";
import { bgmUrl, sfxUrls, soundBroken, voiceUrls } from "./lookup";
import { planSounds, type BgmName, type SfxName, type VoiceKind } from "./sound-plan";

/** At most this many sounds start at the same moment (a big batch isn't noisy). */
const AT_ONCE = 4;

/** The lines being said. */
const speaking = new Set<HTMLAudioElement>();

/** Play a sound: the first of these files, or the next one if it is broken. The first `lines` of them are said by someone. */
function play(urls: readonly string[], lines = 0): void {
  const [url, ...others] = urls;
  if (url === undefined || inBackground) return;
  const audio = new Audio(url);
  audio.volume = getSettings().volume;
  const over = () => void speaking.delete(audio);
  if (lines > 0) {
    speaking.add(audio);
    for (const event of ["ended", "pause"]) audio.addEventListener(event, over);
  }
  audio.addEventListener("error", () => {
    over();
    soundBroken(url);
    play(others, lines - 1);
  });
  // The browser may refuse sound before the first click: nothing to do.
  void audio.play().catch(over);
}

/** A common sound effect (or a more general one), if the player has one. */
export const playSfx = (name: SfxName): void => play(sfxUrls(name));

/** An ability's line starts this long after the ability is played (ms), once nobody speaks; it isn't said after so long. */
const SKILL = { after: 160, again: 100, patience: 3500 } as const;
/** The same line isn't said twice within this time (the same ability of two cards). */
const SKILL_REPEAT = 1500;
let waitingSkill: number | undefined;
let lastSkill: { url: string; at: number } | null = null;

/**
 * Say an ability's line, after the lines being said (the card's own as it is played, for its Fanfare). One waits at a time:
 * of a chain of abilities the first is said, not all of them long after. False: this one won't be.
 */
function saySkill(urls: readonly string[]): boolean {
  const now = performance.now();
  const [url] = urls;
  if (url === undefined || inBackground || waitingSkill !== undefined || (lastSkill?.url === url && now - lastSkill.at < SKILL_REPEAT)) return false;
  const say = () => {
    waitingSkill = undefined;
    if (inBackground || performance.now() - now > SKILL.patience) return;
    if (speaking.size > 0) {
      waitingSkill = window.setTimeout(say, SKILL.again);
      return;
    }
    lastSkill = { url, at: performance.now() };
    play(urls, urls.length);
  };
  waitingSkill = window.setTimeout(say, SKILL.after);
  return true;
}

/** How many times each leader was hurt lightly and heavily, for its lines to take turns. */
const hurts = new Map<string, number>();
function hurtBefore(leader: CardId, heavy: boolean): number {
  const key = `${leader} ${heavy}`;
  const before = hurts.get(key) ?? 0;
  hurts.set(key, before + 1);
  return before;
}

/** The game is another one, or left: no line of it is waited for any more, nor for one whose end was never told. */
function endLines(): void {
  window.clearTimeout(waitingSkill);
  waitingSkill = undefined;
  lastSkill = null;
  speaking.clear();
  hurts.clear();
}

/** The numbers of the card showing for `id` in these views: an evolved follower's evolve card first, then the card. */
function shownIds(views: (PlayerView | null)[], catalog: Catalog | null, id: CardId): string[] {
  for (const view of views) {
    const card = view ? findCard(view, id) : null;
    if (!card || !view) continue;
    const ids = [card.printing, card.def];
    if ((card.evolvedWith || card.backFace) && catalog) {
      const shown = displayOf(card, view.players[card.controller], catalog);
      // A back face has its own lines, under its printing's number with "_back" (as its picture).
      ids.unshift(shown.back && shown.printing ? `${shown.printing}_back` : (shown.printing ?? ""), shown.def);
    }
    return ids.filter((x) => x !== "");
  }
  return [];
}

/** The numbers of a player's leader in a view: its printing, then its definition (the one the game is played with). */
function leaderIds(view: PlayerView, player: PlayerId): string[] {
  const leader = view.players[player].leader;
  return leader ? [...new Set([leader.printing, leader.def].filter((x): x is string => !!x))] : [];
}

/** A leader's voice (public/audio/cards/<leader>-<kind>), if the person has it: a quick chat line of its player. */
export function playLeaderVoice(update: GameUpdate, player: PlayerId, kind: VoiceKind): void {
  const urls = voiceUrls({ ids: leaderIds(update.view, player), kinds: [kind] });
  play(urls, urls.length);
}

/**
 * Play the sounds of an update (`previous`: the view before it, where cards that have left were). Each card's own line is
 * said; the common sound of a kind plays once for the cards without one.
 */
export function playUpdateSounds(update: GameUpdate, previous: PlayerView | null, catalog: Catalog | null, lastAnnouncement: number | null): void {
  if (update.logReset) {
    endLines();
    return;
  }
  // The cards put into a hand in public, and the cards of a hand revealed, that the table shows (game/animation/reveal.ts),
  // face down there or not.
  const revealed = [...(update.toHand ?? []).map((c) => ({ ...c, inHand: false })), ...(update.handReveals ?? []).map((c) => ({ ...c, inHand: true }))].flatMap((c) => {
    const card = update.view.players[c.player].hand.find((h) => h.id === c.id);
    return card ? [{ id: c.id, hidden: card.hidden, inHand: c.inHand }] : [];
  });
  const cues = planSounds(
    update.log,
    {
      perspective: update.perspective,
      typeOf: (def) => catalog?.def(def)?.type,
      shownIds: (id) => shownIds([update.view, previous], catalog, id),
      leaderIds: (player) => leaderIds(update.view, player),
      countBefore: (id, counter) => (previous ? findCard(previous, id)?.counters[counter] : undefined) ?? 0,
      hurtBefore,
      timed: getSettings().animations,
    },
    update.announcement?.source ?? null,
    revealed,
  );
  // First: it isn't one of those left out when many start at once.
  if (update.announcement && update.announcement.seq !== lastAnnouncement) cues.unshift({ sfx: "quick", at: 0 });
  // One sound per file and moment.
  const planned = new Map<string, { urls: string[]; lines: number; at: number }>();
  for (const { sfx, voice, said, skill, at } of cues) {
    if (said && voiceUrls(said).length > 0) continue;
    let lines = voice ? voiceUrls(voice) : [];
    if (skill && lines.length > 0) {
      if (saySkill(lines)) continue;
      // Not its turn: the common sound, if there is one.
      lines = [];
    }
    const urls = [...lines, ...(sfx ? sfxUrls(sfx) : [])];
    const key = `${urls[0]}@${at}`;
    if (urls.length > 0 && !planned.has(key)) planned.set(key, { urls, lines: lines.length, at });
  }
  const byMoment = new Map<number, number>();
  for (const { urls, lines, at } of planned.values()) {
    const n = byMoment.get(at) ?? 0;
    if (n >= AT_ONCE) continue;
    byMoment.set(at, n + 1);
    if (at <= 0) play(urls, lines);
    else window.setTimeout(() => play(urls, lines), at);
  }
}

// Background music: one loop at a time, faded between screens. A browser plays sound only after the page has been clicked
// or typed in once: until then the music waits for that.
const FADE_MS = 500;
let music: { name: BgmName; url: string; audio: HTMLAudioElement } | null = null;
let waitingForGesture = false;
/** The app is in the background (setInBackground). */
let inBackground = false;
/** Music fading out after a change of screen (paused at once when the app goes to the background). */
const leaving = new Set<HTMLAudioElement>();

/** The fade each music element is in (a newer one stops the older). */
const fades = new WeakMap<HTMLAudioElement, number>();
let fadeSeq = 0;

function fade(audio: HTMLAudioElement, to: number, done?: () => void): void {
  const id = ++fadeSeq;
  fades.set(audio, id);
  const from = audio.volume;
  const start = performance.now();
  const step = (now: number) => {
    if (fades.get(audio) !== id) return;
    // A frame's time may come a little before the start.
    const t = Math.min(1, Math.max(0, (now - start) / FADE_MS));
    audio.volume = Math.min(1, Math.max(0, from + (to - from) * t));
    if (t < 1) requestAnimationFrame(step);
    else done?.();
  };
  requestAnimationFrame(step);
}

function start(audio: HTMLAudioElement): void {
  void audio.play().then(
    () => fade(audio, getSettings().bgmVolume),
    () => {
      if (waitingForGesture) return;
      waitingForGesture = true;
      const retry = () => {
        waitingForGesture = false;
        window.removeEventListener("pointerdown", retry);
        window.removeEventListener("keydown", retry);
        if (music && !inBackground) start(music.audio);
      };
      window.addEventListener("pointerdown", retry);
      window.addEventListener("keydown", retry);
    },
  );
}

/** Play a screen's music (null: none); the same music goes on, another one fades in. */
export function playBgm(name: BgmName | null): void {
  if (name !== "battle") endLines();
  const url = name ? bgmUrl(name) : null;
  if (music && music.name === name && music.url === url) return;
  const old = music;
  // In the background the old music is already paused: nothing to fade.
  if (old && !old.audio.paused) {
    leaving.add(old.audio);
    fade(old.audio, 0, () => {
      old.audio.pause();
      leaving.delete(old.audio);
    });
  }
  music = null;
  if (!name || !url) return;
  const audio = new Audio(url);
  audio.loop = true;
  audio.volume = 0;
  music = { name, url, audio };
  // In the background it starts when the app is back.
  if (!inBackground) start(audio);
}

/**
 * The app went to the background (another app in front, the screen off, the app being closed) or came back. The phone
 * apps' web view would go on playing there: the music pauses where it is and goes on, faded in, when the app is back;
 * sound effects of that time aren't played.
 */
export function setInBackground(away: boolean): void {
  if (away === inBackground) return;
  inBackground = away;
  if (away) {
    for (const audio of leaving) audio.pause();
    leaving.clear();
  }
  if (!music) return;
  // A fade under way stops here.
  fades.set(music.audio, ++fadeSeq);
  if (away) {
    music.audio.pause();
  } else {
    music.audio.volume = 0;
    start(music.audio);
  }
}

// The music follows its volume setting at once (a fade in stops there).
let bgmVolume = getSettings().bgmVolume;
subscribeSettings((settings) => {
  if (settings.bgmVolume === bgmVolume) return;
  bgmVolume = settings.bgmVolume;
  if (!music || music.audio.paused) return;
  fades.set(music.audio, ++fadeSeq);
  music.audio.volume = Math.min(1, Math.max(0, bgmVolume));
});

/** The interface's click sound: buttons, menu items, checkboxes and choices, links in card text (installed once by the app). */
export function installClickSound(): () => void {
  const onClick = (e: MouseEvent) => {
    const target = e.target instanceof Element ? e.target.closest("button, [role=menuitem], summary, select, input[type=checkbox], input[type=radio], .sve-card-link") : null;
    if (target && !(target as HTMLButtonElement).disabled) playSfx("click");
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
