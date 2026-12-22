// Which card the card panel shows (the last one the pointer rested on: it stays until the pointer rests on another card)
// and which cards the board highlights (while pointing at an action, a choice or a log line).
import { useSyncExternalStore, type PointerEvent } from "react";
import type { CardId, CardView } from "@sve/core";

export interface FocusCard {
  id?: CardId;
  /** The definition shown (an evolved card's while it is evolved, a back face's while it shows it). */
  def: string;
  printing: string | null;
  back?: boolean;
  /** The card as it was when shown, when it is visible in the game (the panel follows it while it stays in its zone). */
  view?: CardView;
  /** Opened from this card's panel as its other form (evolved, or as it was before): the way back leads to it. */
  from?: FocusCard;
}

interface FocusState {
  shown: FocusCard | null;
  highlight: readonly CardId[];
}

let state: FocusState = { shown: null, highlight: [] };
const listeners = new Set<() => void>();

function set(change: Partial<FocusState>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

/** How long the mouse rests on a card before the card panel shows it (ms), and how far it may stray meanwhile (pixels). */
const REST_MS = 200;
const REST_SLOP = 4;

/** The card the mouse is on and the panel doesn't show yet: since when it rests, and where. */
let resting: { element: HTMLElement; timer: number; x: number; y: number } | null = null;

function stopResting(): void {
  if (resting) window.clearTimeout(resting.timer);
  resting = null;
}

/** Show a card in the card panel. */
export function showCard(card: FocusCard): void {
  stopResting();
  set({ shown: card });
}

/**
 * What a card needs for the pointer to show it in the card panel. The mouse has to rest on it: on its way to the panel (the
 * links and buttons there) it crosses other cards, which must not take the place of the one being read. The first card of
 * all shows at once, and so does a card pressed, or touched with a finger.
 */
export function cardPointer(card: FocusCard) {
  const rest = (element: HTMLElement, x: number, y: number) => {
    stopResting();
    const timer = window.setTimeout(() => {
      resting = null;
      // Gone, or something else lies over it now.
      if (element.isConnected && element.matches(":hover")) showCard(card);
    }, REST_MS);
    resting = { element, timer, x, y };
  };
  return {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse" || state.shown === null) showCard(card);
      else rest(e.currentTarget, e.clientX, e.clientY);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (resting?.element === e.currentTarget && Math.hypot(e.clientX - resting.x, e.clientY - resting.y) > REST_SLOP) rest(e.currentTarget, e.clientX, e.clientY);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      if (resting?.element === e.currentTarget) stopResting();
    },
    onPointerDownCapture: () => showCard(card),
  };
}

export const setHighlight = (ids: readonly CardId[]): void => set({ highlight: ids });

/** A part of the focus state (re-renders only when it changes; the selector must return a primitive or a stored value). */
export function useFocusSelect<T>(select: (s: FocusState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
  );
}
