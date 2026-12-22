// The menu of the deck being edited, on a phone ("…" or its name): its name, the format and restriction list, putting it in
// order, its code, and the deck files.
import type { ReactNode } from "react";
import { FORMATS } from "../../formats/formats";
import { ListSelect, setFormat } from "../../formats/FormatPicker";
import { useBack } from "../../app/back";
import { useT } from "../../i18n";
import type { Builder } from "../useDeckBuilder";
import { Icon, type IconName } from "./icons";
import { Sheet } from "./Sheet";

export function PhoneDeckMenu({ builder, upright, onClose }: { builder: Builder; upright: boolean; onClose: () => void }) {
  const t = useT();
  const { deck, file, files, format } = builder;
  /** The menu goes, then what was chosen happens (where it asks first, over the deck it is about). */
  const then = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet title={t("builder.menu")} upright={upright} onClose={onClose} testId="builder-deck-menu">
      <div className="sve-pb-fields">
        <label>
          <span>{t("builder.name")}</span>
          <input
            value={deck.name}
            onChange={(e) => builder.rename(e.target.value)}
            enterKeyHint="done"
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()}
            data-testid="builder-name"
          />
        </label>
      </div>
      <div className="sve-pb-group" role="group" aria-label={t("format.title")} data-testid="format-select">
        <h3>{t("format.title")}</h3>
        <div className="sve-pb-wrap">
          {FORMATS.map((id) => (
            <button key={id} type="button" className="sve-pb-chip" aria-pressed={id === format} onClick={() => setFormat(id)} data-option={id}>
              {t(`format.${id}`)}
            </button>
          ))}
        </div>
      </div>
      {format === "unlimited" ? null : (
        <div className="sve-pb-fields">
          <label>
            <span>{t("format.list")}</span>
            <ListSelect />
          </label>
        </div>
      )}
      <div className="sve-pb-group">
        <h3>{t("builder.arrange")}</h3>
        <div className="sve-pb-actions">
          <Action icon="cost" onClick={then(() => builder.sort("cost"))} testId="builder-sort-cost">
            {t("builder.sortByCost")}
          </Action>
          <Action icon="type" onClick={then(() => builder.sort("type"))} testId="builder-sort-type">
            {t("builder.sortByType")}
          </Action>
          <Action icon="text" onClick={then(builder.editText)} testId="builder-text">
            {t("builder.textEditor")}
          </Action>
          <Action icon="empty" onClick={then(builder.clear)} danger testId="builder-clear">
            {t("builder.clear")}
          </Action>
        </div>
      </div>
      <div className="sve-pb-group">
        <h3>
          {t("builder.deckFile")} <span>{file ?? t("builder.unsavedFile")}</span>
        </h3>
        <div className="sve-pb-actions">
          {/* The phone's own list opens over the button (a list of any length, as the other lists here). */}
          <label className="sve-pb-action">
            <Icon name="open" />
            {t("builder.openOther")}
            <select value={file ?? ""} onChange={({ target: { value } }) => value && then(() => builder.openFile(value))()} aria-label={t("builder.openOther")} data-testid="builder-file">
              {file === null ? <option value="">{t("builder.unsavedFile")}</option> : null}
              {files.map((f) => (
                <option key={f.file} value={f.file}>
                  {f.name} ({f.file})
                </option>
              ))}
            </select>
          </label>
          <Action icon="add" onClick={then(builder.newDeck)} testId="builder-new">
            {t("builder.new")}
          </Action>
          <Action icon="copy" onClick={then(builder.askSaveAs)} testId="builder-saveas">
            {t("builder.saveAs")}
          </Action>
          <Action icon="code" onClick={then(() => builder.setCodeOpen(true))} testId="builder-deck-code">
            {t("builder.deckCode")}
          </Action>
          <Action icon="trash" onClick={then(() => void builder.deleteFile())} danger disabled={!file} testId="builder-delete">
            {t("builder.delete")}
          </Action>
        </div>
      </div>
    </Sheet>
  );
}

function Action({ icon, onClick, danger = false, disabled = false, testId, children }: { icon: IconName; onClick: () => void; danger?: boolean; disabled?: boolean; testId: string; children: ReactNode }) {
  return (
    <button type="button" className={`sve-pb-action${danger ? " sve-pb-danger" : ""}`} onClick={onClick} disabled={disabled} data-testid={testId}>
      <Icon name={icon} />
      {children}
    </button>
  );
}

/** The deck file's name, asked for by "Save as" and the first save of a new deck. */
export function SaveAsWindow({ builder }: { builder: Builder }) {
  const t = useT();
  const close = () => builder.setSaveAs(null);
  useBack(true, close);
  return (
    <div className="sve-modal-backdrop">
      <form
        className="sve-modal sve-pb-saveas"
        role="dialog"
        aria-label={t("builder.fileName")}
        onSubmit={(e) => {
          e.preventDefault();
          builder.confirmSaveAs();
        }}
        data-testid="builder-saveas-window"
      >
        <label>
          <span>{t("builder.fileName")}</span>
          <input value={builder.saveAs ?? ""} onChange={(e) => builder.setSaveAs(e.target.value)} enterKeyHint="done" autoFocus data-testid="builder-saveas-name" />
        </label>
        <div className="sve-modal-actions">
          <button type="button" onClick={close}>
            {t("builder.cancel")}
          </button>
          <button type="submit" className="sve-primary" data-testid="builder-saveas-ok">
            {t("decision.confirm")}
          </button>
        </div>
      </form>
    </div>
  );
}
