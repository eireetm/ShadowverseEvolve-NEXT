// In one's own main phase, followers with Ward come onto the field without the question whether they enter engaged (CR 12.8.2
// (i)), when the person wants it so (Settings.skipWardEntry, the debug tab): the page answers "none" for them. The engine
// asks as always and the answer goes the usual way, online to the other program too; only the question isn't shown: the
// update that asks it is kept back until the next one, and the page gets both as one. Any other time the person is asked,
// also which followers with Ward to engage in the end phase (CR 7.4.3).
// (Not in src/engine: nothing in how a game goes changes, so the online fingerprint stays the same.)
import type { FromWorker, GameUpdate, ToHandCard, ToWorker } from "../engine/protocol";

/** The worker replies at once. Without a word from it for this long (ms), the question is shown after all. */
export const PATIENCE_MS = 1000;

/** Whether the update asks this person, in their own main phase, which followers with Ward enter engaged, with nothing to be seen first. */
export function asksWardEntry(update: GameUpdate): boolean {
  const decision = update.decision?.decision;
  if (decision?.type !== "selectCards" || decision.reason !== "wardEnterEngaged") return false;
  return update.view.phase === "main" && update.view.activePlayer === decision.player && !update.announcement && !update.looked && !update.online?.desync;
}

/** Stands between the worker's messages and the page (store.ts). */
export class WardEntry {
  /** The game (its seed) the rest is about. */
  private seed: string | null = null;
  /** The answers given here, by their place in the game's inputs: where "undo my last answer" went to online before each. */
  private readonly given = new Map<number, number | null>();
  /** The update whose question was answered here last, until one comes from another place: never two answers for a question. */
  private asked: GameUpdate | null = null;
  /** Whether that update is kept back. */
  private held = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The update the page got last. */
  private shown: GameUpdate | null = null;

  /** `wanted`: the option is on. `send`: to the worker. `show`: to the page. */
  constructor(
    private readonly wanted: () => boolean,
    private readonly send: (message: ToWorker) => void,
    private readonly show: (message: FromWorker) => void,
  ) {}

  /** A message of the worker's: shown, or kept back. */
  take(message: FromWorker): void {
    // The answer was refused, or the worker failed: the person is asked.
    if (message.kind === "error") this.release();
    if (message.kind !== "update") return this.show(message);
    const { seed, inputCount } = message.update;
    const { asked, held } = this;
    // The same question still: published before the answer came to the worker, or that didn't take it (release).
    const still = asked !== null && seed === this.seed && inputCount === asked.inputCount;
    if (seed !== this.seed) this.given.clear();
    else if (asked && !still) this.given.set(asked.inputCount, asked.online?.undo ?? null);
    // Not those taken back.
    for (const place of this.given.keys()) if (place >= inputCount) this.given.delete(place);
    this.seed = seed;
    const next = withoutGiven(message.update, this.given);
    const update = asked && held ? together(asked, next) : next;
    if (still) {
      this.asked = update;
      if (!held) this.tell(update);
      return;
    }
    clearTimeout(this.timer);
    this.asked = null;
    this.held = false;
    if (!this.wanted() || !asksWardEntry(update)) return this.tell(update);
    this.held = true;
    this.timer = setTimeout(() => this.release(), PATIENCE_MS);
    this.answer(update);
  }

  /** The settings changed: with the option turned on, a question on the table is answered too. */
  check(): void {
    if (!this.asked && this.shown && this.wanted() && asksWardEntry(this.shown)) this.answer(this.shown);
  }

  private answer(update: GameUpdate): void {
    this.asked = update;
    this.send({ kind: "answer", seat: update.decision!.decision.player, answer: { type: "selectCards", cards: [] } });
  }

  /** The update kept back is shown as it is: the person answers. */
  private release(): void {
    clearTimeout(this.timer);
    if (!this.asked || !this.held) return;
    this.held = false;
    this.tell(this.asked);
  }

  private tell(update: GameUpdate): void {
    this.shown = update;
    this.show({ kind: "update", update });
  }
}

/**
 * Two updates in a row as one: the second, with what only the first tells (its log, the cards it put into a hand or revealed
 * there) — what the worker publishes when it plays both answers at once.
 */
function together(first: GameUpdate, second: GameUpdate): GameUpdate {
  // The game was played again from its start, or it is another one: the second has everything.
  if (second.logReset) return second;
  const both = (a: readonly ToHandCard[] = [], b: readonly ToHandCard[] = []): ToHandCard[] =>
    [...new Map([...a, ...b].map((card) => [card.id, card])).values()].filter((card) => second.view.players[card.player].hand.some((c) => c.id === card.id));
  const toHand = both(first.toHand, second.toHand);
  const handReveals = both(first.handReveals, second.handReveals);
  return {
    ...second,
    log: [...first.log, ...second.log],
    logReset: first.logReset,
    ...(toHand.length > 0 ? { toHand } : {}),
    ...(handReveals.length > 0 ? { handReveals } : {}),
  };
}

/**
 * The update with the answers in `given` not counted among those people gave: "undo my last answer" (GameUpdate.humanInputs,
 * online.undo) goes where it went before the question was asked. (Back at the question, it would only be answered again.)
 */
function withoutGiven(update: GameUpdate, given: ReadonlyMap<number, number | null>): GameUpdate {
  if (given.size === 0) return update;
  const { online } = update;
  const before = online && online.undo !== null ? given.get(online.undo) : undefined;
  return {
    ...update,
    humanInputs: update.humanInputs.filter((place) => !given.has(place)),
    ...(online && before !== undefined ? { online: { ...online, undo: before } } : {}),
  };
}
