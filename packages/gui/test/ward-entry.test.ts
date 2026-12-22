import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEngine, type Answer, type Decision } from "@sve/core";
import { ALL_CARDS, ALL_SCRIPTS } from "@sve/core/sets";
import { asksWardEntry, PATIENCE_MS, WardEntry } from "../src/app/ward-entry";
import { parseDeckFile, toDeckList } from "../src/decks/format";
import { GameHost, type Scheduler } from "../src/engine/game-host";
import type { FromWorker, GameOptions, GameUpdate, ToWorker } from "../src/engine/protocol";

// "Don't ask in the main phase whether to engage Ward followers" (src/app/ward-entry.ts), between the worker's own logic and
// a page that gets what it lets through. The deck: 40 of BP01-146 Snake Priestess, a 1-cost 1/3 follower with Ward and nothing
// else, so any hand has one to play from the first turn on.

const engine = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const WARDS = toDeckList(parseDeckFile({ format: "sve-deck", version: 1, name: "Ward", leader: "SD06-LD01", main: { "BP01-146": 40 }, evolve: {} }));
const OTHER = toDeckList(parseDeckFile(JSON.parse(readFileSync(join(__dirname, "..", "decks", "samples", "sd01.json"), "utf8"))));
const OPTIONS: GameOptions = {
  seed: "ward-entry",
  decks: [WARDS, OTHER],
  deckNames: ["Ward", "SD01"],
  controllers: ["human", "greedy"],
  deckRestrictions: false,
  showEveryMainPhase: true,
  askEveryQuickWindow: true,
  turnOrder: "player1",
};
const NONE: Answer = { type: "selectCards", cards: [] };
const KEEP: Answer = { type: "mulligan", redraw: false };

/** Runs what the worker does after a pause (the bot's answers) when told. */
class Later implements Scheduler {
  private queue: (() => void)[] = [];
  schedule(fn: () => void): () => void {
    this.queue.push(fn);
    return () => (this.queue = this.queue.filter((f) => f !== fn));
  }
  run(): void {
    this.queue.shift()?.();
  }
}

/**
 * A game at its first main phase, the option `on` or not; `online`: against another program, which keeps its hand and answers
 * nothing more. What goes to the worker waits for `run`, as in the app.
 */
function table(on: boolean, online = false) {
  const page: FromWorker[] = [];
  const post: ToWorker[] = [];
  const option = { on };
  const entry = new WardEntry(
    () => option.on,
    (message) => post.push(message),
    (message) => page.push(message),
  );
  const later = new Later();
  const host = new GameHost(engine, (message) => entry.take(message), later);
  const run = () => {
    while (post.length > 0) host.handle(post.shift()!);
  };
  const send = (message: ToWorker) => {
    post.push(message);
    run();
  };
  const updates = () => page.flatMap((m) => (m.kind === "update" ? [m.update] : []));
  const last = (): GameUpdate => updates().at(-1)!;
  const answer = (a: Answer) => send({ kind: "answer", seat: 0, answer: a });
  const asked = () => last().decision?.decision ?? null;
  /** The first card of the hand that can be played, as an answer. */
  const play = (): Answer => {
    const decision = asked() as Extract<Decision, { type: "mainPhase" }>;
    return { type: "mainPhase", action: decision.actions.find((a) => a.type === "play")! };
  };
  const options: GameOptions = online ? { ...OPTIONS, controllers: ["human", "remote"], allowUndo: true, ownQuickWindows: true } : OPTIONS;
  send({ kind: "start", options });
  answer(KEEP);
  if (online) {
    const theirs: FromWorker[] = [];
    const other = new GameHost(engine, (message) => theirs.push(message), new Later());
    const inputs = (of: FromWorker[]) => of.flatMap((m) => (m.kind === "localInput" ? [{ ...m, kind: "remoteInput" as const }] : []));
    other.handle({ kind: "start", options: { ...options, controllers: ["remote", "human"] } });
    for (const m of inputs(page)) other.handle(m);
    other.handle({ kind: "answer", seat: 1, answer: KEEP });
    for (const m of inputs(theirs)) send(m);
  } else later.run();
  expect(asked()?.type).toBe("mainPhase");
  return { page, post, option, entry, host, run, send, updates, last, answer, asked, play };
}

const field = (update: GameUpdate) => update.view.players[0].field.map((c) => (c.hidden ? null : { def: c.def, engaged: c.engaged }));
const PRIESTESS = { def: "BP01-146", engaged: false };

afterEach(() => vi.useRealTimers());

