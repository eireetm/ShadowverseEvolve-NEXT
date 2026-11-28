// Ending one's main phase when the person asked to be asked first (Settings.confirmEndMain, the debug tab; against mis-taps):
// the table's "End main phase" opens this small window, "End the main phase?" — "Yes" ends it, "No", a click beside it, Esc
// or the phone's back button go back to the main phase. It goes with the decision it was opened for (game/interaction.ts).
import { useEffect } from "react";
import { useBack } from "../../app/back";
import type { GameUpdate } from "../../engine/protocol";
import { useT } from "../../i18n";
import { sendAnswer, setEndingMain, useInteraction } from "../interaction";

export function EndMainConfirm({ update }: { update: GameUpdate }) {
  const t = useT();
  const asking = useInteraction((s) => s.endingMain);
  const sent = useInteraction((s) => s.sent);
  const open = asking && update.decision?.decision.type === "mainPhase";
  const back = () => setEndingMain(false);
  useBack(open, back);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  const end = () => {
    setEndingMain(false);
    sendAnswer(update, { type: "mainPhase", action: { type: "endMainPhase" } });
  };
  return (
    <div className="sve-modal-backdrop sve-end-main-backdrop" onClick={back}>
      <div className="sve-modal sve-end-main" role="dialog" onClick={(e) => e.stopPropagation()} data-testid="end-main-confirm">
        <p className="sve-end-main-text">{t("game.endMainConfirm")}</p>
        <div className="sve-modal-actions">
          <button type="button" className="sve-primary" disabled={sent} onClick={end} data-testid="end-main-yes">
            {t("decision.yes")}
          </button>
          <button type="button" onClick={back} data-testid="end-main-no">
            {t("decision.no")}
          </button>
        </div>
      </div>
    </div>
  );
}
