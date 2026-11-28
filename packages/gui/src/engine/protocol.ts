// Messages between the GUI (main thread) and the engine worker. The worker owns the game: the core session and the bots
// run there, and the GUI only sends the human players' answers (the core's Decision / Answer protocol) and draws what
// the worker publishes. Plain JSON only, so the transport can later be Electron IPC or the network.
import type {
  Answer,
  CardDefinition,
  CardId,
  DeckList,
  Decision,
  DefId,
  GameEvent,
  GameResult,
  ImplementationStatus,
  Input,
  ManualOptions,
  PlayerId,
  PlayerView,
  PrintingId,
} from "@sve/core";
import type { ClockView } from "./turn-clock";

export type { ClockView } from "./turn-clock";

/**
 * Who plays a seat: a person at this screen, a bot run by the worker, or a person at another program (online play:
 * their answers come as "remoteInput"). The bots: "greedy" is Bot-Easy (the name it had
 * before the levels, kept for saved settings and replays), "medium" plans its turn fairly, "medium-v2" (Bot-Medium v2)
 * plans fairly two turns ahead, "hard" plans reading every hidden card, "random" answers at random (testing). The planning
 * levels play @sve/bot's presets (@sve/bot levelPreset): a saved "medium" or "hard" plays its level's current
 * preset, whatever played it when the file was saved.
 * Which bots read hidden cards is said in the README only, not in the GUI.
 */
export type SeatController = "human" | "greedy" | "medium" | "medium-v2" | "hard" | "random" | "remote";

/**
 * A seat's controller as an older version's file may name it (saved settings, a replay, a bug report file): Bot-Hard beta
 * ("hard-beta", a level no longer offered) plays on as Bot-Hard.
 */
export function knownController(controller: string): SeatController {
  return controller === "hard-beta" ? "hard" : (controller as SeatController);
}

/**
 * How decks are built (the GUI checks them, formats/formats.ts): standard (CR 6.1, and a restriction list), Cross Craft (two
 * classes and two leaders, CR Appendix B-2, and its own lists) or unlimited (anything the engine can play).
 */
export type FormatId = "standard" | "crossCraft" | "unlimited";

/**
 * Who goes first: as the rules say (CR 6.2.1.6: a random player decides), a random player, or a given one (GameConfig.firstPlayer:
 * for testing). "random" is drawn from the seed, so a replay goes the same way.
 */
export type TurnOrder = "choose" | "random" | "player1" | "player2";

export interface GameOptions {
  seed: string;
  decks: [DeckList, DeckList];
  /** Shown in the GUI and saved in replays. */
  deckNames: [string, string];
  controllers: [SeatController, SeatController];
  /**
   * GameConfig.deckRestrictions: the engine checks CR 6.1 when the game starts. On in standard; off in Cross Craft (the GUI
   * checked its class rules, which the engine doesn't know) and unlimited.
   */
  deckRestrictions: boolean;
  /** The format the decks were checked in. Replays saved without it: standard with deck restrictions, else unlimited. */
  format?: FormatId;
  /** The restriction list the decks were checked against (its file name, restrictions/), or none. */
  restrictionList?: string | null;
  /**
   * Cross Craft: each seat's second leader card (CR Appendix B-2 6.1.1.1). The engine plays with the deck's one leader: no
   * card refers to a leader card itself, only to the player's leader, so the second is shown beside it (the look only).
   */
  secondLeaders?: [PrintingId | null, PrintingId | null];
  /**
   * The game accepts manual operations (GameConfig.manualActions: testing by hand, outside the rules). Local
   * games allow them; the debug sidebar's "manual debugging" shows the menus.
   */
  manualActions?: boolean;
  /**
   * Ask for every main phase, also when ending it is all that is left, so a person has time to look before the turn
   * moves on (the core's autoResolve without "mainPhase": pacing only, the rules are the same). Bots answer those at
   * once. Replays saved without it replay as the core decides by default.
   */
  showEveryMainPhase?: boolean;
  /**
   * The core asks every quick window, also when passing is all its player can do (its autoResolve without "quick"): the
   * host passes those itself (inputs by no seat), and so can first stop after a Quick card or ability for people to see
   * it (QuickAnnouncement). Pacing only. Replays saved without it replay as the core decides by default.
   */
  askEveryQuickWindow?: boolean;
  /**
   * Online play: each quick window is answered by its player's own program, also when passing is all that player can do
   * (an input of their seat, sent to the other program), so the other side can't tell from the game whether they had a
   * Quick card or ability to play (HostSettings.fakeQuick, skipQuick). Needs askEveryQuickWindow. Absent: both programs pass
   * those windows themselves.
   */
  ownQuickWindows?: boolean;
  /**
   * Online play, the host's rule: each player's seconds for their turn and their answers in the other player's turn after it,
   * given again at the start of each of their turns (engine/turn-clock.ts). Out of time, their program answers for them (the
   * core's default answer: the turn ends). Absent: no limit.
   */
  turnLimit?: number;
  /**
   * Online play, the host's rule: each player's minutes for the whole game, never given back (engine/turn-clock.ts). Out of
   * time, their program concedes for them (CR 1.2.3). Absent: no limit.
   */
  totalLimit?: number;
  /** Who goes first (absent: as the rules say). */
  turnOrder?: TurnOrder;
  /**
   * Online play, a room that allows it: a player may take back their last answers while the other player hasn't answered
   * since (both programs take them back together: "takeBack"). Absent: never.
   */
  allowUndo?: boolean;
}

