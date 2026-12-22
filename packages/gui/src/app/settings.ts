// Per-viewer settings, remembered in the browser (localStorage). Everything works without it (private windows, blocked
// storage): the defaults are used. The PC release also keeps most of them in its settings.ini (settings-file.ts).
import { useSyncExternalStore } from "react";
import { knownController, type FormatId, type SeatController, type TurnOrder } from "../engine/protocol";
import { TOTAL_LIMIT, TURN_LIMIT } from "../net/messages";
import type { TurnServer } from "../net/relays";

/** "zh-Hant": Traditional Chinese, the Simplified Chinese converted (i18n/hant.ts). */
export type UiLang = "en" | "zh" | "zh-Hant" | "ja";
export type CardLang = "en" | "cn" | "zh-Hant" | "ja";
/** How a phone app's screen turns: with the phone, or held sideways or upright whatever the phone does (host/native.ts). */
export type ScreenMode = "auto" | "landscape" | "portrait";

export interface Settings {
  uiLang: UiLang;
  cardLang: CardLang;
  /** The worker's pause before each bot answer. */
  botDelayMs: number;
  /** The sound effects' volume, 0–1 (sounds play only when the player provided them: public/audio). */
  volume: number;
  /** The background music's volume, 0–1. */
  bgmVolume: number;
  /** The table's animations (cards flying, numbers, ...). */
  animations: boolean;
  /** The Android and iOS apps on a phone: the screen turns with the phone, or stays sideways or upright (a tablet stays sideways). */
  screenMode: ScreenMode;
  /** The dice window is off (game/board/DiceRoll.tsx): dice rolled aren't shown, and no answer waits for them to land. */
  diceRollsOff: boolean;
  /** Ending one's main phase asks first: "End the main phase?" (game/board/EndMainConfirm.tsx), against mis-taps. */
  confirmEndMain: boolean;
  /** In one's own main phase, followers with Ward come onto the field without asking whether engaged: they don't (ward-entry.ts). */
  skipWardEntry: boolean;
  /** A phone held upright: how much of the room under the card panel the log takes, 0–1 (game/phone/PortraitLog.tsx). */
  portraitLog: number;
  /** The last game setup (deck files, who plays each seat). */
  setupDecks: [string, string];
  setupControllers: [SeatController, SeatController];
  /** Who goes first in the games started from the setup (advanced). */
  setupTurnOrder: TurnOrder;
  /** The format decks are built and games are played in (the deck builder and the game setup share it). */
  format: FormatId;
  /** The restriction list chosen for each format (a file of restrictions/, or none). */
  restrictionLists: Partial<Record<FormatId, string | null>>;
  /** The deck file the deck builder edited last. */
  builderDeck: string | null;
  /** The deck builder's pool lists every printing (alternate arts) instead of one per card. */
  builderAllPrintings: boolean;
  /** The deck builder on a phone held upright: how much of its height the deck takes, 0–1 (decks/phone/DeckGrip.tsx; null: the usual). */
  builderDeckHeight: number | null;
  /** How see-through the interface is, 0–0.6 (null: the style's own, public/theme.css or the built-in one). */
  uiTransparency: number | null;
  /** The printing each token is shown with, by its definition (token-art.ts; the look only). None: its own. */
  tokenArt: Record<string, string>;
  /** A person picks the mat slot of each card they put on the field or into the EX area (the look only). */
  manualSlots: boolean;
  /** Manual debugging: clicks on cards, decks, leaders and point panels open what can be done by hand. */
  manualDebug: boolean;
  /** After each Quick card or ability, the game waits until the person has seen it (who played what, its targets). */
  announceQuick: boolean;
  /** Online play: the player's own TURN relay, for networks that can't connect directly (empty urls: none). */
  turn: TurnServer;
  /** Online play: the name the other player and the spectators see, and the server's lobby ("xxx 的房间"); "": none given. */
  playerName: string;
  /** Online play on the server: a finished game is kept on the server (to train the bots), if both players allow it. */
  shareGames: boolean;
  /** Online play: a notice flashes on the screen when the other player or a spectator writes in the chat (online/ChatNotice.tsx). */
  chatNotice: boolean;
  /** Online play on the server: a room made is listed in the server's lobby (else it is joined by its code only). */
  publicRooms: boolean;
  /** Online play, the host's rule: players may take back their last answer while the other hasn't answered since. */
  allowUndo: boolean;
  /** Online play on the server: a room made has a password (6 random digits) asked of the other player and the spectators. */
  roomPassword: boolean;
  /** Online play on the server, the host's rules: spectators may see both players' hidden cards ("reveal all"), and chat. */
  allowWatchHands: boolean;
  allowWatchChat: boolean;
  /** Online play, the host's rule: a turn time limit (on or not, and its seconds, kept while off). */
  turnLimitOn: boolean;
  turnLimitSeconds: number;
  /** Online play, the host's rule: a total time limit (on or not, and its minutes, kept while off). */
  totalLimitOn: boolean;
  totalLimitMinutes: number;
  /**
   * Online play, this player's own: a quick window where they have nothing to play is passed after a pause like a person's
   * (fakeQuick); every quick window of theirs is passed for them (skipQuick).
   */
  fakeQuick: boolean;
  skipQuick: boolean;
  /**
   * The quick chat is off (game/quick-chat.ts): this person neither uses it nor is shown or told it; online, nobody in their
   * games uses it (their program says so in "hello").
   */
  blockQuickChat: boolean;
}

