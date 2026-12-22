// Dragging a card up or down the pile of the decision window (DecisionDialog.tsx CardOrder): the row held follows the
// pointer, and the others make room for it at once. A finger drags a row by its number; anywhere on it too while the window
// shows the whole pile (else that scrolls it). Escape, or the system taking the gesture away, puts the pile back.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { CardId } from "@sve/core";

/** The pointer moves this far (pixels) before a press is a drag. */
const DRAG_START = 5;
/** Held this near the window's top or bottom edge, the pile scrolls, by this much a frame. */
const EDGE = 32;
const SCROLL_STEP = 8;

/** `order` with its `from`th card put at place `to`. */
export function moved<T>(order: readonly T[], from: number, to: number): T[] {
  const next = [...order];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * Where a row whose top is at `top` belongs among the `others` (their heights, in order, `gap` apart; all from the pile's
 * top): the nearest place, and its top there.
 */
export function placeFor(top: number, others: readonly number[], gap: number): { index: number; top: number } {
  let best = { index: 0, top: 0 };
  let at = 0;
  for (const [i, height] of others.entries()) {
    at += height + gap;
    if (Math.abs(top - at) < Math.abs(top - best.top)) best = { index: i + 1, top: at };
  }
  return best;
}

interface Drag {
  pointer: number;
  id: CardId;
  /** The pile before the drag, and as it is now. */
  start: readonly CardId[];
  now: readonly CardId[];
  others: { id: CardId; height: number }[];
  gap: number;
  /** Where on the row it is held, from its top. */
  grip: number;
  startY: number;
  y: number;
  active: boolean;
  frame: number | null;
}

export function useOrderDrag(order: readonly CardId[], setOrder: (order: CardId[]) => void, disabled: boolean) {
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<Drag | null>(null);
  /** The row being dragged, and how far from its place it is drawn. */
  const [held, setHeld] = useState<{ id: CardId; shift: number } | null>(null);

  // Whether the window scrolls: a finger's gesture belongs to the browser or to the drag from its start (the styles'
  // touch-action), so it has to be known before.
  useLayoutEffect(() => {
    const pile = list.current;
    const window_ = pile?.closest<HTMLElement>(".sve-decision-dialog");
    if (!pile || !window_) return;
    const measure = () => pile.toggleAttribute("data-scrolls", window_.scrollHeight > window_.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(window_);
    observer.observe(pile);
    return () => observer.disconnect();
  }, []);

  const end = (keep: boolean) => {
    const d = drag.current;
    if (!d) return;
    if (d.frame !== null) cancelAnimationFrame(d.frame);
    drag.current = null;
    setHeld(null);
    if (!keep && d.now !== d.start) setOrder([...d.start]);
  };
  const latestEnd = useRef(end);
  latestEnd.current = end;

  const dragging = held !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") latestEnd.current(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging]);
  useEffect(
    () => () => {
      if (drag.current?.frame != null) cancelAnimationFrame(drag.current.frame);
      drag.current = null;
    },
    [],
  );

  const follow = () => {
    const d = drag.current;
    const pile = list.current;
    if (!d || !pile) return;
    if (d.frame !== null) cancelAnimationFrame(d.frame);
    d.frame = null;
    const window_ = pile.closest<HTMLElement>(".sve-decision-dialog");
    if (window_) {
      const box = window_.getBoundingClientRect();
      const before = window_.scrollTop;
      if (d.y < box.top + EDGE) window_.scrollTop -= SCROLL_STEP;
      else if (d.y > box.bottom - EDGE) window_.scrollTop += SCROLL_STEP;
      if (window_.scrollTop !== before) d.frame = requestAnimationFrame(follow);
    }
    // It stays within the pile.
    const last = d.others.reduce((sum, row) => sum + row.height + d.gap, 0);
    const top = Math.min(last, Math.max(0, d.y - d.grip - pile.getBoundingClientRect().top));
    const place = placeFor(
      top,
      d.others.map((row) => row.height),
      d.gap,
    );
    const next = d.others.map((row) => row.id);
    next.splice(place.index, 0, d.id);
    if (next.some((id, i) => id !== d.now[i])) {
      d.now = next;
      setOrder(next);
    }
    setHeld({ id: d.id, shift: top - place.top });
  };

  const pointer = {
    onPointerDown: (e: PointerEvent<HTMLOListElement>) => {
      const pile = e.currentTarget;
      if (disabled || drag.current || order.length < 2 || e.button !== 0 || !(e.target instanceof Element)) return;
      const row = e.target.closest<HTMLElement>("[data-card-order]");
      if (!row || e.target.closest("button")) return;
      if (e.pointerType !== "mouse" && pile.hasAttribute("data-scrolls") && !e.target.closest(".sve-order-position")) return;
      const id = row.dataset.cardOrder!;
      const others = [...pile.children]
        .filter((child) => child !== row)
        .map((child) => ({ id: (child as HTMLElement).dataset.cardOrder!, height: child.getBoundingClientRect().height }));
      // The pile keeps the pointer: its rows change places under it.
      pile.setPointerCapture(e.pointerId);
      drag.current = {
        pointer: e.pointerId,
        id,
        start: order,
        now: order,
        others,
        gap: parseFloat(getComputedStyle(pile).rowGap) || 0,
        grip: e.clientY - row.getBoundingClientRect().top,
        startY: e.clientY,
        y: e.clientY,
        active: false,
        frame: null,
      };
    },
    onPointerMove: (e: PointerEvent<HTMLOListElement>) => {
      const d = drag.current;
      if (!d || d.pointer !== e.pointerId) return;
      d.y = e.clientY;
      if (!d.active && Math.abs(d.y - d.startY) < DRAG_START) return;
      d.active = true;
      follow();
    },
    onPointerUp: (e: PointerEvent<HTMLOListElement>) => {
      if (drag.current?.pointer === e.pointerId) end(true);
    },
    onPointerCancel: (e: PointerEvent<HTMLOListElement>) => {
      if (drag.current?.pointer === e.pointerId) end(false);
    },
  };
  return { list, held, pointer };
}