describe("followers with Ward in one's own main phase", () => {
  it("off: the question is asked, as the rules say", () => {
    const t = table(false);
    t.answer(t.play());
    expect(t.asked()).toMatchObject({ type: "selectCards", reason: "wardEnterEngaged", player: 0, min: 0 });
    expect(asksWardEntry(t.last())).toBe(true);
    t.answer({ type: "selectCards", cards: [t.last().view.players[0].field[0]!.id] });
    expect(field(t.last())).toEqual([{ ...PRIESTESS, engaged: true }]);
  });

  it("on: the follower comes reserved and the main phase goes on, in one update; the game is the one with \"none\" answered by hand", () => {
    const t = table(true);
    const byHand = table(false);
    const [before, inputs] = [t.updates().length, t.last().inputCount];
    t.answer(t.play());
    byHand.answer(byHand.play());
    byHand.answer(NONE);

    expect(t.updates().length).toBe(before + 1);
    expect(t.last().inputCount).toBe(inputs + 2);
    expect(t.asked()?.type).toBe("mainPhase");
    expect(field(t.last())).toEqual([PRIESTESS]);
    expect(t.host.replay()!.inputs).toEqual(byHand.host.replay()!.inputs);
    expect(t.host.replay()!.inputs.at(-1)).toEqual({ input: NONE, by: 0 });
    expect(JSON.stringify(t.host.session!.state)).toBe(JSON.stringify(byHand.host.session!.state));
    // Nothing of the log is lost or told twice.
    const log = (updates: GameUpdate[]) => updates.flatMap((u) => u.log.map((entry) => entry.seq));
    expect(log(t.updates())).toEqual(log(byHand.updates()));
    expect(new Set(log(t.updates())).size).toBe(log(t.updates()).length);
    expect(t.page.filter((m) => m.kind === "error")).toEqual([]);
  });

  it("only this question, only in the main phase of one's own turn: the end phase asks which to engage (CR 7.4.3)", () => {
    const off = table(false);
    off.answer(off.play());
    const asks = off.last();
    expect(asksWardEntry({ ...asks, view: { ...asks.view, phase: "end" } })).toBe(false);
    expect(asksWardEntry({ ...asks, view: { ...asks.view, activePlayer: 1 } })).toBe(false);

    const t = table(true);
    t.answer(t.play());
    expect(asksWardEntry(t.last())).toBe(false);
    t.answer({ type: "mainPhase", action: { type: "endMainPhase" } });
    expect(t.last().view.phase).toBe("end");
    expect(t.asked()).toMatchObject({ type: "selectCards", reason: "wardEngage" });
  });

  it("\"undo my last answer\" goes back to before the follower was played", () => {
    const t = table(true);
    const start = t.last();
    t.answer(t.play());
    expect(t.last().humanInputs.at(-1)).toBe(start.inputCount);
    t.send({ kind: "rewind", inputs: t.last().humanInputs.at(-1)! });
    expect(t.last().inputCount).toBe(start.inputCount);
    expect(t.last().view).toEqual(start.view);
    // Played again: again without the question.
    t.answer(t.play());
    expect(t.asked()?.type).toBe("mainPhase");
    expect(field(t.last())).toEqual([PRIESTESS]);
    expect(t.last().humanInputs.at(-1)).toBe(start.inputCount);
  });

  it("online: the other program gets both answers; taking back goes to before the follower was played", () => {
    const t = table(true, true);
    const start = t.last();
    t.answer(t.play());
    const sent = t.page.flatMap((m) => (m.kind === "localInput" ? [m] : [])).slice(-2);
    expect(sent.map((m) => [m.index, m.input.type])).toEqual([
      [start.inputCount, "mainPhase"],
      [start.inputCount + 1, "selectCards"],
    ]);
    expect(t.last().online?.undo).toBe(start.inputCount);
    t.send({ kind: "takeBack", inputs: t.last().online!.undo!, seat: 0 });
    expect(t.page.filter((m) => m.kind === "tookBack")).toEqual([{ kind: "tookBack", inputs: start.inputCount, ok: true }]);
    expect(t.last().view).toEqual(start.view);
  });

  it("two questions in a row are one update too; online, taking back goes where it went before the first", () => {
    const off = table(false, true);
    off.answer(off.play());
    const asks = off.last();
    const [line] = asks.log.slice(-1);
    // Cards put into the hand in public, the second played since: only what is there still is shown.
    const inHand = asks.view.players[0].hand[0]!.id;
    const card = { player: 0 as const, card: { def: "BP01-146", printing: "BP01-146" } };
    const toHand = [
      { ...card, id: inHand },
      { ...card, id: "played" as typeof inHand },
    ];
    for (const undo of [10, null]) {
      const post: ToWorker[] = [];
      const page: FromWorker[] = [];
      const entry = new WardEntry(
        () => true,
        (message) => post.push(message),
        (message) => page.push(message),
      );
      // The person's answer (input 10), a pass (11): the engine's own (10 can be taken back), or the other player's (nothing
      // can). Then two of the person's followers with Ward come, one after the other (12 and 13 are answered here).
      const at = (inputCount: number, humanInputs: number[], lastOwn: number | null, asked = true, more: Partial<GameUpdate> = {}): FromWorker => ({
        kind: "update",
        update: { ...asks, ...(asked ? {} : { decision: null }), inputCount, humanInputs, online: { ...asks.online!, undo: lastOwn }, log: [{ ...line!, seq: inputCount }], ...more },
      });
      entry.take(at(12, [10], undo, true, { toHand }));
      entry.take(at(13, [10, 12], 12, true, { handReveals: toHand.slice(0, 1) }));
      expect(page).toEqual([]);
      expect(post).toHaveLength(2);
      entry.take(at(14, [10, 12, 13], 13, false));
      expect(page).toHaveLength(1);
      expect(page[0]).toMatchObject({ kind: "update", update: { inputCount: 14, humanInputs: [10], online: { undo }, log: [{ seq: 12 }, { seq: 13 }, { seq: 14 }] } });
      expect(page[0]).toMatchObject({ update: { toHand: [{ id: inHand }], handReveals: [{ id: inHand }] } });
      // The person's next answer is their last one again.
      entry.take(at(15, [10, 12, 13, 14], 14, false));
      expect(page.at(-1)).toMatchObject({ update: { humanInputs: [10, 14], online: { undo: 14 } } });
    }
  });

  it("what the person has to see first (a Quick play resolved, cards looked at) is shown first; answered once they have seen it", () => {
    const off = table(false);
    off.answer(off.play());
    const asks = off.last();
    const seen: Partial<GameUpdate>[] = [
      { announcement: { seq: 1 } as GameUpdate["announcement"] },
      { looked: { seq: 1, player: 0, cards: [] } },
    ];
    for (const first of seen) {
      const post: ToWorker[] = [];
      const page: FromWorker[] = [];
      const entry = new WardEntry(
        () => true,
        (message) => post.push(message),
        (message) => page.push(message),
      );
      const update = { ...asks, ...first };
      entry.take({ kind: "update", update });
      entry.check();
      expect(page).toEqual([{ kind: "update", update }]);
      expect(post).toEqual([]);
      entry.take({ kind: "update", update: { ...asks, log: [] } });
      expect(page).toHaveLength(1);
      expect(post).toEqual([{ kind: "answer", seat: 0, answer: NONE }]);
      // (No timer left running.)
      entry.take({ kind: "update", update: { ...asks, decision: null, inputCount: asks.inputCount + 1, log: [] } });
      expect(page).toHaveLength(2);
    }
  });

  it("turned on while the question is asked: answered too", () => {
    const t = table(false);
    t.entry.check();
    t.answer(t.play());
    t.entry.check();
    t.run();
    expect(asksWardEntry(t.last())).toBe(true);
    t.option.on = true;
    // (Two settings changed at once: one answer.)
    t.entry.check();
    t.entry.check();
    expect(t.post).toEqual([{ kind: "answer", seat: 0, answer: NONE }]);
    t.run();
    expect(t.asked()?.type).toBe("mainPhase");
    expect(field(t.last())).toEqual([PRIESTESS]);
  });

  it("the person is asked after all when the worker doesn't take the answer, or fails", () => {
    vi.useFakeTimers();
    const t = table(true);
    const before = t.updates().length;
    // Online, a person's answers aren't taken while they ask to take one back ("hold"): here it comes just before this one.
    t.post.push({ kind: "answer", seat: 0, answer: t.play() }, { kind: "hold", on: true });
    t.run();
    expect(t.updates().length).toBe(before);
    vi.advanceTimersByTime(PATIENCE_MS);
    expect(t.updates().length).toBe(before + 1);
    expect(asksWardEntry(t.last())).toBe(true);
    // It isn't answered again: the question is the person's now.
    t.send({ kind: "hold", on: false });
    expect(asksWardEntry(t.last())).toBe(true);
    t.answer(NONE);
    expect(t.asked()?.type).toBe("mainPhase");

    // An error while the answer is on its way: the question, then the error.
    const other = table(true);
    const start = other.page.length;
    other.post.push({ kind: "answer", seat: 0, answer: other.play() });
    other.host.handle(other.post.shift()!);
    expect(other.page.length).toBe(start);
    other.entry.take({ kind: "error", message: "the worker failed" });
    expect(other.page.slice(start).map((m) => m.kind)).toEqual(["update", "error"]);
    expect(asksWardEntry(other.last())).toBe(true);
  });
});
