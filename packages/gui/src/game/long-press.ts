// A long press on a card with a finger reads it: the press already pointed at the card (CardTile), so a card panel on the
// screen shows it. Where the panel isn't always there, `onLongPress` opens it: a phone's game brings it back over the log
// (game/phone/), a phone's deck builder opens the card's details (decks/phone/). That press then neither clicks nor drags
// (board/pointer.ts; the click that follows is swallowed: a tile of the deck builder isn't added or removed), and the
// browser's own long-press menu stays away, except in a text field (it pastes there).
import { markLongPress } from "./board/pointer";
import { swallowClick } from "./swallow-click";

const HOLD_MS = 480;
const SLOP = 8;

/**
 * Watch the presses inside `root`; returns the function that stops it. `onLongPress`: what a long press opens, given the
 * element of the card pressed. A press on a button over a card that says so (data-no-hold: one copy more or fewer) isn't one,
 * however long it takes.
 */
export function installLongPress(root: HTMLElement, onLongPress?: (card: HTMLElement) => void): () => void {
  let timer: number | null = null;
  let start: { x: number; y: number; id: number } | null = null;
  const clear = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    start = null;
  };
  const down = (e: PointerEvent) => {
    clear();
    if (e.pointerType !== "touch" || !(e.target instanceof Element) || e.target.closest("[data-no-hold]")) return;
    const card = e.target.closest<HTMLElement>("[data-card], [data-printing]");
    if (!card) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    timer = window.setTimeout(() => {
      timer = null;
      markLongPress();
      onLongPress?.(card);
      swallowClick();
    }, HOLD_MS);
  };
  const move = (e: PointerEvent) => {
    if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLOP) clear();
  };
  const menu = (e: Event) => {
    if (!(e.target instanceof Element && e.target.closest("input, textarea"))) e.preventDefault();
  };
  root.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", clear, true);
  window.addEventListener("pointercancel", clear, true);
  root.addEventListener("contextmenu", menu);
  return () => {
    clear();
    root.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", clear, true);
    window.removeEventListener("pointercancel", clear, true);
    root.removeEventListener("contextmenu", menu);
  };
}
