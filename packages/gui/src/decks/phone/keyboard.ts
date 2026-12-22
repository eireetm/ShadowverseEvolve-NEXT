// The phone's on-screen keyboard while the card pool is searched. In the Android app it takes its room from the window,
// elsewhere it lies over the page: either way what is in sight of the page (the visual viewport) gets lower.
import { useEffect, useState } from "react";

/** A keyboard takes at least this much of the height (pixels); a browser's own bars, which come and go as well, take less. */
const KEYBOARD_LEAST = 120;
/** A keyboard is gone this long after the field was left (ms). */
const GONE_MS = 1000;

/**
 * Whether the keyboard is up for the field (its selector): from the moment it comes up until it is gone, and not only until
 * the field is left. A tap on a card leaves it, and what is under the finger may not move before the tap is done.
 */
export function useKeyboardFor(field: string): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const typing = () => !!document.activeElement?.closest(field);
    // The size without the keyboard.
    let { width, height } = view;
    let keyboard = false;
    let timer = 0;
    const onResize = () => {
      const turned = view.width !== width;
      const lower = !turned && view.height < height - KEYBOARD_LEAST;
      keyboard = lower && (keyboard || typing());
      setUp(keyboard);
      // Only a little lower: perhaps a keyboard on its way up, so the size before it stays.
      if (turned || view.height > height || (lower && !keyboard)) ({ width, height } = view);
    };
    // Low all the same once a keyboard would be gone: the window itself has become smaller (a split screen).
    const onLeave = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!keyboard || typing()) return;
        keyboard = false;
        setUp(false);
        ({ width, height } = view);
      }, GONE_MS);
    };
    view.addEventListener("resize", onResize);
    document.addEventListener("focusout", onLeave);
    return () => {
      window.clearTimeout(timer);
      view.removeEventListener("resize", onResize);
      document.removeEventListener("focusout", onLeave);
    };
  }, [field]);
  return up;
}
