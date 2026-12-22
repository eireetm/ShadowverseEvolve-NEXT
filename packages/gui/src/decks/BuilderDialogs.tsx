// The deck builder's windows, over both of its layouts: the leader's choice, the deck code, and what the deck doesn't meet in
// its format, told after saving or before leaving.
import { useSettings } from "../app/settings";
import { ProblemsDialog } from "../formats/FormatPicker";
import { useT } from "../i18n";
import { DeckCodeDialog } from "./DeckCodeDialog";
import { LeaderPicker } from "./LeaderPicker";
import type { Builder } from "./useDeckBuilder";

export function BuilderDialogs({ builder, phone = false }: { builder: Builder; phone?: boolean }) {
  const t = useT();
  const { cardLang } = useSettings();
  const { catalog, deck, choosingLeader, chooseLeader, pickLeader, codeOpen, setCodeOpen, importDeck, told, setTold, format } = builder;
  return (
    <>
      {choosingLeader ? <LeaderPicker current={deck[choosingLeader] ?? null} phone={phone} onPick={pickLeader} onClose={() => chooseLeader(null)} /> : null}
      {codeOpen ? <DeckCodeDialog deck={deck} catalog={catalog} onImport={importDeck} onClose={() => setCodeOpen(false)} /> : null}
      {told ? (
        <ProblemsDialog title={t("builder.problemsTitle", { format: t(`format.${format}`) })} problems={told.problems} ctx={{ catalog, lang: cardLang, t }}>
          {told.then ? (
            <>
              <button type="button" onClick={() => setTold(null)} data-testid="format-problems-stay">
                {t("builder.keepEditing")}
              </button>
              <button
                type="button"
                className="sve-primary"
                onClick={() => {
                  const go = told.then!;
                  setTold(null);
                  go();
                }}
                data-testid="format-problems-leave"
              >
                {t("builder.leave")}
              </button>
            </>
          ) : (
            <>
              <span className="sve-note">{t("builder.problemsSaved")}</span>
              <button type="button" className="sve-primary" onClick={() => setTold(null)} data-testid="format-problems-ok">
                {t("builder.ok")}
              </button>
            </>
          )}
        </ProblemsDialog>
      ) : null}
    </>
  );
}