/**
 * A card just put into a hand where every player saw it (engine/reveals.ts): revealed when it was searched or taken from the
 * deck (CR 5.8.1.2, 5.21.1), or taken from a cemetery (4.9.2). Its id in the hand, whose hand, and what it is.
 */
export interface ToHandCard {
  player: PlayerId;
  id: CardId;
  card: CardInfo;
}

/** One input of a game, with the seat that gave it (null: not given by a seat). */
export interface RecordedInput {
  input: Input;
  by: PlayerId | null;
}

/** A replay's summary, for the list of saved replays and its window (Replay.info). */
export interface ReplayInfo {
  /** When it was saved (ISO 8601, the saving computer's clock). */
  savedAt?: string;
  /** How the game ended (null: saved before its end). */
  result: GameResult | null;
  /** The turn it was in when saved. */
  turn: number;
  /** A game with a total time limit (GameOptions.totalLimit): each player's time left then (ms). */
  totalLeft?: [number, number];
}

/**
 * Everything needed to play a game again exactly: the core is deterministic (seed + decks + inputs). The same file is a
 * replay to watch and a bug report to load and play on from (the debug panel's "复现包").
 */
export interface Replay {
  format: "sve-replay";
  version: 1;
  options: GameOptions;
  inputs: RecordedInput[];
  /** A summary (absent from files saved before 2026-09-29). */
  info?: ReplayInfo;
}

/** Watching a replay (GameUpdate.watch): where the playback is and how it goes. */
export interface WatchState {
  /** Inputs played so far, of `total` (those of the replay the engine can play). */
  position: number;
  total: number;
  playing: boolean;
  /** 1 = the normal pace; 2 = twice as fast. */
  speed: number;
  /** Where each turn begins (turn n at turns[n - 1]), for the progress bar. */
  turns: number[];
  /** The positions a step goes to: after each answer of a player, and after each attack's quick window. */
  stops: number[];
  /** Why the playback ends early: an input the engine refused (a replay from another version of the engine or cards). */
  stopped: string | null;
}

export interface HostSettings {
  /** Pause before each bot answer, so a person can follow. */
  botDelayMs: number;
  /** Debug: show both players' hidden cards (hands, evolve decks). The decks' order is never shown. */
  revealAll: boolean;
  /** Debug: bots wait for "step" instead of playing on. */
  paused: boolean;
  /** Debug: manual debugging is on — updates carry what can be done by hand (GameUpdate.manual). */
  manualDebug: boolean;
  /** After each Quick card or ability, the game waits until a person has seen it (GameUpdate.announcement). */
  announceQuick: boolean;
  /**
   * After an attack is declared, the quick window where passing is all its player can do (CR 8.4.7) is shown this long
   * before the host passes it: the attack's arrow stands before its combat (0: at once). Needs askEveryQuickWindow.
   */
  attackPauseMs: number;
  /**
   * Online play (GameOptions.ownQuickWindows): a quick window of this person where passing is all they can do is passed after
   * a pause like a person's (about a second), so the other player can't tell whether they had a Quick card.
   */
  fakeQuick: boolean;
  /** Online play (GameOptions.ownQuickWindows): every quick window of this person is passed for them, Quick cards or not. */
  skipQuick: boolean;
  /**
   * A card that went into a hand in public (GameUpdate.toHand) while the person at the screen can't see it there (the other
   * player's hand): the bots' or the other program's next answer waits this long after it has landed (its flight may wait for
   * an arrow pointing at it first: game/animation/plan.ts flightDelay), while the table shows it (0: no wait). When it is on,
   * dice rolled hold the next answers too, until the table's last die has landed (plan.ts diceLanded) — if the table shows
   * them (diceRolls).
   */
  revealPauseMs: number;
  /** The table shows dice rolled (game/board/DiceRoll.tsx; off: Settings.diceRollsOff). */
  diceRolls: boolean;
}

