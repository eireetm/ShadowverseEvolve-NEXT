// The border between the deck and the card pool of the phone's deck builder held upright: a grip that gives the deck more or
// less room (a deck of many different cards, or a longer look at the pool). How much is remembered (Settings.builderDeckHeight).
import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { updateSettings, useSettings } from "../../app/settings";
import { useT } from "../../i18n";

/** The deck keeps a row of cards, and what lies around and under it keeps this much (pixels; styles/builder-phone.css has both). */
const DECK_LEAST = 76;
const REST_LEAST = 300;
/** The deck's usual share of the height, and how much of it an arrow key moves the grip. */
const USUAL = 0.259;
const KEY_STEP = 0.04;

/** The deck's height for the styles; null: theirs. */
export const deckHeight = (share: number | null): string | undefined => (share === null ? undefined : `${(share * 100).toFixed(2)}%`);

/** `root`: the builder, whose height the share is of; `deck`: the deck's list. */
export function DeckGrip({ root, deck }: { root: RefObject<HTMLElement | null>; deck: RefObject<HTMLElement | null> }) {
  const t = useT();
  const { builderDeckHeight } = useSettings();
  const drag = useRef<{ pointer: number; y: number; height: number; share: number | null } | null>(null);
  const shareOf = (height: number): number => {
    const room = root.current?.clientHeight ?? 0;
    return room > 0 ? Math.max(DECK_LEAST, Math.min(room - REST_LEAST, height)) / room : (builderDeckHeight ?? USUAL);
  };
  const grip = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || drag.current || !deck.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { pointer: e.pointerId, y: e.clientY, height: deck.current.offsetHeight, share: null };
    },
    // While it is dragged only the style changes; the setting (and the page with it) once it is let go.
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const from = drag.current;
      if (from?.pointer !== e.pointerId) return;
      from.share = shareOf(from.height + e.clientY - from.y);
      root.current?.style.setProperty("--sve-pb-deck", deckHeight(from.share)!);
    },
    onLostPointerCapture: () => {
      const share = drag.current?.share ?? null;
      drag.current = null;
      if (share !== null) updateSettings({ builderDeckHeight: share });
    },
    onKeyDown: (e: KeyboardEvent) => {
      const by = { ArrowDown: KEY_STEP, ArrowUp: -KEY_STEP }[e.key];
      if (by === undefined || !root.current || !deck.current) return;
      e.preventDefault();
      updateSettings({ builderDeckHeight: shareOf(deck.current.offsetHeight + by * root.current.clientHeight) });
    },
  };
  return (
    <div
      className="sve-pb-grip"
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t("builder.deckResize")}
      aria-valuenow={Math.round((builderDeckHeight ?? USUAL) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      {...grip}
      data-testid="builder-grip"
    />
  );
}
