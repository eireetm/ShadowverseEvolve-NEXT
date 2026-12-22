// A window of the phone's deck builder that comes in from the screen's edge: from below when the phone is held upright (pulled
// down by its head, it closes), from the right when it is held sideways. A tap beside it, Back and its button close it too.
import { useRef, type PointerEvent, type ReactNode } from "react";
import { useBack } from "../../app/back";
import { useT } from "../../i18n";
import { Icon } from "./icons";

/** Pulled down this far (pixels), or this fast (pixels per millisecond) over a few pixels, it closes when let go. */
const FAR = 80;
const FAST = 0.5;
const SLOP = 12;

/** The handlers of a sheet's head (a child of the sheet) that pull the sheet down and away. */
export function usePullDown(onClose: () => void) {
  const pull = useRef<{ pointer: number; y: number; at: number; sheet: HTMLElement } | null>(null);
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const sheet = e.currentTarget.parentElement;
      if (e.button !== 0 || pull.current || !sheet || (e.target as Element).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pull.current = { pointer: e.pointerId, y: e.clientY, at: e.timeStamp, sheet };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const from = pull.current;
      if (from?.pointer === e.pointerId) from.sheet.style.transform = `translateY(${Math.max(0, e.clientY - from.y)}px)`;
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const from = pull.current;
      if (from?.pointer !== e.pointerId) return;
      const by = e.clientY - from.y;
      if (by > FAR || (by > SLOP && by / Math.max(1, e.timeStamp - from.at) > FAST)) onClose();
    },
    onLostPointerCapture: () => {
      if (pull.current) pull.current.sheet.style.transform = "";
      pull.current = null;
    },
  };
}

interface Props {
  title: string;
  upright: boolean;
  onClose: () => void;
  /** Buttons: along the bottom, or beside the title when the phone is held sideways (its screen is low). */
  actions?: ReactNode;
  children: ReactNode;
  testId: string;
}

export function Sheet({ title, upright, onClose, actions, children, testId }: Props) {
  const t = useT();
  const pull = usePullDown(onClose);
  useBack(true, onClose);
  return (
    <div className="sve-pb-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sve-pb-sheet" role="dialog" aria-label={title} data-testid={testId}>
        <header className="sve-pb-sheet-head" {...(upright ? pull : {})}>
          <h2>{title}</h2>
          {upright ? null : actions}
          <button type="button" className="sve-pb-icon" onClick={onClose} aria-label={t("app.dismiss")} data-testid={`${testId}-close`}>
            <Icon name="close" />
          </button>
        </header>
        <div className="sve-pb-sheet-body">{children}</div>
        {upright && actions ? <footer className="sve-pb-sheet-foot">{actions}</footer> : null}
      </section>
    </div>
  );
}