export type ToWorker =
  | { kind: "start"; options: GameOptions }
  | { kind: "answer"; seat: PlayerId; answer: Answer }
  | { kind: "concede"; seat: PlayerId }
  /** Play the game again from the start with its first `inputs` inputs (undo, rewind). */
  | { kind: "rewind"; inputs: number }
  /**
   * Online play, a room that allows it (GameOptions.allowUndo): back to the game's first `inputs` inputs, those after being
   * `seat`'s answers and the engine's own passes only (an answer of the other player in between: refused). A spectator's
   * program (seat null) follows what the two players took back. Answered with "tookBack".
   */
  | { kind: "takeBack"; inputs: number; seat: PlayerId | null }
  /** Online play: this program's person's answers wait (are not taken) while the other program is asked to take one back. */
  | { kind: "hold"; on: boolean }
  | { kind: "loadReplay"; replay: Replay; inputs?: number }
  | { kind: "exportReplay"; requestId: number }
  | { kind: "settings"; settings: Partial<HostSettings> }
  /** Debug: let a paused bot give one answer. */
  | { kind: "step" }
  /** A person has seen the announcement `seq`: the game goes on. */
  | { kind: "acknowledge"; seq: number }
  /** A person has seen the cards they looked at (`seq`, GameUpdate.looked): the game goes on. */
  | { kind: "lookSeen"; seq: number }
  /**
   * Online play: an answer of the remote seat, the `index`th input of the game (0 = the first); `hash` is the other program's
   * state before it (stateHash), which this game must have too. Applied once this game has reached it, in order.
   */
  | { kind: "remoteInput"; index: number; input: Input; hash: string }
  /** Watch a replay from its start (nobody plays: its inputs are played back). */
  | { kind: "watch"; replay: Replay }
  /**
   * Online play, a spectator: the game two other programs play, from its options (both seats
   * "remote") and its inputs so far (played at once); the players' next answers come as "remoteInput", passed on by the host.
   * `totalLeft`: the players' time left as the host counts it, with a total time limit.
   */
  | { kind: "spectate"; options: GameOptions; inputs: RecordedInput[]; totalLeft?: [number, number] }
  /** A spectator: which side of the table is at the bottom (both are shown as the other player sees them). */
  | { kind: "spectatorSide"; perspective: PlayerId }
  /**
   * A spectator: whether the room's host lets its spectators see both players' hidden cards (they are shown when the
   * spectator turns on "reveal all" too: HostSettings.revealAll).
   */
  | { kind: "spectatorReveal"; allowed: boolean }
  /**
   * The playback of the replay being watched: play or pause, its speed, go to a position (0: the start), one step forward
   * or back, whose view (with or without both players' hidden cards: HostSettings.revealAll).
   */
  | { kind: "watchControl"; playing?: boolean; speed?: number; seek?: number; step?: 1 | -1; perspective?: PlayerId }
  | { kind: "validateDeck"; requestId: number; deck: DeckList; deckRestrictions: boolean };

/** A card's definition and printing, for cards the viewer may see. */
export interface CardInfo {
  def: DefId;
  printing: PrintingId | null;
}

