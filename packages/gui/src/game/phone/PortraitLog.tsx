// The log (chat, debug) of a phone held upright: a drawer from the players down over the table, under the card panel, so a
// card named in the log is read while the log stays. A grip at its lower edge makes it shorter or longer, down to the bar of
// buttons; how much is remembered (Settings.portraitLog).
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { updateSettings, useSettings } from "../../app/settings";
import type { GameUpdate } from "../../engine/protocol";
import { useT } from "../../i18n";
import { PhoneLog, type PhoneTab } from "./PhoneParts";

/** The shortest it gets (pixels; styles/phone.css has the same): the tabs and a few lines. */
const SHORTEST = 136;
/** An arrow key moves the grip by this share of the room. */
const KEY_STEP = 0.05;

export function PortraitLog(props: { update: GameUpdate; tabs: readonly PhoneTab[]; tab: PhoneTab; onTab: (tab: PhoneTab) => void; onClose: () => void }) {
  const t = useT();
  const { portraitLog } = useSettings();
  const drawer = useRef<HTMLDivElement>(null);
  // `share`: where it was dragged last, which the page may not have drawn yet when it is let go.
  const drag = useRef<{ pointer: number; y: number; height: number; share: number | null } | null>(null);
  // While it is dragged: remembered once it is let go.
  const [dragged, setDragged] = useState<number | null>(null);
  const share = dragged ?? portraitLog;
  // Opened once the game is over, it lies over the result's window (what happened, a last word in the chat); a game that
  // ends while it is open shows the result over it.
  const overResult = useRef(props.update.result !== null);
  if (!props.update.result) overResult.current = false;
  /** A height (pixels) as a share of the room there is, within what it may be. */
  const shareOf = (height: number): number => {
    const room = drawer.current?.parentElement?.clientHeight ?? 0;
    return room > 0 ? Math.min(1, Math.max(Math.min(1, SHORTEST / room), height / room)) : share;
  };
  const grip = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || drag.current || !drawer.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { pointer: e.pointerId, y: e.clientY, height: drawer.current.offsetHeight, share: null };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const from = drag.current;
      if (from?.pointer !== e.pointerId) return;
      from.share = shareOf(from.height + e.clientY - from.y);
      setDragged(from.share);
    },
    onLostPointerCapture: () => {
      const last = drag.current?.share ?? null;
      drag.current = null;
      if (last !== null) updateSettings({ portraitLog: last });
      setDragged(null);
    },
    onKeyDown: (e: KeyboardEvent) => {
      const by = { ArrowDown: KEY_STEP, ArrowUp: -KEY_STEP }[e.key];
      if (by === undefined) return;
      e.preventDefault();
      updateSettings({ portraitLog: shareOf((share + by) * (drawer.current?.parentElement?.clientHeight ?? 0)) });
    },
  };
  return (
    <div className={`sve-portrait-drawer${overResult.current ? " sve-portrait-drawer-over" : ""}`} ref={drawer} style={{ height: `${share * 100}%` }} data-testid="phone-log-drawer">
      <section className="sve-phone-panel sve-phone-panel-log">
        <PhoneLog {...props} />
      </section>
      <div
        className="sve-portrait-grip"
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label={t("game.logResize")}
        aria-valuenow={Math.round(share * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        {...grip}
        data-testid="phone-log-grip"
      />
    </div>
  );
}
