// Small screens (a phone): a game is a phone's (game/phone/, board/layout.ts): held sideways, the table takes the whole
// screen with columns over its sides; held upright, the table takes the width between bars above and below it. The deck
// builder is a phone's too (decks/phone/), and the menus shrink (styles/app.css, the same media query). Touch screens of
// any size (a tablet keeps the wide layout) are used with fingers: useTouch.
import { useEffect, useState, useSyncExternalStore } from "react";

export const COMPACT_QUERY = "(max-height: 560px), (max-width: 760px)";

/** A small screen held upright (the window's shape, not the device's: a narrow window on a computer too). */
export const PORTRAIT_QUERY = "(orientation: portrait) and (max-width: 760px)";

/**
 * Whether the device is a phone: its screen's shorter side (a tablet's is 600 pixels or more, and it keeps the wide layout,
 * sideways). The apps' "Screen" setting is a phone's.
 */
export function isPhoneScreen(): boolean {
  return typeof screen !== "undefined" && Math.min(screen.width, screen.height) < 600;
}

/** A touch screen as the main way to point (a phone, a tablet), whatever its size. */
export const TOUCH_QUERY = "(pointer: coarse)";

const query = (q: string): MediaQueryList | null => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : null);

/** Whether a media query matches now (follows resizing and turning the device). */
function useMedia(q: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = query(q);
      list?.addEventListener("change", listener);
      return () => list?.removeEventListener("change", listener);
    },
    () => query(q)?.matches ?? false,
  );
}

/** Whether the screen is small (the phone layout). */
export function useCompact(): boolean {
  return useMedia(COMPACT_QUERY);
}

/** Whether the screen is small and held upright (a phone's portrait table). */
export function usePortrait(): boolean {
  return useMedia(PORTRAIT_QUERY);
}

/** The deck builder's layouts: the wide one (a computer, a tablet), and a phone's, held upright or sideways (decks/phone/). */
export type BuilderLayout = "wide" | "portrait" | "landscape";

/** A window this narrow is a phone held upright, even while the on-screen keyboard leaves it wider than it is tall. */
const BUILDER_PORTRAIT_QUERY = `(max-width: 499px), ${PORTRAIT_QUERY}`;

function builderLayout(): BuilderLayout {
  if (!query(COMPACT_QUERY)?.matches) return "wide";
  return query(BUILDER_PORTRAIT_QUERY)?.matches ? "portrait" : "landscape";
}

/** Whether a finger's on-screen keyboard is (or may be) open: a text field of a touch screen has the focus. */
const typing = (): boolean => !!query(TOUCH_QUERY)?.matches && !!document.activeElement?.matches("input, textarea");

/**
 * The deck builder's layout for the window. It stays while a person types on a touch screen: in the Android app the keyboard
 * takes its room from the window, and a tablet's would then look like a phone's, whose layout doesn't have the field being
 * typed in. (The keyboard changes the height only: turning the device while typing does change the layout.)
 */
export function useBuilderLayout(): BuilderLayout {
  const [layout, setLayout] = useState(builderLayout);
  useEffect(() => {
    let width = window.innerWidth;
    const update = () => {
      if (window.innerWidth === width && typing()) return;
      width = window.innerWidth;
      setLayout(builderLayout());
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return layout;
}

/**
 * Whether the screen is used with fingers: the phone layout, or a touch screen of any size. A tablet keeps the wide
 * layout, but a tap removes a card from the deck (no right click), a long press reads a card, and the HTML drag and drop
 * of a mouse is off.
 */
export function useTouch(): boolean {
  const compact = useMedia(COMPACT_QUERY);
  const touch = useMedia(TOUCH_QUERY);
  return compact || touch;
}