/** How an ability reads on a button: its kind, timing and cost (the GUI words it). */
export interface AbilitySummary {
  kind: "activated" | "automatic" | "spell" | "unknown";
  timing?: string;
  pp?: number;
  engage?: boolean;
  bury?: boolean;
  leaderDefense?: number;
  /** A cost the card text describes (e.g. "discard a card"). */
  custom?: boolean;
  quick?: boolean;
  advanced?: boolean;
  /**
   * The icon an advanced ability is printed with, when it isn't {[adv]} (高等起动 / アドバンス起動): a serve ability's {[feed]}
   * (吃饭 / 食事, CR 14.2.2) or a Ride ability's {[ride]} (凭依 / 憑依, CR 14.4.9). The button says the card text's word.
   */
  advancedIcon?: "feed" | "ride";
  /** CR 12.2 — an evolve ability. */
  evolve?: boolean;
  /** A given ability (not printed on the card). */
  granted?: boolean;
  /**
   * Which of its definition's abilities of its kind it is (0: the first, in its script's order) and how many there are — an
   * automatic ability's timing; an evolve, an advanced or another activated ability — to find its paragraph of the card text
   * (game/card/ability-text.ts).
   */
  rank?: number;
  count?: number;
}

/** An ability a decision is about (a pending one, the one being played): how it reads, and what tells its text. */
export interface AbilityInfo extends AbilitySummary {
  source?: CardId;
  /** The definition providing it, with the pseudo ids of keyword ("kw:"), given ("grant:") and equipment ("equip:") abilities. */
  sourceDef?: DefId;
  /** A keyword's ability (Drain, Single Drive, Stack ...): which keyword. */
  keyword?: string;
  /** A given or an equipment token's ability: the card whose text quotes it, when that can be told. */
  giver?: DefId;
}

/**
 * The card or ability a decision is part of (CR 10.6.2), when the host can tell (engine/processing.ts): a card being played
 * (how it is played, its costs, a spell's effect) or an ability being played (its choices, targets, costs, effect). Public by
 * then (CR 10.6.2.1, 10.6.2.1.1).
 */
export interface ProcessingInfo {
  kind: "card" | "ability";
  controller: PlayerId;
  /** The card being played (in the resolution zone), or the card whose ability it is (what it is now, if it moved). */
  source: CardId;
  card: CardInfo;
  /** An ability: what it is. */
  ability?: AbilityInfo;
  /** A card being played another way: the play option chosen (CR 10.4.7.3), its label in the core's words. */
  playOption?: { id: string; label: string };
}

/** What a person may do by hand now (manual debugging, at a main phase decision of a game that allows it). */
export interface ManualInfo extends ManualOptions {
  /** How the activated abilities in `activatable` read ("card:index"). */
  abilities: Record<string, AbilitySummary>;
  /** Each player's deck: the definitions in it and how many (the order stays hidden). */
  decks: [Record<DefId, number>, Record<DefId, number>];
}

/** The decision a person must answer, with what the GUI needs to show it. */
export interface DecisionInfo {
  decision: Decision;
  /** Every card the decision mentions that its player may see. */
  cards: Record<CardId, CardInfo>;
  /** Activated abilities (`card:ability`) and pending automatic abilities (their pending id). */
  abilities: Record<string, AbilityInfo>;
  /** What the decision is part of, when it is part of playing a card or ability and the host can tell. */
  processing?: ProcessingInfo;
}

/** A choice made by a "choose" decision: its options and the chosen ones (options of a card, 5.18; X; a token ...). */
export interface ChoiceMade {
  reason: Extract<Decision, { type: "choose" }>["reason"];
  options: { id: string; label: string }[];
  ids: string[];
}

/**
 * A Quick card or Quick activated ability played at quick timing (CR 7.4.5 / 8.4.7) has resolved: what the people at the
 * screen are told before the game goes on (the host waits for "acknowledge"). Public information only: the card played,
 * the cards selected in public zones (CR 10.6.2.3, the cardsSelected events) and the choices announced.
 */
export interface QuickAnnouncement {
  /** Tells announcements apart (for "acknowledge"). */
  seq: number;
  player: PlayerId;
  /** The card played, or the card whose ability was activated. */
  card: CardInfo;
  /** Null: the card was played; else the index of its activated ability. */
  ability: number | null;
  /** The played card's id in the resolution zone (CR 4.1.4), or the card whose ability it is: the animations leave it to the announcement. */
  source: CardId;
  targets: { id: CardId; card: CardInfo }[];
  choices: ChoiceMade[];
}

/**
 * Cards the person at this screen has just looked at (CR 5.11.1: the top card of their deck, ...) that no decision of theirs
 * shows (nothing among them could be taken, or the ability only looks): the game waits until they have seen them ("lookSeen"),
 * as after an announcement. Their own information only (the cardsLookedAt events are private to the player).
 */
export interface LookedCards {
  /** Tells looks apart (for "lookSeen"). */
  seq: number;
  player: PlayerId;
  cards: { id: CardId; card: CardInfo }[];
}

