// The game host: runs one game at a time in the engine worker — the core session, the bots, the list of inputs (for undo
// and replays), and what the GUI is shown: views, the pending decision and the log. No worker or DOM API here, so tests
// run it in Node. Nothing in it decides rules: legal answers come from the core's decisions.
import { createBot, createPresetBot, levelPreset, type BotPreset } from "@sve/bot";
import {
  ALL_AUTO_RESOLVABLE,
  defaultAnswer,
  forcedAnswer,
  isManualInput,
  opponentOf,
  randomAnswer,
  randomInt,
  redactEvent,
  seedRng,
  validateAnswer,
  type AbilityDef,
  type Answer,
  type CardId,
  type CardView,
  type Decision,
  type DefId,
  type Engine,
  type GameEvent,
  type GameSession,
  type Input,
  type PlayerId,
  type PlayerSideView,
  type PlayerView,
} from "@sve/core";
import type {
  AbilityInfo,
  AbilitySummary,
  CardInfo,
  ChoiceMade,
  DecisionInfo,
  FromWorker,
  GameOptions,
  GameUpdate,
  HostSettings,
  LogEntry,
  LookedCards,
  ManualInfo,
  ProcessingInfo,
  QuickAnnouncement,
  RecordedInput,
  Replay,
  SeatController,
  ToHandCard,
  ToWorker,
  WatchState,
} from "./protocol";
import { knownController } from "./protocol";
import { abilityOf, normalPlayCost, playableCards, PSEUDO_DEF } from "./core-internals";
import { ProcessingTracker } from "./processing";
import { diceLanded, flightDelay, planFlights, planTimeline } from "../game/animation/plan";
import { revealedIds, revealedToHand, type Revealing } from "./reveals";
import { TotalClock, TurnClock } from "./turn-clock";
import { findCard, forEachCard, withoutMemory } from "./view-utils";

export interface Scheduler {
  /** Run `fn` after `ms` milliseconds; the returned function cancels it. */
  schedule(fn: () => void, ms: number): () => void;
  /** The time now in milliseconds (the turn clock's; absent: Date.now). */
  now?(): number;
}

export const timerScheduler: Scheduler = {
  schedule(fn, ms) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
  now: () => Date.now(),
};

/**
 * How long a person takes to pass a quick window they have nothing to play in (HostSettings.fakeQuick): about a second,
 * from half a second to a second and a half, most often near the middle.
 */
const fakeQuickPause = (): number => Math.round(500 + 500 * (Math.random() + Math.random()));

interface Bot {
  decide(game: GameSession): Answer;
}

/** What a seat's bot is made of (makeBot): Bot-Easy, a preset at an effort, the random bot, or none (a person). */
export type BotRecipe =
  | { kind: "easy"; seed: string }
  | { kind: "preset"; preset: BotPreset; seed: string; effort: number }
  | { kind: "random"; seed: string }
  | null;

/**
 * The bot for a seat's controller, seeded from the game and the seat (the same game and inputs give the same bot answers;
 * a level's seed is `${seed}:${controller}:${seat}`, as before the presets). The planning levels play @sve/bot's presets,
 * which levelPreset chooses by `effort`; createBot's own "medium" and "hard" stay as they were (other tools compare against
 * them). `effort` also scales how much the presets search (GameHostOptions.botEffort: below 1 the two-turn ones look one
 * turn ahead); Bot-Easy has no search to scale.
 */
export function botRecipe(controller: SeatController, seed: string, seat: PlayerId, effort: number): BotRecipe {
  if (controller === "greedy") return { kind: "easy", seed: `${seed}:greedy:${seat}` };
  if (controller === "medium" || controller === "medium-v2" || controller === "hard") {
    return { kind: "preset", preset: levelPreset(controller, effort), seed: `${seed}:${controller}:${seat}`, effort };
  }
  if (controller === "random") return { kind: "random", seed: `${seed}:random:${seat}` };
  return null;
}

/** A bot for a seat (botRecipe). */
function makeBot(engine: Engine, controller: SeatController, seed: string, seat: PlayerId, effort: number): Bot | null {
  const recipe = botRecipe(controller, seed, seat, effort);
  if (recipe === null) return null;
  if (recipe.kind === "easy") return createBot(engine, "easy", recipe.seed);
  if (recipe.kind === "preset") return createPresetBot(engine, recipe.preset, recipe.seed, recipe.effort);
  const rng = seedRng(recipe.seed);
  return { decide: (game) => randomAnswer(rng, game.decision!) };
}

/** How an ability reads on a button (the GUI words it). `engine` tells an advanced ability's icon from its card's text. */
export function summarizeAbility(ability: AbilityDef | undefined, def: DefId, engine?: Engine): AbilitySummary {
  const granted = def.includes(":") ? { granted: true } : {};
  if (!ability) return { kind: "unknown", ...granted };
  if (ability.kind === "activated") {
    const cost = ability.cost;
    return {
      kind: "activated",
      ...(cost.playPoints ? { pp: cost.playPoints } : {}),
      ...(cost.engageSelf ? { engage: true } : {}),
      ...(cost.burySelf ? { bury: true } : {}),
      ...(cost.leaderDefense ? { leaderDefense: cost.leaderDefense } : {}),
      ...(cost.custom ? { custom: true } : {}),
      ...(ability.quick ? { quick: true } : {}),
      ...(ability.advanced ? { advanced: true, ...advancedIconOf(engine, def, ability) } : {}),
      ...(ability.evolve ? { evolve: true } : {}),
      ...granted,
    };
  }
  if (ability.kind === "automatic") return { kind: "automatic", timing: ability.timing, ...granted };
  return { kind: "spell", ...granted };
}

/**
 * The scripts write serve (CR 14.2.2) and Ride (14.4.9) abilities as advanced activated abilities (serveAbility, rideAbility):
 * which icon this one is printed with, its definition's icons in its advanced abilities' order (CardDefinition.advancedIcons,
 * which the data build reads from the text). Nothing for {[adv]} or a given ability.
 */
function advancedIconOf(engine: Engine | undefined, def: DefId, ability: AbilityDef): Pick<AbilitySummary, "advancedIcon"> {
  const icons = engine?.db.has(def) ? engine.db.get(def).advancedIcons : undefined;
  if (!icons) return {};
  const rank = (engine!.scripts[def]?.abilities ?? []).filter((a) => a.kind === "activated" && a.advanced).indexOf(ability);
  const icon = icons[Math.max(rank, 0)] ?? icons[0];
  return icon === "feed" || icon === "ride" ? { advancedIcon: icon } : {};
}

/** The kind an ability's paragraph of the card text is found by (game/card/ability-text.ts): its timing, its kind of activated ability. */
export function textGroupOf(ability: AbilityDef): string {
  if (ability.kind === "automatic") return ability.timing;
  if (ability.kind === "spell") return "spell";
  return ability.evolve ? "evolve" : ability.advanced ? "advanced" : "activated";
}

/**
 * Which of its definition's abilities of the same kind (textGroupOf) an ability is, and how many there are: a choice between
 * pending abilities, and a decision asked while one is played, show its paragraph of the card text (ability-text.ts). Nothing
 * for a spell (its text is the card's).
 */
export function rankOf(abilities: readonly AbilityDef[], index: number): Pick<AbilitySummary, "rank" | "count"> {
  const ability = abilities[index];
  if (!ability || ability.kind === "spell") return {};
  const group = textGroupOf(ability);
  const same = (a: AbilityDef | undefined) => a !== undefined && a.kind !== "spell" && textGroupOf(a) === group;
  return { rank: abilities.slice(0, index).filter(same).length, count: abilities.filter(same).length };
}

/**
 * CR 10.4.4.1 — what playing each card the viewer sees where it may be played from (CR 8.2.1: a hand and an EX area, and the
 * cemetery or banished cards an effect allows; the core's list, core-internals.ts) normally costs its player now, where that
 * isn't the card's cost (the core's own reckoning): the card panel shows it (GameUpdate.playCosts). The other player's too:
 * their EX area is a public zone (CR 4.8.2), their hand isn't (4.7.2). That tells the viewer nothing they can't see: the
 * cost changes of the cards read only public information (fields, cemeteries, EX areas, faceup evolve decks, how many
 * cards a zone holds (4.1.2.1), what happened this turn in view), and the effects that change a card's cost are made on
 * cards in public zones (checked on every card, 2026-10-19; and on random games, against copies whose hidden cards were
 * dealt again from a player's view).
 */
