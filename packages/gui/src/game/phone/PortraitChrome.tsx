// A phone held upright (app/compact.ts): from the top, a bar (the menu, a spectator's side; the connection online and
// conceding), the card panel (the card last read), the two players with the turn and what the game waits for between them,
// the table (board/Table.tsx: the mats take the width, your hand is a row under them), and a bar of buttons (the quick chat,
// the log, the buttons that answer the decision) — or, watching a replay, its playback bar. The log comes down over the
// players and the table (PortraitLog.tsx). The sizes are styles/phone.css's.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { GameUpdate } from "../../engine/protocol";
import { useT } from "../../i18n";
import { useCenterState, usePlacingName } from "../board/center-state";
import { HandOrderButton } from "../HandOrderButton";
import { OnlineStatus } from "../OnlineStatus";
import { QuickChat } from "../QuickChat";
import { WatchBar } from "../watch/WatchBar";
import { PhoneActions, PhoneCardPanel, PhonePlayer, PhonePrompt } from "./PhoneParts";

interface TopProps {
  update: GameUpdate;
  /** The seat of the person at this screen (null: watching), for conceding. */
  seat: 0 | 1 | null;
  onMenu: () => void;
  onConcede: () => void;
  /** Online: whether the chat shows (its messages are seen), opening it (from the unread messages' button), and connecting again. */
  chatOpen: boolean;
  onChat: () => void;
  onOnline: () => void;
  /** A spectator chooses which player is at the bottom. */
  onSwapSides: (() => void) | null;
}

/** At the top: the bar and the card panel. */
export function PortraitTop({ update, seat, onMenu, onConcede, chatOpen, onChat, onOnline, onSwapSides }: TopProps) {
  const t = useT();
  // The card's picture is as tall as the panel (which gives way on a short screen), and its text starts right after it.
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const update = () => element.style.setProperty("--sve-portrait-art-height", `${Math.max(40, Math.min(186, element.clientHeight - 8))}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div className="sve-portrait-bar" data-testid="phone-tools">
        <button type="button" onClick={onMenu} data-testid="game-menu">
          {t("game.menu")}
        </button>
        {onSwapSides ? (
          <button type="button" onClick={onSwapSides} data-testid="game-swap-sides">
            {t("game.swapSides")}
          </button>
        ) : null}
        <div className="sve-portrait-topright">
          {update.online ? <OnlineStatus update={update} chatOpen={chatOpen} onChat={onChat} onOnline={onOnline} /> : null}
          {seat !== null && !update.result ? (
            <button type="button" className="sve-concede" onClick={onConcede} data-testid="game-concede">
              {t("game.concede")}
            </button>
          ) : null}
        </div>
      </div>
      <div className="sve-portrait-panel" ref={panel} data-testid="game-left">
        <PhoneCardPanel update={update} />
      </div>
    </>
  );
}

/** Under them, the rest down to the bar of buttons: the players and the table; the log's drawer lies over it. */
export function PortraitStage({ update, log, children }: { update: GameUpdate; log: ReactNode; children: ReactNode }) {
  return (
    <div className={`sve-portrait-stage${log ? " sve-portrait-stage-log" : ""}`}>
      <PortraitPlayers update={update} />
      {children}
      {log}
    </div>
  );
}

/** The opponent on the left, you on the right (as the mats are above and below), the turn and the prompt between. */
function PortraitPlayers({ update }: { update: GameUpdate }) {
  const placing = usePlacingName();
  const center = useCenterState(update, placing);
  const me = update.perspective;
  return (
    <div className="sve-portrait-players" data-testid="phone-right">
      <PhonePlayer update={update} side={update.view.players[me === 0 ? 1 : 0]} upright />
      <PhonePrompt update={update} center={center} placing={placing !== null} />
      <PhonePlayer update={update} side={update.view.players[me]} upright mirrored />
    </div>
  );
}

/**
 * Under the table: the quick chat (a player at the screen), the log, and the buttons that answer the decision; watching a
 * replay, its playback bar instead.
 */
export function PortraitBottom({
  update,
  seat,
  logOpen,
  onLog,
  onReplays,
}: {
  update: GameUpdate;
  seat: 0 | 1 | null;
  logOpen: boolean;
  onLog: () => void;
  onReplays: () => void;
}) {
  const t = useT();
  const placing = usePlacingName();
  const center = useCenterState(update, placing);
  if (update.watch) {
    return (
      <div className="sve-portrait-watch">
        <WatchBar update={update} onExit={onReplays} />
        <button type="button" className={logOpen ? "sve-tab-active" : undefined} onClick={onLog} aria-pressed={logOpen} data-testid="phone-log">
          {t("tab.log")}
        </button>
      </div>
    );
  }
  return (
    <div className="sve-portrait-bottom" data-testid="phone-bottom">
      {seat !== null ? <QuickChat update={update} /> : null}
      {seat !== null ? <HandOrderButton update={update} seat={seat} short /> : null}
      <button type="button" className={`sve-portrait-log${logOpen ? " sve-tab-active" : ""}`} onClick={onLog} aria-pressed={logOpen} data-testid="phone-log">
        {t("tab.log")}
      </button>
      <PhoneActions center={center} />
    </div>
  );
}