const KEY = "sve-gui-settings";
export const DEFAULT_SETTINGS: Settings = {
  uiLang: "en",
  cardLang: "en",
  botDelayMs: 600,
  volume: 0.6,
  bgmVolume: 0.4,
  animations: true,
  screenMode: "auto",
  diceRollsOff: false,
  confirmEndMain: false,
  skipWardEntry: false,
  portraitLog: 1,
  setupDecks: ["samples/sd01.json", "samples/sd02.json"],
  setupControllers: ["human", "medium"],
  setupTurnOrder: "choose",
  format: "standard",
  restrictionLists: {},
  builderDeck: null,
  builderAllPrintings: false,
  builderDeckHeight: null,
  uiTransparency: null,
  tokenArt: {},
  manualSlots: false,
  manualDebug: false,
  announceQuick: true,
  turn: { urls: "", username: "", credential: "" },
  playerName: "",
  shareGames: true,
  chatNotice: false,
  publicRooms: true,
  allowUndo: false,
  roomPassword: false,
  allowWatchHands: false,
  allowWatchChat: false,
  turnLimitOn: false,
  turnLimitSeconds: TURN_LIMIT.first,
  totalLimitOn: false,
  totalLimitMinutes: TOTAL_LIMIT.first,
  fakeQuick: false,
  skipQuick: false,
  blockQuickChat: false,
};

/**
 * Settings saved by an older version, brought up to date: "deck restrictions" off became the unlimited format; Bot-Hard
 * beta, removed, became Bot-Hard; a turn time limit not in use, at the 600 seconds once offered first, is offered as now.
 */
export function migrateSettings(saved: Partial<Settings> & { setupRestrictions?: boolean }): Settings {
  const { setupRestrictions, ...rest } = saved;
  const controllers = rest.setupControllers;
  return {
    ...DEFAULT_SETTINGS,
    ...(setupRestrictions === false && rest.format === undefined ? { format: "unlimited" as const } : {}),
    ...rest,
    ...(Array.isArray(controllers) && controllers.length === 2 ? { setupControllers: [knownController(controllers[0]), knownController(controllers[1])] } : {}),
    ...(rest.turnLimitSeconds === 600 && !rest.turnLimitOn ? { turnLimitSeconds: TURN_LIMIT.first } : {}),
  };
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrateSettings(JSON.parse(raw) as Partial<Settings>) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let settings = load();
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return settings;
}

export function updateSettings(change: Partial<Settings>): void {
  settings = { ...settings, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not remembered: fine.
  }
  for (const listener of listeners) listener();
}

/** Follow the settings outside React (the music's volume). */
export function subscribeSettings(fn: (settings: Settings) => void): () => void {
  const listener = () => fn(settings);
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => settings,
  );
}