export function playCostsOf(engine: Engine, game: GameSession, viewer: PlayerId, view: PlayerView): Record<CardId, number> {
  const out: Record<CardId, number> = {};
  for (const player of [viewer, opponentOf(viewer)]) {
    const side = view.players[player];
    const seen = new Map<CardId, CardView>();
    for (const card of [...side.hand, ...side.ex, ...side.cemetery, ...side.banished]) if (!card.hidden) seen.set(card.id, card);
    for (const id of playableCards(engine, game, player)) {
      const card = seen.get(id);
      if (!card || card.cost === null) continue;
      try {
        const cost = normalPlayCost(engine, game, id, player);
        if (cost !== card.cost) out[id] = cost;
      } catch {
        // Display only: a card the core can't price now just shows its cost.
      }
    }
  }
  return out;
}

/** GameConfig.firstPlayer for a game's turn order: a given player, one drawn from the seed ("random"), or null (CR 6.2.1.6). */
export function firstPlayerOf(options: Pick<GameOptions, "seed" | "turnOrder">): PlayerId | null {
  switch (options.turnOrder) {
    case "player1":
      return 0;
    case "player2":
      return 1;
    case "random":
      return randomInt(seedRng(`${options.seed}:turnOrder`), 2) as PlayerId;
    default:
      return null;
  }
}

/** The engine's configuration for a game's options (pacing and testing choices; the rules are the same). */
export function configOf(options: GameOptions) {
  const autoResolve = ALL_AUTO_RESOLVABLE.filter(
    (type) => !(type === "mainPhase" && options.showEveryMainPhase) && !(type === "quick" && options.askEveryQuickWindow),
  );
  return { deckRestrictions: options.deckRestrictions, autoResolve, manualActions: options.manualActions === true, firstPlayer: firstPlayerOf(options) };
}

/** A replay being watched: its inputs, played back one by one. */
interface Watching {
  inputs: RecordedInput[];
  playing: boolean;
  speed: number;
  perspective: PlayerId;
  /** Inputs the engine can play (all, or up to the one it refused: `stopped`). */
  total: number;
  turns: number[];
  stops: number[];
  stopped: string | null;
}

/**
 * A short fingerprint of a game state (FNV-1a of its JSON, and its length). Online play: before each answer the two
 * programs must have the same state; the answer carries the sender's, the receiver compares.
 */
