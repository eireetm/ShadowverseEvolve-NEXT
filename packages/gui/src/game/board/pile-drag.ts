// Dragging a card to another place among a pile's cards ("Arrange" in the zone's window, ZoneBrowser.tsx): the card held
// follows the pointer, the others make room for it at once, and it stays where it is let go. The mouse drags at once, and so
// does a finger while the window shows every card. Where it scrolls, a finger moving up or down scrolls it: sideways, or
// after resting on the card a moment, it drags. A press that moves nothing is a click, as ever. The wheel still scrolls while
// a card is held. Escape, or the system taking the gesture away, puts the cards back.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { CardId } from "@sve/core";
import { moved } from "../decisions/order-drag";
import { arrangedIds } from "../hand-order";
import { swallowClick } from "../swallow-click";

/** The pointer moves this far (pixels) before a press is a drag. */
const DRAG_START = 5;
/** In a window that scrolls, a finger resting on a card this long (ms) picks it up; it may stray this far meanwhile. */
const HOLD_MS = 180;
const HOLD_SLOP = 8;
/** Brought this near the top or bottom edge of what scrolls (pixels), it scrolls, this fast (pixels a millisecond). */
const EDGE = 36;
const SCROLL_SPEED = 0.5;
/** How long the others take to make room, and the card let go to settle in its place (ms). */
const MOVE_MS = 150;

interface Point {
  x: number;
  y: number;
}

/**
 * Which of the `places` (their middles) a card whose middle is `at` belongs to: of the nearest row, the nearest one. (Past
 * the last card of a short last row: the last place, not one of the row above.)
 */
export function nearestPlace(at: Point, places: readonly Point[]): number {
  const row = Math.min(...places.map((place) => Math.abs(place.y - at.y)));
  let best = 0;
  let distance = Infinity;
  for (const [i, place] of places.entries()) {
    if (Math.abs(place.y - at.y) > row + 1) continue;
    const d = Math.abs(place.x - at.x);
    if (d < distance) [best, distance] = [i, d];
  }
  return best;
}

interface Drag {
  pointer: number;
  id: CardId;
  /** The cards before the drag. */
  start: readonly CardId[];
  /** Where on the card it is held, from its corner. */
  grip: Point;
  from: Point;
  at: Point;
  /** It has been picked up. */
  active: boolean;
  /** ... and moved: not a click any more. */
  moved: boolean;
  /** The finger has to rest on it first (the window scrolls). */
  hold: number | null;
  frame: number | null;
  /** Stop following the pointer. */
  release: () => void;
}

/**
 * `ids`: the cards as they are shown, each in an element with data-pile-card in `grid`, its first child being what moves.
 * `on`: they can be dragged now. `smooth`: the others slide to their new places.
 */