/** An event for the game log, already hidden for the log's viewer (CR 4.1.2), with the cards it names. */
export interface LogEntry {
  seq: number;
  turn: number;
  event: GameEvent;
  cards: Record<CardId, CardInfo>;
  /**
   * An ability played (abilityPlayed): its kind (CR 10.1.1), which only the engine's scripts tell, and whether it is an
   * evolve ability (an activated one, CR 12.2.1). Absent for other events, and in older messages.
   */
  ability?: Pick<AbilitySummary, "kind" | "evolve">;
}

export interface GameUpdate {
  seed: string;
  controllers: [SeatController, SeatController];
  deckNames: [string, string];
  format: FormatId;
  /** Cross Craft: each seat's second leader (GameOptions.secondLeaders). */
  secondLeaders: [PrintingId | null, PrintingId | null];
  /** What can be done by hand now (null: manual debugging off, not a main phase decision, or not allowed in this game). */
  manual: ManualInfo | null;
  /** A Quick card or ability just resolved: the game waits until a person has seen it (null: nothing to see). */
  announcement: QuickAnnouncement | null;
  /** Cards the person just looked at, shown before the game goes on (null: nothing to show). */
  looked: LookedCards | null;
  /**
   * Cards this update put into a hand in public, still there (ToHandCard): the table shows each a moment, the other player's
   * face up. Public information only, once. Absent in older messages.
   */
  toHand?: ToHandCard[];
  /**
   * Cards of a hand this update revealed where they are (CR 5.21: a cost or an effect revealing cards of a hand), still there:
   * the table shows them as it shows toHand's, the other player's face up. Public information only, once. Absent in older
   * messages.
   */
  handReveals?: ToHandCard[];
  /** A replay being watched (null: a game being played). */
  watch: WatchState | null;
  /**
   * Online play (null: a local game): this program's seat and the one the other program plays (both null: a spectator,
   * who watches the two players' programs), and whether the games differ. In a room that allows taking answers back
   * (`allowUndo`), `undo` is where "undo my last answer" goes back to: this person's last answer, while the other player
   * hasn't answered since and the game goes on (null: not now). A spectator may see both players' hidden cards
   * (`revealAllowed`: the host lets it; it turns on "reveal all" for that). `clock`: the players' time in a game with a turn
   * time limit (GameOptions.turnLimit; null: none); `total`: with a total time limit (GameOptions.totalLimit; null: none).
   */
  online: {
    seat: PlayerId | null;
    remote: PlayerId | null;
    desync: string | null;
    spectating: boolean;
    allowUndo: boolean;
    undo: number | null;
    revealAllowed: boolean;
    clock: ClockView | null;
    total: ClockView | null;
  } | null;
  /** Whose view this is (the human's seat; in hot seat, the player who must decide). */
  perspective: PlayerId;
  view: PlayerView;
  /**
   * CR 10.4.4.1 — the cards the viewer sees where they may be played from (the viewer's hand and EX area, the other player's
   * EX area; cemetery or banished cards an effect allows) that would cost their player another number of play points to play
   * normally now than their cost (reductions, increases in force): card → play points (game-host.ts playCostsOf). Absent in
   * older messages.
   */
  playCosts?: Record<CardId, number>;
  decision: DecisionInfo | null;
  waitingFor: PlayerId | null;
  /** A bot is about to answer. */
  thinking: boolean;
  inputCount: number;
  /** Positions in the input list of the answers people gave (undo goes back to the last one). */
  humanInputs: number[];
  result: GameResult | null;
  /** New log entries (or the whole log again when `logReset`). */
  log: LogEntry[];
  logReset: boolean;
  settings: HostSettings;
}

export type CatalogCard = CardDefinition & { status: ImplementationStatus };

export type FromWorker =
  | { kind: "ready"; catalog: CatalogCard[] }
  /** Online play: an answer of this program's person, the `index`th input, with the state before it: for the other program. */
  | { kind: "localInput"; index: number; input: Input; hash: string }
  | { kind: "update"; update: GameUpdate }
  | { kind: "replay"; requestId: number; replay: Replay | null }
  /** A "takeBack" done, or refused. */
  | { kind: "tookBack"; inputs: number; ok: boolean }
  | { kind: "deckValidation"; requestId: number; errors: string[] }
  | { kind: "error"; message: string };