export function stateHash(state: unknown): string {
  const text = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16).padStart(8, "0")}-${text.length.toString(16)}`;
}

/** A quick window where passing is all its player can do (asked only with GameOptions.askEveryQuickWindow). */
const onlyPass = (decision: Decision): boolean => decision.type === "quick" && decision.actions.every((a) => a.type === "pass");

/** The cards a decision shows its player (a look at them needs no window of its own): a selection, an order, a question. */
function shownBy(d: Decision): Set<CardId> {
  switch (d.type) {
    case "selectCards":
      return new Set([...d.candidates, ...(d.peek ?? []).map((p) => p.id)]);
    case "orderCards":
      return new Set(d.cards.map((c) => c.id));
    case "confirm":
      return new Set(d.subject ? [d.subject.id] : []);
    default:
      return new Set();
  }
}

/** The choices told in an announcement (how damage is divided or ordered shows on the table and in the log). */
const CHOICES_TOLD = new Set<ChoiceMade["reason"]>(["mode", "playOption", "token", "deckPosition", "unionBurst", "dieReroll", "effect"]);

/** A Quick card or ability played at quick timing (CR 7.4.5 / 8.4.7), followed until it has resolved (its announcement). */
interface QuickPlay {
  player: PlayerId;
  /** The card played (its id before it moved, CR 4.1.4), or the card whose ability is activated. */
  card: CardId;
  ability: number | null;
  /** The played card's id in the resolution zone. */
  resolving: CardId | null;
  info: CardInfo | null;
  /** CR 10.6.2.7 — it has been played. */
  played: boolean;
  /** The played card has left the resolution zone (CR 10.6.2.8: it has resolved). */
  resolved: boolean;
  targets: QuickAnnouncement["targets"];
  choices: ChoiceMade[];
}

/** Event fields that hold card ids (for the names a log entry needs). */
const CARD_KEYS = new Set(["card", "newCard", "target", "attacker", "defender", "source", "follower", "evolveCard", "token", "cards", "id"]);

export interface GameHostOptions {
  /** How much the planning bots search (1: fully), and which presets they play (@sve/bot levelPreset). A phone thinks less, so they answer in about the same time. */
  botEffort?: number;
}

export class GameHost {
  private game: GameSession | null = null;
  private options: GameOptions | null = null;
  private inputs: RecordedInput[] = [];
  private bots: [Bot | null, Bot | null] = [null, null];
  private settings: HostSettings = {
    botDelayMs: 600,
    revealAll: false,
    paused: false,
    manualDebug: false,
    announceQuick: false,
    attackPauseMs: 0,
    fakeQuick: false,
    skipQuick: false,
    revealPauseMs: 0,
    diceRolls: true,
  };
  private cancelTimer: (() => void) | null = null;
  /**
   * Online play with a time limit: the players' time for their turns (GameOptions.turnLimit) and for the whole game
   * (GameOptions.totalLimit), the game they count (its seed), their alarm.
   */
  private clock: TurnClock | null = null;
  private totalClock: TotalClock | null = null;
  private clockGame: string | null = null;
  private cancelClock: (() => void) | null = null;
  /**
   * Online play: the inputs this program gave for its person by itself (quick windows passed, answers out of time), by index.
   * They are that person's answers for the other program; "undo my last answer" goes past them.
   */
  private readonly automatic = new Set<number>();
  /** Log entries not sent yet. */
  private log: LogEntry[] = [];
  private logReset = false;
  private logSeq = 0;
  /** Cards the log's viewer has seen, by id (CR 4.1.4: a card gets a new id in each zone). */
  private readonly known = new Map<CardId, CardInfo>();
  private lastPerspective: PlayerId = 0;
  /** The quick play being followed, and the one people are shown (the game waits until they have seen it). */
  private quick: QuickPlay | null = null;
  private announcement: QuickAnnouncement | null = null;
  private announcementSeq = 0;
  /**
   * Cards a person has just looked at (CR 5.11.1) that no decision of theirs shows: the game waits until they have seen them
   * ("lookSeen"), as after an announcement. `seeing` gathers the looks of the inputs being played, `looked` is shown.
   */
  private looked: LookedCards | null = null;
  private lookedSeq = 0;
  private seeing: { player: PlayerId; cards: Map<CardId, CardInfo> } | null = null;
  /**
   * Cards put into a hand in public (engine/reveals.ts): what is revealed now, those not published yet, and until when the
   * table is showing one the person can't see there (HostSettings.revealPauseMs): a bot's or the other program's next answer
   * waits until then. A time, not a flag: what waits for it waits for the rest of it, never for it again. `revealFor`: how
   * long it was set for (what is left is never more, whatever the computer's clock does meanwhile).
   */
  private readonly revealing: Revealing = new Map();
  private toHand: ToHandCard[] = [];
  /** The cards revealed since the last update (reveals.ts revealedIds): those still in a hand are shown like toHand's. */
  private handReveals: CardId[] = [];
  private revealUntil = 0;
  private revealFor = 0;
  /** What the decisions are part of (engine/processing.ts): display only. */
  private readonly processing = new ProcessingTracker();
  /** Inputs played again (rewind, replays) are not announced. */
  private replaying = false;
  /** A quick window after an attack is being shown before the host passes it (HostSettings.attackPauseMs). */
  private passing = false;
  /** The replay being watched (null: a game being played). */
  private watching: Watching | null = null;
  /** Online play: the other program's answers waiting for this game to reach them, by index; why the two games differ. */
  private remoteQueue = new Map<number, { input: Input; hash: string }>();
  private desync: string | null = null;
  /** Online play: this person's answers wait while the other program is asked to take one back (net/online.ts). */
  private hold = false;
  /**
   * Online play, a spectator: both seats are the players' programs (their answers come as
   * "remoteInput" through the host); it is shown what both players can see (CR 4.1.2), from the side chosen.
   */
  private spectating = false;
  private spectatorSide: PlayerId = 0;
  /** The room's host lets its spectators see both players' hidden cards (shown with "reveal all" on: spectatorSees). */
  private spectatorReveal = false;

  constructor(
    private readonly engine: Engine,
    private readonly send: (message: FromWorker) => void,
    private readonly scheduler: Scheduler = timerScheduler,
    private readonly hostOptions: GameHostOptions = {},
  ) {}

  handle(message: ToWorker): void {
    switch (message.kind) {
      case "start":
        this.watching = null;
        this.spectating = false;
        this.hold = false;
        return this.begin(message.options, []);
      case "spectate":
        this.watching = null;
        this.spectating = true;
        return this.begin(message.options, message.inputs, message.totalLeft);
      case "spectatorSide":
        if (!this.spectating) return;
        this.spectatorSide = message.perspective;
        return this.pump();
      case "spectatorReveal":
        this.spectatorReveal = message.allowed;
        return this.spectating ? this.pump() : undefined;
      case "answer":
        return this.watching ? undefined : this.answer(message.seat, message.answer);
      case "concede":
        return this.watching ? undefined : this.concede(message.seat);
      case "rewind":
        if (this.watching) return this.seek(message.inputs, false);
        // Online, both programs play the same game: nobody takes an answer back.
        if (this.remotes().length > 0) return;
        if (this.options) this.begin(this.options, this.inputs.slice(0, Math.max(0, message.inputs)));
        return;
      case "remoteInput":
        return this.remoteInput(message.index, message.input, message.hash);
      case "takeBack":
        return this.takeBack(message.inputs, message.seat);
      case "hold":
        this.hold = message.on;
        return this.pump();
      case "loadReplay": {
        this.watching = null;
        this.spectating = false;
        // An online game's replay goes on here with a person at each seat: the other program isn't there.
        const options = message.replay.options;
        const controllers = options.controllers.map((c) => (c === "remote" ? "human" : c)) as GameOptions["controllers"];
        return this.begin({ ...options, controllers }, message.replay.inputs.slice(0, message.inputs ?? message.replay.inputs.length));
      }
      case "watch":
        this.spectating = false;
        return this.startWatching(message.replay);
      case "watchControl":
        return this.controlWatch(message);
      case "exportReplay":
        return this.send({ kind: "replay", requestId: message.requestId, replay: this.replay() });
      case "settings": {
        const reveal = message.settings.revealAll !== undefined && message.settings.revealAll !== this.settings.revealAll;
        this.settings = { ...this.settings, ...message.settings };
        if (!this.settings.announceQuick) this.announcement = null;
        // Watching, the log is written for its viewer: showing the hidden cards or not writes it again.
        if (this.watching && reveal) return this.seek(this.inputs.length, this.watching.playing);
        return this.pump();
      }
      case "step": {
        if (this.watching) return this.controlWatch({ step: 1 });
        // Stepping on is also seeing the announcement; then a bot's answer, or the host's pass of a quick window.
        const decision = this.game?.decision;
        this.announcement = null;
        this.looked = null;
        return decision && this.bots[decision.player] ? this.stepBot() : this.pump();
      }
      case "acknowledge":
        if (this.announcement?.seq !== message.seq) return;
        this.announcement = null;
        return this.pump();
      case "lookSeen":
        if (this.looked?.seq !== message.seq) return;
        this.looked = null;
        return this.pump();
      case "validateDeck":
        return this.send({
          kind: "deckValidation",
          requestId: message.requestId,
          errors: this.engine.validateDeck(message.deck, { deckRestrictions: message.deckRestrictions }),
        });
    }
  }

  /** The current game as a replay (seed, decks, inputs, how it ended), or null before any game. */
  replay(): Replay | null {
    const game = this.game;
    if (!this.options || !game) return null;
    const totalLeft = this.totalClock?.view().left;
    return { format: "sve-replay", version: 1, options: this.options, inputs: [...this.inputs], info: { result: game.result, turn: game.state.turn, ...(totalLeft ? { totalLeft } : {}) } };
  }

  /** The session (tests). */
  get session(): GameSession | null {
    return this.game;
  }

  /**
   * A new game, then its first inputs again (rewind, replays). Bots start afresh: replayed answers are not re-decided.
   * `totalLeft`: a spectator's clock starts from the players' time left as the host counts it.
   */
  private begin(given: GameOptions, replay: readonly RecordedInput[], totalLeft?: readonly [number, number]): void {
    this.stopTimer();
    // A replay or bug report file of an older version may name a level no longer offered.
    const options: GameOptions = { ...given, controllers: [knownController(given.controllers[0]), knownController(given.controllers[1])] };
    let game: GameSession;
    try {
      game = this.engine.newGame({ seed: options.seed, players: options.decks, config: configOf(options) });
    } catch (err) {
      return this.error(err);
    }
    this.game = game;
    this.options = options;
    this.inputs = [];
    // A new game's clocks, and nothing answered by itself yet. The same game again (answers taken back, a spectator coming
    // back) keeps the time used: taking answers back gives no time back. An online game's replay, played on or watched here,
    // has no clocks, whatever time was left.
    const online = !this.watching && options.controllers.includes("remote");
    if (!online || this.clockGame !== options.seed) {
      this.clockGame = online ? options.seed : null;
      this.automatic.clear();
      this.clock = online && options.turnLimit ? new TurnClock(options.turnLimit * 1000, () => this.now()) : null;
      this.totalClock = online && options.totalLimit ? new TotalClock(options.totalLimit * 60_000, () => this.now()) : null;
    }
    if (totalLeft) this.totalClock?.setLeft(totalLeft);
    // Watching, nobody plays: the replay's inputs are its answers.
    this.bots = this.watching
      ? [null, null]
      : ([0, 1] as const).map((seat) => makeBot(this.engine, options.controllers[seat], options.seed, seat, this.hostOptions.botEffort ?? 1)) as [Bot | null, Bot | null];
    this.known.clear();
    this.log = [];
    this.logSeq = 0;
    this.logReset = true;
    this.lastPerspective = this.humans()[0] ?? 0;
    this.quick = null;
    this.announcement = null;
    this.looked = null;
    this.seeing = null;
    this.revealing.clear();
    this.toHand = [];
    this.handReveals = [];
    this.revealUntil = 0;
    this.revealFor = 0;
    this.processing.reset();
    this.remoteQueue = new Map();
    this.desync = null;
    this.record(game.startupEvents);
    this.replaying = true;
    for (const recorded of replay) {
      if (!game.decision) break;
      try {
        this.apply(recorded.input, recorded.by);
      } catch (err) {
        this.error(err, `the replay stopped at input ${this.inputs.length + 1}`);
        // A spectator's game can't follow the players' any further.
        if (this.spectating) this.desync = `${this.inputs.length + 1}`;
        break;
      }
    }
    this.replaying = false;
    this.quick = null;
    for (const index of [...this.automatic]) if (index >= this.inputs.length) this.automatic.delete(index);
    this.pump();
  }

  /** The time now (ms): the scheduler's (tests set it), or the computer's. */
  private now(): number {
    return this.scheduler.now?.() ?? Date.now();
  }

  private answer(seat: PlayerId, answer: Answer): void {
    // The other program is being asked to take an answer back: this person's next one waits for what it says.
    if (this.hold && !this.isRemote(seat)) return;
    // Out of time: this program answers for them now (GameOptions.turnLimit), or concedes for them (GameOptions.totalLimit).
    if ((this.clock?.out(seat) || this.totalClock?.out(seat)) && !this.isRemote(seat)) return;
    const game = this.game;
    const decision = game?.decision;
    if (!game || !decision) return this.error("there is no decision to answer");
    // A manual operation (testing by hand) may come from a person at any main phase decision, a bot's too (bots paused).
    const manual = isManualInput(answer);
    const notYours = manual ? this.bots[seat] !== null : decision.player !== seat || this.bots[seat];
    if (notYours || this.isRemote(seat) || this.desync) return this.error(`it is not player ${seat + 1}'s decision`);
    const problem = manual && answer.action.type === "manual" ? game.manualOpError(answer.action.op) : validateAnswer(decision, answer);
    if (problem) return this.error(`illegal answer: ${problem}`);
    this.announcement = null; // whoever answers has seen the table
    this.looked = null;
    const sent = this.outgoing();
    try {
      this.apply(answer, seat);
    } catch (err) {
      return this.error(err);
    }
    sent?.(answer);
    this.pump();
  }

  private concede(seat: PlayerId): void {
    const game = this.game;
    if (!game || game.isOver || this.isRemote(seat)) return;
    const input: Input = { type: "concede", player: seat };
    const sent = this.outgoing();
    try {
      this.apply(input, seat);
    } catch (err) {
      return this.error(err);
    }
    sent?.(input);
    this.pump();
  }

  /**
   * Online play, a room that allows it (GameOptions.allowUndo): back to the game's first `n` inputs. Those taken back must
   * be `seat`'s answers and the engine's own passes: an answer of the other player in between, and it is refused (a
   * spectator, seat null, follows what the two players agreed). Not once the game is over. Both programs play the first `n`
   * inputs again — the same game on both sides (the engine is deterministic).
   */
  private takeBack(n: number, seat: PlayerId | null): void {
    const game = this.game;
    const ok =
      !!game &&
      !!this.options?.allowUndo &&
      this.remotes().length > 0 &&
      !this.desync &&
      !game.isOver &&
      Number.isInteger(n) &&
      n >= 0 &&
      (seat === null ? this.spectating : this.inputs.slice(n).every((r) => r.by === null || r.by === seat));
    if (ok) {
      // The other program's answers taken back that haven't been played here yet (this game waits for a person who
      // hasn't seen something): never to be played.
      for (const index of [...this.remoteQueue.keys()]) if (index >= n) this.remoteQueue.delete(index);
      if (n < this.inputs.length) this.begin(this.options!, this.inputs.slice(0, n));
    }
    this.send({ kind: "tookBack", inputs: n, ok });
  }

  /** Online play: where "undo my last answer" goes back to (GameUpdate.online.undo). */
  private undoPoint(): number | null {
    const remotes = this.remotes();
    if (!this.options?.allowUndo || remotes.length !== 1 || this.desync || this.hold || this.game?.isOver) return null;
    const mine = opponentOf(remotes[0]!);
    // Out of time, this program answers for them: nothing to take back.
    if (this.clock?.out(mine)) return null;
    for (let i = this.inputs.length - 1; i >= 0; i--) {
      const { by, input } = this.inputs[i]!;
      // The engine's passes, and this program's own for its person.
      if (by === null || this.automatic.has(i)) continue;
      if (by === mine) return input.type === "concede" ? null : i;
      // The other player answered since.
      return null;
    }
    return null;
  }

  /** Online play: the seats other programs play (none: a local game; both: a spectator's). */
  private remotes(): PlayerId[] {
    const controllers = this.options?.controllers;
    if (!controllers || this.watching) return [];
    return ([0, 1] as const).filter((p) => controllers[p] === "remote");
  }

  private isRemote(seat: PlayerId | null): boolean {
    return seat !== null && this.remotes().includes(seat);
  }

  /** Online play: before this person's answer, where it goes and the state it follows; once played, it is sent. */
  private outgoing(): ((input: Input) => void) | null {
    const game = this.game;
    if (!game || this.remotes().length !== 1) return null;
    const index = this.inputs.length;
    const hash = stateHash(game.state);
    return (input) => this.send({ kind: "localInput", index, input, hash });
  }

  /**
   * Online play: an answer of the other program's person (a spectator: of either player, passed on by the host). Played once
   * this game has reached it (the host's own passes and pauses come first, the same on both sides), after checking that both
   * games are the same there. Conceding comes at once.
   */
  private remoteInput(index: number, input: Input, hash: string): void {
    const game = this.game;
    const remotes = this.remotes();
    if (!game || remotes.length === 0 || this.desync) return;
    if (input.type === "concede") {
      // CR 1.2.3: a player may concede at any time. The other program concedes for its own seat only.
      const seat = remotes.length === 1 ? remotes[0]! : input.player;
      if (!game.isOver && (seat === 0 || seat === 1)) {
        try {
          this.apply({ type: "concede", player: seat }, seat);
        } catch (err) {
          return this.error(err);
        }
      }
      return this.pump();
    }
    if (index < this.inputs.length) return; // played already (sent again after reconnecting)
    this.remoteQueue.set(index, { input, hash });
    this.pump();
  }

  private apply(input: Input, by: PlayerId | null): void {
    const game = this.game!;
    const decision = game.decision;
    this.rememberVisible();
    this.followAnswer(decision, input);
    this.track(() => this.processing.beforeInput(game, input));
    const events = game.act(input, by ?? undefined);
    this.inputs.push({ input, by });
    this.track(() => this.processing.afterInput(game, events));
    this.record(events);
    this.followEvents(events);
    this.followLooks(events);
    // Followed in inputs played again too (what is revealed goes on), shown only from the game being played.
    const added = revealedToHand(events, this.revealing);
    if (!this.replaying) {
      this.toHand.push(...added);
      this.handReveals.push(...revealedIds(events));
    }
  }

  /** How much longer the table shows a card put into a hand in public (revealUntil); 0 when it doesn't. */
  private revealLeft(): number {
    return Math.min(this.revealFor, Math.max(0, this.revealUntil - this.now()));
  }

  /** Follow what the decisions are part of (display only): a failure there forgets it, and never stops the game. */
  private track(step: () => void): void {
    try {
      step();
    } catch {
      this.processing.reset();
    }
  }

  /**
   * Publish the state; if a bot must answer, answer after the delay. A quick play that has resolved is announced first, and
   * everything waits until a person has seen it ("acknowledge"); quick windows where passing is all a player can do are
   * passed here, as the core's autoResolve would (GameOptions.askEveryQuickWindow) — online, by each player's own program
   * when it answers its person's windows (GameOptions.ownQuickWindows: ownAnswer). Out of time, a player's program answers
   * for them (GameOptions.turnLimit), or concedes for them (GameOptions.totalLimit).
   */
  private pump(): void {
    this.stopTimer();
    const game = this.game;
    if (!game) return;
    if (this.watching) return this.pumpWatch();
    this.passing = false;
    this.settleQuick();
    this.settleLook();
    if (game.isOver) this.announcement = null;
    for (;;) {
      this.tick();
      const outOfTotal = this.outOfTotalTime();
      if (outOfTotal !== null) return this.concede(outOfTotal);
      // Out of time: what this person hasn't seen yet doesn't hold the game.
      if (this.localOutOfTime()) {
        this.announcement = null;
        this.looked = null;
      }
      const decision = game.decision;
      if (this.announcement || this.looked || this.desync || !decision) break;
      const own = this.ownAnswer(decision);
      if (own && own.delay > 0) {
        // A person's pause (or the attack's): the window isn't shown to this person meanwhile, the other program waits.
        const seat = decision.player;
        this.passing = true;
        this.publish(false);
        this.cancelTimer = this.scheduler.schedule(() => {
          this.cancelTimer = null;
          this.passing = false;
          this.revealUntil = 0;
          if (this.answerFor(seat, own.answer)) this.pump();
        }, Math.max(own.delay, this.revealLeft()));
        this.armClock();
        return;
      }
      if (own) {
        if (!this.answerFor(decision.player, own.answer)) return;
        this.settleQuick();
        this.settleLook();
        continue;
      }
      // Online, each window is its player's program's to answer; with nobody else's program here (an online game's replay
      // going on at one screen), the host passes them as before.
      if (onlyPass(decision) && !(this.options?.ownQuickWindows && this.remotes().length > 0)) {
        // After an attack is declared (CR 8.4.5-8.4.7), the table shows it a moment before its combat.
        if (decision.type === "quick" && decision.timing === "attack" && this.settings.attackPauseMs > 0) {
          this.passing = true;
          this.publish(false);
          this.cancelTimer = this.scheduler.schedule(() => {
            this.cancelTimer = null;
            this.passing = false;
            this.revealUntil = 0;
            try {
              this.apply({ type: "quick", action: { type: "pass" } }, null);
            } catch (err) {
              return this.error(err);
            }
            this.pump();
          }, Math.max(this.settings.attackPauseMs, this.revealLeft()));
          return;
        }
        try {
          this.apply({ type: "quick", action: { type: "pass" } }, null);
        } catch (err) {
          return this.error(err);
        }
        this.settleQuick();
        this.settleLook();
        continue;
      }
      // Online: the other program's answer for this decision, if it has come.
      if (!this.isRemote(decision.player)) break;
      const index = this.inputs.length;
      const next = this.remoteQueue.get(index);
      if (!next) break;
      // A card the other program's answers just put into a hand in public, or revealed in a hand, is shown before its next
      // answer is played.
      if ((this.toHand.length > 0 || this.handReveals.length > 0) && this.settings.revealPauseMs > 0) this.publish(false);
      const left = this.revealLeft();
      if (left > 0) {
        this.cancelTimer = this.scheduler.schedule(() => {
          this.cancelTimer = null;
          this.revealUntil = 0;
          this.pump();
        }, left);
        this.armClock();
        return;
      }
      this.remoteQueue.delete(index);
      if (next.hash !== stateHash(game.state)) {
        this.desync = `${index + 1}`;
        break;
      }
      try {
        this.apply(next.input, decision.player);
      } catch (err) {
        // The same state, and still an answer this engine refuses: the two programs differ after all.
        this.desync = `${index + 1}`;
        this.error(err, `online input ${index + 1}`);
        break;
      }
      this.settleQuick();
      this.settleLook();
    }
    const decision = game.decision;
    const thinking = decision !== null && !this.announcement && !this.looked && this.bots[decision.player] !== null && !this.settings.paused;
    this.publish(thinking);
    // A bot answers a decision with a single answer (a main phase it can only end) without the pause.
    if (thinking) this.cancelTimer = this.scheduler.schedule(() => this.stepBot(), Math.max(forcedAnswer(decision) ? 0 : this.settings.botDelayMs, this.revealLeft()));
    this.armClock();
  }

  /**
   * Online play: an answer this program gives for its person by itself, and after how long. Out of time, the core's default
   * answer at once (it ends the turn, passes, declines, selects as few as allowed). With GameOptions.ownQuickWindows, a
   * quick window where passing is all they can do — or any, when they skip quick windows (HostSettings.skipQuick) — is
   * passed after a person's pause (fakeQuick) or the attack's pause. Not while an answer is being taken back (hold).
   */
  private ownAnswer(decision: Decision): { answer: Answer; delay: number } | null {
    const seat = decision.player;
    if (this.remotes().length !== 1 || this.isRemote(seat) || this.bots[seat] || this.hold) return null;
    if (this.clock?.out(seat)) return { answer: defaultAnswer(decision), delay: 0 };
    if (!this.options?.ownQuickWindows || decision.type !== "quick" || !(onlyPass(decision) || this.settings.skipQuick)) return null;
    const attack = decision.timing === "attack" ? this.settings.attackPauseMs : 0;
    return { answer: { type: "quick", action: { type: "pass" } }, delay: this.settings.fakeQuick ? Math.max(attack, fakeQuickPause()) : attack };
  }

  /** This program's answer for its person: played and sent to the other program as theirs; false when it failed (said). */
  private answerFor(seat: PlayerId, answer: Answer): boolean {
    const sent = this.outgoing();
    const index = this.inputs.length;
    try {
      this.apply(answer, seat);
    } catch (err) {
      this.error(err);
      return false;
    }
    this.automatic.add(index);
    sent?.(answer);
    return true;
  }

  /** The clocks follow the game (online play with a time limit): whose time runs from now. */
  private tick(): void {
    const game = this.game;
    if ((!this.clock && !this.totalClock) || !game || this.replaying) return;
    const state = game.state;
    const moment = { turn: state.phase === "setup" ? 0 : state.turn, active: state.activePlayer, deciding: game.decision?.player ?? null, over: game.isOver };
    this.clock?.follow(moment);
    this.totalClock?.follow(moment);
  }

  /** Whether the time running is this program's person's, and it is out. */
  private localOutOfTime(): boolean {
    const running = this.clock?.runningFor;
    return running !== null && running !== undefined && this.remotes().length === 1 && !this.isRemote(running) && this.clock!.out(running);
  }

  /**
   * The seat of this program's person when they have no time left for the game: their program concedes for them (not while
   * an answer is being taken back: that comes first; not in games that differ: they are being reported, and nobody loses).
   */
  private outOfTotalTime(): PlayerId | null {
    const remotes = this.remotes();
    if (!this.totalClock || remotes.length !== 1 || this.game?.isOver || this.hold || this.desync) return null;
    const mine = opponentOf(remotes[0]!);
    return this.totalClock.out(mine) ? mine : null;
  }

  /** How long until a clock runs out on this program's person (Infinity: it isn't their time that runs). */
  private localTimeLeft(clock: TurnClock | TotalClock | null): number {
    const running = clock?.runningFor;
    return running === null || running === undefined || this.remotes().length !== 1 || this.isRemote(running) ? Infinity : clock!.timeLeft(running);
  }

  /** Online play with a time limit: come back when this person's time runs out (their program acts for them then). */
  private armClock(): void {
    this.cancelClock?.();
    this.cancelClock = null;
    if (this.game?.isOver) return;
    const left = Math.min(this.localTimeLeft(this.clock), this.localTimeLeft(this.totalClock));
    if (left > 0 && left < Infinity) {
      this.cancelClock = this.scheduler.schedule(() => {
        this.cancelClock = null;
        this.pump();
      }, left + 1);
    }
  }

  /** One bot answer (also the debug "step" while bots are paused). A failing bot gives the core's safe default answer. */
  private stepBot(): void {
    this.cancelTimer = null;
    this.revealUntil = 0;
    const game = this.game;
    const decision = game?.decision;
    if (!game || !decision) return;
    const bot = this.bots[decision.player];
    if (!bot) return;
    let answer: Answer;
    try {
      answer = bot.decide(game);
    } catch (err) {
      this.error(err, "the bot failed and gave the default answer");
      answer = defaultAnswer(decision);
    }
    try {
      this.apply(answer, decision.player);
    } catch (err) {
      this.settings = { ...this.settings, paused: true };
      this.error(err, "the bot's answer was refused; bots are paused");
    }
    this.pump();
  }

  private stopTimer(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  /**
   * Watch a replay: play it through once at once (where its turns begin, where a step goes, and whether the engine can play
   * it all: a replay from another version of the engine or the cards may stop), then from its start, input by input.
   */
  private startWatching(replay: Replay): void {
    const speed = this.watching?.speed ?? 1;
    let checked: Pick<Watching, "total" | "turns" | "stops" | "stopped">;
    try {
      checked = this.checkReplay(replay);
    } catch (err) {
      return this.error(err);
    }
    this.watching = { inputs: replay.inputs, playing: true, speed, perspective: 0, ...checked };
    this.begin(replay.options, []);
  }

  private checkReplay(replay: Replay): Pick<Watching, "total" | "turns" | "stops" | "stopped"> {
    const game = this.engine.newGame({ seed: replay.options.seed, players: replay.options.decks, config: configOf(replay.options) });
    const turns = game.startupEvents.some((e) => e.type === "turnStarted") ? [0] : [];
    const stops: number[] = [];
    let total = 0;
    let stopped: string | null = null;
    for (const [i, { input, by }] of replay.inputs.entries()) {
      const decision = game.decision;
      if (!decision || game.isOver) break;
      // A step goes to after each answer of a player, and after the quick window of each attack (its combat). A window where
      // passing was all a player could do, passed by their program (GameOptions.ownQuickWindows), is no answer of theirs.
      const stop = (by !== null && !onlyPass(decision)) || (decision.type === "quick" && decision.timing === "attack");
      let events: readonly GameEvent[];
      try {
        events = game.act(input, by ?? undefined);
      } catch (err) {
        stopped = `${i + 1}: ${err instanceof Error ? err.message : String(err)}`;
        break;
      }
      total = i + 1;
      if (stop) stops.push(total);
      if (events.some((e) => e.type === "turnStarted")) turns.push(total);
    }
    if (stops.at(-1) !== total) stops.push(total);
    return { total, turns, stops, stopped };
  }

  /** Watching: publish, then the next input after the pause its kind deserves (none at the end, or paused). */
  private pumpWatch(): void {
    const watching = this.watching!;
    const game = this.game!;
    this.settleQuick();
    if (this.inputs.length >= watching.total || !game.decision) watching.playing = false;
    this.publish(false);
    if (!watching.playing) return;
    const next = watching.inputs[this.inputs.length]!;
    this.cancelTimer = this.scheduler.schedule(() => this.watchInputs(this.inputs.length + 1), this.watchPause(next) / watching.speed);
  }

  /** How long the table stays before the next input is played (at the normal speed). */
  private watchPause(next: RecordedInput): number {
    const decision = this.game!.decision;
    if (this.announcement) return Math.max(1800, this.revealLeft()); // a Quick play: time to read its window
    // The engine's passes, and a player's where passing was all they could do: the attack stands a moment.
    const pause = next.by === null || (decision && onlyPass(decision)) ? (decision?.type === "quick" && decision.timing === "attack" ? 600 : 0) : decision?.type === "mainPhase" || decision?.type === "quick" ? 1100 : 700;
    // A card put into a hand in public: the time the table shows it.
    return Math.max(pause, this.revealLeft());
  }

  /** Play the replay's inputs up to `position` (with the animations of what they do). */
  private watchInputs(position: number): void {
    this.cancelTimer = null;
    this.revealUntil = 0;
    const watching = this.watching;
    const game = this.game;
    if (!watching || !game) return;
    this.announcement = null;
    while (this.inputs.length < Math.min(position, watching.total) && game.decision) {
      const next = watching.inputs[this.inputs.length]!;
      try {
        this.apply(next.input, next.by);
      } catch (err) {
        // The dry run passed it: nothing should differ; stop rather than go on with another game.
        watching.stopped = `${this.inputs.length + 1}: ${err instanceof Error ? err.message : String(err)}`;
        watching.total = this.inputs.length;
        break;
      }
      if (this.inputs.length < position) this.settleQuick();
    }
    this.pump();
  }

  /** Go to a position of the replay at once (no animations: the table and the log are shown as they are there). */
  private seek(position: number, playing: boolean): void {
    const watching = this.watching;
    if (!watching || !this.options) return;
    watching.playing = playing;
    this.begin(this.options, watching.inputs.slice(0, Math.max(0, Math.min(position, watching.total))));
  }

  /** The playback's buttons: play, pause, speed, go to, one step forward or back, whose view. */
  private controlWatch(control: Extract<ToWorker, { kind: "watchControl" }> | { step: 1 | -1 }): void {
    const watching = this.watching;
    if (!watching) return;
    const position = this.inputs.length;
    if ("speed" in control && control.speed !== undefined) watching.speed = Math.min(8, Math.max(0.25, control.speed));
    if ("perspective" in control && control.perspective !== undefined && control.perspective !== watching.perspective) {
      watching.perspective = control.perspective;
      // The log is written for its viewer: from this side's view again.
      return this.seek(position, control.playing ?? watching.playing);
    }
    if ("seek" in control && control.seek !== undefined) return this.seek(control.seek, control.playing ?? watching.playing);
    if (control.step === 1) {
      watching.playing = false;
      this.stopTimer();
      return this.watchInputs(watching.stops.find((stop) => stop > position) ?? watching.total);
    }
    if (control.step === -1) return this.seek([...watching.stops].reverse().find((stop) => stop < position) ?? 0, false);
    if ("playing" in control && control.playing !== undefined) {
      // Play at the end: from the start again.
      if (control.playing && position >= watching.total) return this.seek(0, true);
      watching.playing = control.playing;
    }
    this.pump();
  }

  private onlineState(): GameUpdate["online"] {
    const remotes = this.remotes();
    if (remotes.length === 0) return null;
    const allowUndo = !!this.options?.allowUndo;
    const clock = this.clock?.view() ?? null;
    const total = this.totalClock?.view() ?? null;
    if (remotes.length === 2) return { seat: null, remote: null, desync: this.desync, spectating: true, allowUndo, undo: null, revealAllowed: this.spectatorReveal, clock, total };
    return { seat: opponentOf(remotes[0]!), remote: remotes[0]!, desync: this.desync, spectating: false, allowUndo, undo: this.undoPoint(), revealAllowed: false, clock, total };
  }

  private watchState(): WatchState | null {
    const watching = this.watching;
    if (!watching) return null;
    const { playing, speed, total, turns, stops, stopped } = watching;
    return { position: this.inputs.length, total, playing, speed, turns, stops, stopped };
  }

  /** Start following a Quick card or ability played at quick timing (CR 7.4.5 / 8.4.7); note the choices made for it. */
  private followAnswer(decision: Decision | null, input: Input): void {
    if (this.replaying || !decision) return;
    if (decision.type === "quick" && input.type === "quick" && input.action.type !== "pass") {
      const action = input.action;
      const ability = action.type === "activate" ? action.ability : null;
      this.quick = { player: decision.player, card: action.card, ability, resolving: null, info: null, played: false, resolved: false, targets: [], choices: [] };
      return;
    }
    const quick = this.quick;
    if (!quick || decision.type !== "choose" || input.type !== "choose" || decision.player !== quick.player || !CHOICES_TOLD.has(decision.reason)) return;
    if (decision.source !== null && (decision.source === quick.resolving || decision.source === quick.card)) {
      quick.choices.push({ reason: decision.reason, options: decision.options, ids: input.ids });
    }
  }

  /** What the followed quick play's events tell: where the card went, that it was played, what it selected (public zones). */
  private followEvents(events: readonly GameEvent[]): void {
    const quick = this.quick;
    if (!quick) return;
    for (const event of events) {
      switch (event.type) {
        case "cardsMoved":
          for (const move of event.moves) {
            if (quick.ability === null && quick.resolving === null && move.card === quick.card && move.to.zone === "resolution" && move.newCard) {
              quick.resolving = move.newCard;
              quick.info = { def: move.def, printing: move.printing || null };
            } else if (quick.resolving !== null && move.card === quick.resolving && move.from?.zone === "resolution") {
              quick.resolved = true;
            }
          }
          break;
        case "cardPlayed":
          if (event.card === quick.resolving) quick.played = true;
          break;
        case "abilityPlayed":
          if (quick.ability !== null && event.source === quick.card && event.ability === quick.ability) {
            quick.played = true;
            quick.info ??= this.cardInfo(event.source, event.sourceDef);
          }
          break;
        case "cardsSelected":
          if (event.source === null || (event.source !== quick.resolving && event.source !== quick.card)) break;
          for (const id of event.cards) {
            const card = this.cardInfo(id);
            if (card && !quick.targets.some((target) => target.id === id)) quick.targets.push({ id, card });
          }
          break;
        default:
          break;
      }
    }
  }

  /** A card's definition and printing, as the log's viewer knows it (or as an event named it). */
  private cardInfo(id: CardId, def?: DefId): CardInfo | null {
    const known = this.known.get(id);
    if (known) return known;
    const state = this.game?.state.cards[id];
    if (def && !def.includes(":")) return { def, printing: state?.printing ?? null };
    return null;
  }

  /**
   * The followed quick play has resolved (CR 10.6.2.8): a played card has left the resolution zone; an ability's resolution
   * asks nothing more about its card; or the quick window asks again (7.4.5 / 8.4.7). It becomes the announcement when
   * people play and want to see it.
   */
  private settleQuick(): void {
    const game = this.game!;
    const quick = this.quick;
    if (!quick) return;
    if (game.isOver) {
      this.quick = null;
      return;
    }
    const decision = game.decision;
    const again = decision !== null && decision.type === "quick" && decision.player === quick.player;
    const resolved =
      quick.resolved || again || decision === null || (quick.ability !== null && (!("source" in decision) || decision.source !== quick.card));
    if (!quick.played || !resolved) return;
    this.quick = null;
    if (!this.settings.announceQuick || this.humans().length === 0 || !quick.info) return;
    this.announcement = {
      seq: ++this.announcementSeq,
      player: quick.player,
      card: quick.info,
      ability: quick.ability,
      source: quick.resolving ?? quick.card,
      targets: quick.targets,
      choices: quick.choices,
    };
  }

  /** A person's looks at cards (CR 5.11.1) in a game being played, gathered to be shown (settleLook). */
  private followLooks(events: readonly GameEvent[]): void {
    if (this.replaying || this.watching) return;
    for (const event of events) {
      if (event.type !== "cardsLookedAt" || !this.humans().includes(event.player)) continue;
      if (this.seeing?.player !== event.player) this.seeing = { player: event.player, cards: new Map() };
      for (const card of event.cards) this.seeing.cards.set(card.id, this.cardInfo(card.id, card.def) ?? { def: card.def, printing: null });
    }
  }

  /**
   * The cards a person has just looked at become the window they are shown, unless the decision now asking them shows those
   * cards itself (a selection among them, their order, a question about one of them). Only to that person: in hot seat, not
   * while the other player is at the screen.
   */
  private settleLook(): void {
    const seeing = this.seeing;
    const game = this.game!;
    this.seeing = null;
    if (!seeing || game.isOver || this.perspective() !== seeing.player) return;
    const decision = game.decision;
    const shown = decision?.player === seeing.player ? shownBy(decision) : new Set<CardId>();
    const cards = [...seeing.cards].filter(([id]) => !shown.has(id)).map(([id, card]) => ({ id, card }));
    if (cards.length > 0) this.looked = { seq: ++this.lookedSeq, player: seeing.player, cards };
  }

  /** The seats played by a person at this screen (not a bot, not the other program online). */
  private humans(): PlayerId[] {
    return ([0, 1] as const).filter((p) => this.bots[p] === null && (this.watching || this.options?.controllers[p] !== "remote"));
  }

  /**
   * Whose view to show: the only person; in hot seat, the player who must decide; with bots only, player 1; watching a
   * replay or spectating, the side chosen.
   */
  private perspective(): PlayerId {
    if (this.watching) return this.watching.perspective;
    if (this.spectating) return this.spectatorSide;
    const humans = this.humans();
    if (humans.length === 1) return humans[0]!;
    if (humans.length === 2) {
      const decision = this.game?.decision;
      if (decision) this.lastPerspective = decision.player;
      return this.lastPerspective;
    }
    return 0;
  }

  /** Everything is shown with bots only (watching them) and when debugging ("reveal all"); a replay as its watcher chose. */
  private seesAll(): boolean {
    if (this.watching) return this.settings.revealAll;
    // Online, a person sees their own side's hidden cards only (CR 4.1.2), whatever the debug settings say.
    if (this.remotes().length > 0) return false;
    return this.settings.revealAll || this.humans().length === 0;
  }

  /**
   * A spectator sees both players' hidden cards: its room's host lets it, and it turned on "reveal all". Otherwise it sees
   * what both players see (CR 4.1.2).
   */
  private spectatorSees(): boolean {
    return this.spectating && this.spectatorReveal && this.settings.revealAll;
  }

  /**
   * Whose information the log shows: the one person, else everything (hot seat, watching bots, debugging); a replay's
   * viewer; a spectator, what both players see ("public"), or everything when it sees the hidden cards.
   */
  private logViewer(): PlayerId | "all" | "public" {
    if (this.watching) return this.settings.revealAll ? "all" : this.watching.perspective;
    if (this.spectating) return this.spectatorSees() ? "all" : "public";
    const humans = this.humans();
    return this.seesAll() || humans.length !== 1 ? "all" : humans[0]!;
  }

  private view(viewer: PlayerId): PlayerView {
    const game = this.game!;
    // A spectator decides nothing: no decision of anyone's, whatever it sees.
    if (this.spectating) return this.spectatorSees() ? { ...this.bothSides(viewer), decision: null } : this.publicView(viewer);
    if (!this.seesAll()) return withoutMemory(game.view(viewer));
    return this.bothSides(viewer);
  }

  /** Each side as its own player sees it (CR 4.1.2), from `viewer`'s side: hands and evolve decks visible; decks stay unknown. */
  private bothSides(viewer: PlayerId): PlayerView {
    const game = this.game!;
    const view = game.view(viewer);
    const other = opponentOf(viewer);
    const players: [PlayerSideView, PlayerSideView] = [view.players[0], view.players[1]];
    players[other] = game.view(other).players[other];
    return withoutMemory({ ...view, players });
  }

  /**
   * What both players see (CR 4.1.2), from `viewer`'s side of the table: each side as its opponent sees it (no hand, no
   * facedown card), and no decision of anyone's. A spectator's view.
   */
  private publicView(viewer: PlayerId): PlayerView {
    const game = this.game!;
    const view = game.view(viewer);
    const players: [PlayerSideView, PlayerSideView] = [game.view(1).players[0], game.view(0).players[1]];
    return withoutMemory({ ...view, players, decision: null });
  }

  private decisionInfo(): DecisionInfo | null {
    const game = this.game!;
    const decision = game.decision;
    if (!decision || this.bots[decision.player] || this.passing || this.watching || this.isRemote(decision.player)) return null;
    const visible = new Map<CardId, CardInfo>();
    const view = game.view(decision.player);
    forEachCard(view, (card) => visible.set(card.id, { def: card.def, printing: card.printing }));
    const cards: Record<CardId, CardInfo> = {};
    const add = (id: CardId | null | undefined, def?: DefId): void => {
      if (!id || cards[id]) return;
      const seen = visible.get(id);
      if (seen) cards[id] = seen;
      else if (def) cards[id] = { def, printing: game.state.cards[id]?.printing ?? null };
    };
    // The player's own cards they know (the evolve deck, the hand being redrawn).
    const own = (id: CardId): void => add(id, game.state.cards[id]?.def);
    const abilities: DecisionInfo["abilities"] = {};
    const reader = game.reader();
    const activated = (card: CardId, ability: number): void => {
      const ref = reader.info(card).abilities[ability];
      abilities[`${card}:${ability}`] = summarizeAbility(ref?.ability, ref?.def ?? "", this.engine);
    };
    switch (decision.type) {
      case "chooseTurnOrder":
        break;
      case "mulligan":
        decision.hand.forEach(own);
        break;
      case "mainPhase":
        for (const action of decision.actions) {
          if (action.type === "play") add(action.card);
          else if (action.type === "evolve") {
            add(action.card);
            own(action.evolveCard);
            // Its cost: a card with more than one way to evolve shows each one's (BP19-082, labels.ts).
            activated(action.card, action.ability);
          } else if (action.type === "activate") {
            add(action.card);
            activated(action.card, action.ability);
          } else if (action.type === "attack") {
            add(action.attacker);
            add(action.target);
          }
        }
        break;
      case "quick":
        for (const action of decision.actions) {
          if (action.type === "play") add(action.card);
          else if (action.type === "activate") {
            add(action.card);
            activated(action.card, action.ability);
          }
        }
        break;
      case "selectPending":
        for (const id of decision.options) {
          const pending = game.state.pending.find((p) => p.id === id);
          if (!pending) continue;
          add(pending.source, pending.sourceDef.includes(":") ? undefined : pending.sourceDef);
          abilities[id] = this.abilityInfo(pending.source, pending.sourceDef, pending.ability, view);
        }
        break;
      case "selectCards":
        decision.candidates.forEach((id, i) => add(id, decision.candidateDefs[i]));
        decision.peek?.forEach((ref) => add(ref.id, ref.def));
        add(decision.source);
        break;
      case "choose":
      case "confirm":
        add(decision.source);
        if (decision.subject) add(decision.subject.id, decision.subject.def);
        break;
      case "orderCards":
        decision.cards.forEach((ref) => add(ref.id, ref.def));
        add(decision.source);
        break;
    }
    const processing = this.processingInfo(decision, view, visible);
    return { decision, cards, abilities, ...(processing ? { processing } : {}) };
  }

  /**
   * An ability named by its definition and index (a pending one, one being played): how it reads, which one of its kind it is,
   * a keyword's ability's keyword, and the card that gave it (a given one: by the card's gifts in `view`, when one card did;
   * an equipment token's: the token).
   */
  private abilityInfo(source: CardId, def: DefId, index: number, view: PlayerView): AbilityInfo {
    const info: AbilityInfo = { ...summarizeAbility(abilityOf(this.engine, def, index), def, this.engine), source, sourceDef: def };
    if (def.startsWith(PSEUDO_DEF.keyword)) info.keyword = def.slice(PSEUDO_DEF.keyword.length);
    else if (def.startsWith(PSEUDO_DEF.grant)) {
      const grant = def.slice(PSEUDO_DEF.grant.length);
      const givers = [...new Set(findCard(view, source)?.gifts.filter((g) => g.ability === grant).map((g) => g.by) ?? [])];
      if (givers.length === 1) info.giver = givers[0]!;
    } else {
      const token = def.startsWith(PSEUDO_DEF.equipment) ? def.slice(PSEUDO_DEF.equipment.length) : null;
      if (token) info.giver = token;
      Object.assign(info, rankOf((token ? this.engine.scripts[token]?.equipment?.abilities : this.engine.scripts[def]?.abilities) ?? [], index));
    }
    return info;
  }

  /**
   * What the decision is part of (engine/processing.ts), as its player is told it. Public by then — a card played is revealed
   * (CR 10.6.2.1), and so is the card of an ability played from a non-public zone (10.6.2.1.1) — still only a card its player
   * controls, may see or has seen.
   */
  private processingInfo(decision: Decision, view: PlayerView, visible: ReadonlyMap<CardId, CardInfo>): ProcessingInfo | null {
    const game = this.game!;
    let found: ReturnType<ProcessingTracker["current"]>;
    try {
      found = this.processing.current(game, decision);
    } catch {
      return null;
    }
    if (!found) return null;
    // What its card is now, if a cost moved it (the latest first), as its player sees or saw it; their own card anyway.
    const ids = found.kind === "ability" ? [...found.sources].reverse() : [found.source];
    const shown = ids.find((id) => visible.has(id) || this.known.has(id));
    const now = ids.find((id) => game.state.cards[id] !== undefined) ?? found.source;
    const own = found.controller === decision.player ? game.state.cards[now] : undefined;
    const card = shown !== undefined ? (visible.get(shown) ?? this.known.get(shown)!) : own ? { def: own.def, printing: own.printing } : null;
    if (!card) return null;
    const source = shown ?? now;
    if (found.kind === "card") return { kind: "card", controller: found.controller, source, card, ...(found.playOption ? { playOption: found.playOption } : {}) };
    return { kind: "ability", controller: found.controller, source, card, ability: this.abilityInfo(found.source, found.sourceDef, found.ability, view) };
  }

  private record(events: readonly GameEvent[]): void {
    const game = this.game!;
    const viewer = this.logViewer();
    for (const raw of events) {
      // A "look at" event is its player's only (CR 5.11); moves are hidden zone by zone (redactEvent, CR 4.1.2): for a
      // spectator, from both players (what either can't see is hidden).
      if (viewer !== "all" && raw.type === "cardsLookedAt" && raw.player !== viewer) continue;
      const event = viewer === "all" ? raw : viewer === "public" ? redactEvent(redactEvent(raw, 0), 1) : redactEvent(raw, viewer);
      this.learn(event);
      const entry: LogEntry = { seq: ++this.logSeq, turn: game.state.turn, event, cards: this.cardsIn(event) };
      // An ability played (public, CR 10.6.2.7): its kind, for the page (the sound of activated abilities).
      if (event.type === "abilityPlayed") {
        const { kind, evolve } = summarizeAbility(abilityOf(this.engine, event.sourceDef, event.ability), event.sourceDef, this.engine);
        entry.ability = { kind, ...(evolve ? { evolve } : {}) };
      }
      this.log.push(entry);
    }
  }

  /** Remember the cards the log's viewer can see now, so later events can name them. */
  private rememberVisible(): void {
    const game = this.game!;
    const viewer = this.logViewer();
    const views = viewer === "all" ? [game.view(0), game.view(1)] : viewer === "public" ? [this.publicView(0)] : [game.view(viewer)];
    for (const view of views) forEachCard(view, (card) => this.known.set(card.id, { def: card.def, printing: card.printing }));
  }

  private learn(event: GameEvent): void {
    const remember = (id: CardId | null, def: DefId, printing: string | null): void => {
      if (id && def !== "" && !def.includes(":")) this.known.set(id, { def, printing: printing || this.known.get(id)?.printing || null });
    };
    switch (event.type) {
      case "cardsMoved":
        for (const move of event.moves) {
          remember(move.card, move.def, move.printing);
          remember(move.newCard, move.def, move.printing);
        }
        break;
      case "cardPlayed":
        remember(event.card, event.def, null);
        break;
      case "cardsRevealed":
      case "cardsLookedAt":
        for (const card of event.cards) remember(card.id, card.def, null);
        break;
      case "abilityPlayed":
      case "abilityTriggered":
        if (!this.known.has(event.source)) remember(event.source, event.sourceDef, null);
        break;
      default:
        break;
    }
  }

  private cardsIn(event: GameEvent): Record<CardId, CardInfo> {
    const out: Record<CardId, CardInfo> = {};
    const visit = (value: unknown, key: string): void => {
      if (typeof value === "string") {
        const info = CARD_KEYS.has(key) ? this.known.get(value) : undefined;
        if (info) out[value] = info;
      } else if (Array.isArray(value)) {
        for (const item of value) visit(item, key);
      } else if (value !== null && typeof value === "object") {
        for (const [k, v] of Object.entries(value)) visit(v, k);
      }
    };
    visit(event, "");
    return out;
  }

  private publish(thinking: boolean): void {
    const game = this.game;
    const options = this.options;
    if (!game || !options) return;
    this.tick();
    const perspective = this.perspective();
    const view = this.view(perspective);
    // Cards put into a hand in public that are still there; one the person can't see there holds the next answers a moment,
    // from when it lands: the table's plan of this update (the same log and announcement it gets) says when its flight starts.
    const toHand = this.toHand.filter((c) => view.players[c.player].hand.some((h) => h.id === c.id));
    this.toHand = [];
    const hidden = new Set(toHand.filter((c) => view.players[c.player].hand.some((h) => h.id === c.id && h.hidden)).map((c) => c.id));
    const holds: number[] = [];
    if (hidden.size > 0 && this.settings.revealPauseMs > 0) {
      const plan = planTimeline(this.log, this.announcement?.source ?? null);
      const waits = planFlights(this.log).flatMap((f) => (f.card !== null && hidden.has(f.card) ? [flightDelay(f, plan)] : []));
      holds.push(this.settings.revealPauseMs + Math.max(0, ...waits));
    }
    // Cards revealed where they are in a hand (CR 5.21) and still there, each once: shown like those, from when the update's
    // flights have landed (no flight of their own); one the person can't see there holds the next answers as long.
    const handReveals: ToHandCard[] = [];
    for (const id of new Set(this.handReveals)) {
      const player = ([0, 1] as const).find((p) => view.players[p].hand.some((h) => h.id === id));
      const card = game.state.cards[id];
      if (player !== undefined && card) handReveals.push({ player, id, card: { def: card.def, printing: card.printing } });
    }
    this.handReveals = [];
    const hiddenReveal = handReveals.some((c) => view.players[c.player].hand.some((h) => h.id === c.id && h.hidden));
    if (hiddenReveal && this.settings.revealPauseMs > 0) holds.push(this.settings.revealPauseMs);
    // Dice rolled (CR 5.20): the table shows each die tumbling onto its number, one after another (board/DiceRoll.tsx); the
    // next answers wait until the last has landed. Not for a table shown anew, which shows none, nor when it shows no dice.
    const dice = this.log.filter((e) => e.event.type === "dieRolled").length;
    if (dice > 0 && this.settings.revealPauseMs > 0 && this.settings.diceRolls && !this.logReset) holds.push(diceLanded(dice));
    if (holds.length > 0) {
      this.revealFor = Math.max(...holds);
      this.revealUntil = this.now() + this.revealFor;
    }
    const update: GameUpdate = {
      seed: options.seed,
      controllers: options.controllers,
      deckNames: options.deckNames,
      format: options.format ?? (options.deckRestrictions ? "standard" : "unlimited"),
      secondLeaders: options.secondLeaders ?? [null, null],
      manual: this.manualInfo(),
      announcement: this.announcement,
      looked: this.looked,
      ...(toHand.length > 0 ? { toHand } : {}),
      ...(handReveals.length > 0 ? { handReveals } : {}),
      watch: this.watchState(),
      online: this.onlineState(),
      perspective,
      view,
      playCosts: this.playCosts(perspective, view),
      decision: this.decisionInfo(),
      waitingFor: this.passing || this.watching ? null : (game.decision?.player ?? null),
      thinking,
      inputCount: this.inputs.length,
      humanInputs: this.inputs.flatMap((r, i) => (r.by !== null && this.bots[r.by] === null && !this.isRemote(r.by) && r.input.type !== "concede" ? [i] : [])),
      result: game.result,
      log: this.log,
      logReset: this.logReset,
      settings: { ...this.settings },
    };
    this.log = [];
    this.logReset = false;
    this.send({ kind: "update", update });
  }

  /** The play costs the card panel shows (playCostsOf); a spectator decides nothing. */
  private playCosts(viewer: PlayerId, view: PlayerView): Record<CardId, number> {
    const game = this.game!;
    return this.spectating || game.isOver ? {} : playCostsOf(this.engine, game, viewer, view);
  }

  /** What can be done by hand now, when manual debugging is on (the core's options, the abilities' summaries, the decks). */
  private manualInfo(): ManualInfo | null {
    const game = this.game;
    const options = this.settings.manualDebug && !this.watching ? game?.manualOptions() : null;
    if (!game || !options) return null;
    const abilities: ManualInfo["abilities"] = {};
    for (const key of options.activatable) {
      const [card, index] = key.split(":") as [CardId, string];
      const ref = game.reader().info(card).abilities[Number(index)];
      if (ref) abilities[key] = summarizeAbility(ref.ability, ref.def, this.engine);
    }
    const deck = (p: PlayerId): Record<DefId, number> => {
      const counts: Record<DefId, number> = {};
      for (const id of game.state.players[p].zones.deck) {
        const def = game.state.cards[id]!.def;
        counts[def] = (counts[def] ?? 0) + 1;
      }
      return counts;
    };
    return { ...options, abilities, decks: [deck(0), deck(1)] };
  }

  private error(err: unknown, context?: string): void {
    const message = err instanceof Error ? err.message : String(err);
    this.send({ kind: "error", message: context ? `${context}: ${message}` : message });
  }
}