export function usePileDrag(ids: readonly CardId[], setOrder: (ids: readonly CardId[]) => void, on: boolean, smooth: boolean) {
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [held, setHeld] = useState<CardId | null>(null);
  /** Where the cards were drawn before the order changed: they slide from there. */
  const before = useRef<Map<CardId, DOMRect> | null>(null);
  const sliding = useRef(new Map<HTMLElement, Animation>());
  const latest = useRef({ ids, setOrder, smooth });
  latest.current = { ids, setOrder, smooth };

  const places = () => [...(grid.current?.querySelectorAll<HTMLElement>("[data-pile-card]") ?? [])];
  const idOf = (place: HTMLElement): CardId => place.dataset.pileCard!;
  const scroller = () => grid.current?.closest<HTMLElement>(".sve-zone-body") ?? null;

  /** A card slides to its place from where it is drawn now (`from`, a transform); `over`: over the others, the one let go. */
  const slide = (place: HTMLElement, from: string, over = false) => {
    sliding.current.get(place)?.cancel();
    if (!latest.current.smooth || !from) return;
    const animation = place.firstElementChild!.animate([{ transform: from }, { transform: "none" }], { duration: MOVE_MS, easing: "ease-out" });
    sliding.current.set(place, animation);
    place.style.zIndex = over ? "1" : "";
    animation.onfinish = animation.oncancel = () => {
      if (sliding.current.get(place) !== animation) return;
      sliding.current.delete(place);
      place.style.zIndex = "";
    };
  };

  /** Show another order; the cards slide to it (the effect below, once they are there). */
  const reorder = (next: readonly CardId[]) => {
    before.current = new Map(places().map((place) => [idOf(place), place.firstElementChild!.getBoundingClientRect()]));
    latest.current.setOrder(next);
  };

  /** The card held, drawn where the pointer has it (within the cards' area), whatever its place. */
  const draw = () => {
    const d = drag.current;
    const area = grid.current?.getBoundingClientRect();
    const place = d?.active ? places().find((p) => idOf(p) === d.id) : undefined;
    if (!d || !area || !place) return null;
    const box = place.getBoundingClientRect();
    const left = Math.max(area.left, Math.min(area.right - box.width, d.at.x - d.grip.x));
    const top = Math.max(area.top, Math.min(area.bottom - box.height, d.at.y - d.grip.y));
    (place.firstElementChild as HTMLElement).style.transform = `translate(${left - box.left}px, ${top - box.top}px)`;
    return { x: left + box.width / 2, y: top + box.height / 2 };
  };

  /** The card held is drawn, and takes the place it is over now. */
  const settle = () => {
    const d = drag.current;
    const middle = draw();
    if (!d || !middle) return;
    const boxes = places().map((place) => place.getBoundingClientRect());
    const from = latest.current.ids.indexOf(d.id);
    const to = nearestPlace(
      middle,
      boxes.map((box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 })),
    );
    if (from >= 0 && to !== from) reorder(moved(latest.current.ids, from, to));
  };

  /** The pointer moved. Near an edge it moved towards, the cards scroll under the one held, as long as it stays there. */
  const follow = () => {
    settle();
    const d = drag.current;
    const pane = scroller();
    if (!d?.active || !pane || d.frame !== null) return;
    /** When it last scrolled; the first frame only starts the clock. */
    let last: number | null = null;
    const scroll = (now: number) => {
      d.frame = null;
      const box = pane.getBoundingClientRect();
      const down = d.at.y - d.from.y;
      const was = pane.scrollTop;
      const up = down < -DRAG_START && d.at.y < box.top + EDGE && was > 0;
      if (!up && !(down > DRAG_START && d.at.y > box.bottom - EDGE && was < pane.scrollHeight - pane.clientHeight)) return;
      if (last !== null) pane.scrollTop = was + (up ? -1 : 1) * SCROLL_SPEED * Math.min(50, now - last);
      // (Less than a pixel: the time adds up.)
      if (last === null || pane.scrollTop !== was) last = now;
      d.frame = requestAnimationFrame(scroll);
      if (pane.scrollTop !== was) settle();
    };
    d.frame = requestAnimationFrame(scroll);
  };

  const pickUp = () => {
    const d = drag.current;
    if (!d) return;
    if (d.hold !== null) window.clearTimeout(d.hold);
    d.hold = null;
    d.active = true;
    // It may still be sliding to its place.
    for (const place of places()) if (idOf(place) === d.id) sliding.current.get(place)?.cancel();
    setHeld(d.id);
  };

  /** Let go; `keep`: where it is now, else all as before. */
  const end = (keep: boolean) => {
    const d = drag.current;
    if (!d) return;
    if (d.hold !== null) window.clearTimeout(d.hold);
    if (d.frame !== null) cancelAnimationFrame(d.frame);
    d.release();
    drag.current = null;
    if (!d.active) return;
    if (d.moved) swallowClick();
    // (Cards that came meanwhile stay after them.)
    const back = arrangedIds(latest.current.ids, d.start);
    if (!keep && back.join() !== latest.current.ids.join()) reorder(back);
    const place = places().find((p) => idOf(p) === d.id);
    if (place) {
      const { style } = place.firstElementChild as HTMLElement;
      const from = style.transform;
      style.transform = "";
      // (Put back among the others, it slides with them: the effect below.)
      if (before.current === null) slide(place, from, true);
    }
    setHeld(null);
  };

  // The order changed: the cards slide from where they were, and the card held stays with the pointer.
  const shown = ids.join();
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    const d = drag.current;
    for (const place of places()) {
      const from = was?.get(idOf(place));
      if (!from || (d?.active && idOf(place) === d.id)) continue;
      const box = place.getBoundingClientRect();
      const [x, y] = [from.left - box.left, from.top - box.top];
      if (Math.abs(x) + Math.abs(y) > 0.5) slide(place, `translate(${x}px, ${y}px)`);
    }
    // It left the pile meanwhile (the game goes on): nothing is held any more.
    if (d && !ids.includes(d.id)) end(true);
    else draw();
  }, [shown]);

  // Whether the window scrolls: a finger's gesture belongs to the browser or to the drag from its start (the styles'
  // touch-action), so it has to be known before.
  useLayoutEffect(() => {
    const [cards, pane] = [grid.current, scroller()];
    if (!on || !cards || !pane) return;
    const measure = () => cards.toggleAttribute("data-scrolls", pane.scrollHeight > pane.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    observer.observe(cards);
    // Once a card is picked up, the finger doesn't scroll (the browser asks at its first moves).
    const keep = (e: TouchEvent) => {
      if (drag.current?.active && e.cancelable) e.preventDefault();
    };
    cards.addEventListener("touchmove", keep, { passive: false });
    pane.addEventListener("scroll", settle);
    return () => {
      observer.disconnect();
      cards.removeEventListener("touchmove", keep);
      pane.removeEventListener("scroll", settle);
      end(true);
    };
  }, [on]);

  useEffect(() => {
    if (held === null) return;
    // Before the window's own Escape, which closes it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !drag.current) return;
      e.stopImmediatePropagation();
      end(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [held]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!on || drag.current || ids.length < 2 || e.button !== 0 || !(e.target instanceof Element)) return;
    const place = e.target.closest<HTMLElement>("[data-pile-card]");
    if (!place) return;
    const box = place.getBoundingClientRect();
    const at = { x: e.clientX, y: e.clientY };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.pointer) return;
      d.at = { x: ev.clientX, y: ev.clientY };
      const [x, y] = [Math.abs(d.at.x - d.from.x), Math.abs(d.at.y - d.from.y)];
      const far = Math.hypot(x, y);
      if (!d.active) {
        if (far < (d.hold === null ? DRAG_START : HOLD_SLOP)) return;
        // Up or down before it was picked up: the browser scrolls.
        if (d.hold !== null && y >= x) return end(true);
        pickUp();
      }
      if (!d.moved && far >= DRAG_START) {
        d.moved = true;
        // The pointer is the grid's until it is let go: the other cards, which change places under it, don't notice it.
        grid.current?.setPointerCapture(d.pointer);
      }
      follow();
    };
    const stop = (ev: PointerEvent) => {
      if (ev.pointerId === drag.current?.pointer) end(ev.type === "pointerup");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    const waits = e.pointerType !== "mouse" && e.currentTarget.hasAttribute("data-scrolls");
    drag.current = {
      pointer: e.pointerId,
      id: idOf(place),
      start: ids,
      grip: { x: at.x - box.left, y: at.y - box.top },
      from: at,
      at,
      active: false,
      moved: false,
      hold: waits ? window.setTimeout(() => (pickUp(), follow()), HOLD_MS) : null,
      frame: null,
      release: () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
      },
    };
  };
  return { grid, held, onPointerDown };
}
