// What the person is doing on the table for the pending decision: an open card menu, a drag, the cards chosen so far, an
// answer on its way. All of it belongs to one decision (the update's input count) and is dropped when the next one comes.
// The options themselves always come from the decision (the GUI works out no rules).
import { useSyncExternalStore } from "react";
import type { Answer, CardId, ManualOp, PlayerId } from "@sve/core";
import { engine } from "../app/store";
import type { GameUpdate } from "../engine/protocol";
import { setHighlight } from "./focus";

export { actionsFor, answerFor, attackTargets, dragKind, type TableAction } from "./actions";

export interface CardMenu {
  card: CardId;
  /** Where to show it: the card's box on the screen. */
  anchor: { left: number; top: number; right: number; bottom: number };
}

/** What manual debugging's window is open for: a card, a player's deck, leader, or points and tokens. */
export type ManualTarget = { kind: "card"; card: CardId } | { kind: "deck" | "leader" | "player"; player: PlayerId };

export interface Drag {
  card: CardId;
  kind: "play" | "attack";
  x: number;
  y: number;
  /** What is under the pointer and would take the drop: a target card, or "field" for a play. */
  over: CardId | "field" | null;
}

interface InteractionState {
  /** The decision (update.inputCount) this state is for. */
  key: number;
  menu: CardMenu | null;
  drag: Drag | null;
  /** Cards chosen so far for a "select cards" decision. */
  chosen: CardId[];
  /** An answer was sent for this decision and the reply hasn't come. */
  sent: boolean;
  /** Manual debugging's window. */
  manual: ManualTarget | null;
  /** The person chose to redraw: the decision window asks the order the hand goes to the bottom of the deck in. */
  redrawing: boolean;
  /** The decision window is folded, to look at the table: a button among the table's brings it back (board/center-state.ts). */
  folded: boolean;
  /** The person chose to end the main phase and is asked first (Settings.confirmEndMain, board/EndMainConfirm.tsx). */
  endingMain: boolean;
}

let state: InteractionState = { key: -1, menu: null, drag: null, chosen: [], sent: false, manual: null, redrawing: false, folded: false, endingMain: false };
const listeners = new Set<() => void>();

function set(change: Partial<InteractionState>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

/** Start afresh for a new decision (called when an update arrives). */
export function resetInteraction(key: number): void {
  if (state.key !== key) set({ key, menu: null, drag: null, chosen: [], sent: false, manual: state.manual, redrawing: false, folded: false, endingMain: false });
}

/** A refused answer brings an error, not an update: the controls work again. */
export function answerRefused(): void {
  if (state.sent) set({ sent: false });
}

export const openMenu = (menu: CardMenu | null): void => set({ menu, drag: null });
export const openManual = (manual: ManualTarget | null): void => set({ manual, menu: null, drag: null });
export const setDrag = (drag: Drag | null): void => set({ drag });
export const setRedrawing = (redrawing: boolean): void => set({ redrawing, folded: false, menu: null });
export const setFolded = (folded: boolean): void => set({ folded, menu: null });
export const setEndingMain = (endingMain: boolean): void => set({ endingMain, menu: null });

export function toggleChosen(card: CardId, max: number): void {
  const chosen = state.chosen.includes(card) ? state.chosen.filter((c) => c !== card) : max === 1 ? [card] : state.chosen.length < max ? [...state.chosen, card] : state.chosen;
  set({ chosen });
}

export function useInteraction<T>(select: (s: InteractionState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
  );
}

/** Send the person's answer to the pending decision (once; the controls wait for the reply). */
export function sendAnswer(update: GameUpdate, answer: Answer): void {
  const info = update.decision;
  if (!info || state.sent || state.key !== update.inputCount) return;
  set({ sent: true, menu: null, drag: null });
  setHighlight([]);
  engine.send({ kind: "answer", seat: info.decision.player, answer });
}

/**
 * Send a manual operation (testing by hand, outside the rules): from the person's seat, at the pending main phase decision,
 * whoever's it is. The window stays open for the next one.
 */
export function sendManual(update: GameUpdate, op: ManualOp): void {
  if (!update.decision || state.sent || state.key !== update.inputCount) return;
  set({ sent: true, menu: null, drag: null });
  setHighlight([]);
  engine.send({ kind: "answer", seat: update.perspective, answer: { type: "mainPhase", action: { type: "manual", op } } });
}

// Each update may bring a new decision; an error after an answer is the answer being refused.
engine.subscribe((message) => {
  if (message.kind === "update") resetInteraction(message.update.inputCount);
  else if (message.kind === "error") answerRefused();
});
