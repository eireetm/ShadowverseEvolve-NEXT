// Stage 5: the deck builder. Left: the card under the pointer. Middle: the deck files and the leader above the deck (main
// deck and evolve deck). Right, as in YGOPro: the filters above the card pool they let through (no leaders, no tokens).
// Click a card of the pool or drag it into the deck to add it (it goes into the right section); right-click a card of the
// deck or drag it back onto the right column to remove it (dropped anywhere else, it stays, as in YGOPro). "All versions"
// lists every printing (alternate arts) of a card: the same card for the rules (CR 2.1.1; the engine counts copies by
// name, 6.1.1.4), only the picture differs. Between the files and the leader: the format and its restriction list
// (formats/); cards go in freely, and a deck that doesn't meet them is only told so when it is saved or the builder is left.
// Cross Craft decks have two leaders (CR Appendix B-2 6.1.1.1). What it does is in useDeckBuilder.ts; a small screen (a
// phone) has a layout of its own (phone/PhoneBuilder.tsx).
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { useBuilderLayout, useTouch } from "../app/compact";
import { updateSettings } from "../app/settings";
import { useApp } from "../app/store";
import { useElementWidth } from "../app/useElementWidth";
import type { CatalogCard } from "../engine/protocol";
import { FormatPicker } from "../formats/FormatPicker";
import { CardDetails } from "../game/card/CardDetails";
import { CardTile } from "../game/card/CardTile";
import { useFocusSelect } from "../game/focus";
import { installLongPress } from "../game/long-press";
import { useT } from "../i18n";
import { BuilderDialogs } from "./BuilderDialogs";
import { DeckStats } from "./DeckStats";
import { ABILITIES, CLASSES, COSTS, TYPES, type AbilityTag, type PoolFilters, type TypeFilter } from "./filters";
import type { DeckFile } from "./format";
import { copiesOf, copiesOfDefinition, printingToTake, sectionOf, type DeckSection } from "./model";
import { PhoneBuilder } from "./phone/PhoneBuilder";
import { PoolCount } from "./PoolCount";
import { deckCardOf, useDeckBuilder, usePoolPages, type Builder, type DeckBuilderProps } from "./useDeckBuilder";

const POOL_DATA = "application/x-sve-pool";
const DECK_DATA = "application/x-sve-deck";
const DECK_COLUMNS = 10;
const GAP = 6;
/** The deck grid's own frame, inside the deck's width too: .sve-deck-grid's padding (6px) and border (1px) a side. */
const DECK_GRID_FRAME = 2 * (6 + 1);
/** The pool's narrowest card. */
const POOL_CARD = 104;

/** The deck builder in the layout of the screen; the deck being edited stays when the screen turns or changes its size. */
export function DeckBuilder(props: DeckBuilderProps) {
  const builder = useDeckBuilder(props);
  const layout = useBuilderLayout();
  return layout === "wide" ? <WideBuilder builder={builder} /> : <PhoneBuilder builder={builder} upright={layout === "portrait"} />;
}

function WideBuilder({ builder }: { builder: Builder }) {
  const t = useT();
  const { files, file, deck, dirty, loading, message, saveAs, format, allPrintings, filters, stale, results, defOf, add, remove, leaderName, setFilter } = builder;
  const [dropping, setDropping] = useState(false);
  // Fingers (a tablet): a tap adds or removes, a long press only reads; no mouse drag and drop.
  const touch = useTouch();
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    return touch && root ? installLongPress(root) : undefined;
  }, [touch]);

  const deckRef = useRef<HTMLDivElement>(null);
  const { poolRef, sentinel, limit } = usePoolPages(builder);
  const deckWidth = useElementWidth(deckRef);
  const poolWidth = useElementWidth(poolRef, 400);
  const deckCard = Math.max(40, Math.floor((deckWidth - DECK_GRID_FRAME - (DECK_COLUMNS - 1) * GAP) / DECK_COLUMNS));
  const poolColumns = Math.max(2, Math.floor((poolWidth + GAP) / (POOL_CARD + GAP)));
  const poolCard = Math.floor((poolWidth - (poolColumns - 1) * GAP) / poolColumns);

  // Dragging: pool cards into the deck (added), deck cards out of it (removed).
  const startDrag = (e: DragEvent, type: string, data: string) => {
    e.dataTransfer.setData(type, data);
    e.dataTransfer.effectAllowed = type === POOL_DATA ? "copy" : "move";
  };
  const has = (e: DragEvent, type: string) => e.dataTransfer.types.includes(type);
  const dropOnDeck = (e: DragEvent) => {
    setDropping(false);
    if (has(e, DECK_DATA)) {
      e.preventDefault();
      e.stopPropagation(); // moved inside the deck: stays
      return;
    }
    const printing = e.dataTransfer.getData(POOL_DATA);
    const card = printing ? defOf(printing) : undefined;
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    add(card, printing);
  };
  const dropOnPool = (e: DragEvent) => {
    if (!has(e, DECK_DATA)) return;
    e.preventDefault();
    const { section, printing } = JSON.parse(e.dataTransfer.getData(DECK_DATA)) as { section: DeckSection; printing: string };
    remove(section, printing);
  };

  const section = (key: DeckSection, title: string) => {
    const copies = copiesOf(deck, key);
    return (
      <section className="sve-deck-section" data-section={key}>
        <h3>
          {title} <span className="sve-deck-count">{copies.length}</span>
          {key === "main" ? <DeckStats printings={copies} defOf={defOf} /> : null}
        </h3>
        <div className="sve-deck-grid" style={{ "--sve-card-width": `${deckCard}px`, gridTemplateColumns: `repeat(${DECK_COLUMNS}, ${deckCard}px)` } as CSSProperties}>
          {copies.map((printing, i) => {
            const card = defOf(printing);
            return (
              <div
                key={`${printing}:${i}`}
                className="sve-deck-tile"
                data-printing={printing}
                draggable={!touch}
                onDragStart={(e) => startDrag(e, DECK_DATA, JSON.stringify({ section: key, printing }))}
                onClick={touch ? () => remove(key, printing) : undefined}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!touch) remove(key, printing);
                }}
              >
                <CardTile info={{ def: card?.id ?? printing, printing }} />
              </div>
            );
          })}
          {copies.length === 0 ? <div className="sve-deck-empty">{t(touch ? "builder.emptySectionTap" : "builder.emptySection")}</div> : null}
        </div>
      </section>
    );
  };

  return (
    // data-loading: the first load is still on its way (the deck shown is only the placeholder).
    <div className="sve-builder" data-loading={loading ? "" : undefined} ref={rootRef}>
      <aside className="sve-game-left">
        <div className="sve-game-left-top">
          <button type="button" onClick={builder.back} data-testid="builder-back">
            {t("common.back")}
          </button>
          <CopyButtons deck={deck} onAdd={add} onRemove={remove} />
        </div>
        <section className="sve-sidebar-card">
          <CardDetails />
        </section>
      </aside>

      <section className="sve-builder-center">
        <div className="sve-builder-top">
          <div className="sve-builder-row">
            <select className="sve-builder-files" value={file ?? ""} onChange={(e) => e.target.value && builder.openFile(e.target.value)} data-testid="builder-file">
              {file === null ? <option value="">{t("builder.unsavedFile")}</option> : null}
              {files.map((f) => (
                <option key={f.file} value={f.file}>
                  {f.name} ({f.file})
                </option>
              ))}
            </select>
            <input className="sve-builder-name" value={deck.name} onChange={(e) => builder.rename(e.target.value)} aria-label={t("builder.name")} data-testid="builder-name" />
            {dirty ? <span className="sve-unsaved">{t("builder.unsaved")}</span> : null}
            <button type="button" onClick={builder.newDeck}>
              {t("builder.new")}
            </button>
            <button type="button" className="sve-primary" onClick={builder.save} data-testid="builder-save">
              {t("builder.save")}
            </button>
            <button type="button" onClick={builder.askSaveAs}>
              {t("builder.saveAs")}
            </button>
            <button type="button" disabled={!file} onClick={() => void builder.deleteFile()} data-testid="builder-delete">
              {t("builder.delete")}
            </button>
            {message ? <span className="sve-ok">{message.text}</span> : null}
          </div>
          {saveAs !== null ? (
            <div className="sve-builder-row sve-builder-saveas">
              <label className="sve-field">
                <span>{t("builder.fileName")}</span>
                <input value={saveAs} onChange={(e) => builder.setSaveAs(e.target.value)} onKeyDown={(e) => e.key === "Enter" && builder.confirmSaveAs()} autoFocus data-testid="builder-saveas-name" />
              </label>
              <button type="button" className="sve-primary" onClick={builder.confirmSaveAs} data-testid="builder-saveas-ok">
                {t("decision.confirm")}
              </button>
              <button type="button" onClick={() => builder.setSaveAs(null)}>
                {t("builder.cancel")}
              </button>
            </div>
          ) : null}
          <div className="sve-builder-row sve-builder-format">
            <FormatPicker />
          </div>
          <div className="sve-builder-row">
            {format === "crossCraft" ? (
              <>
                <button type="button" className="sve-leader-button" onClick={() => builder.chooseLeader("leader")} data-testid="builder-leader">
                  {t("builder.leaderN", { n: 1, name: leaderName(deck.leader) })}
                </button>
                <button type="button" className="sve-leader-button" onClick={() => builder.chooseLeader("leader2")} data-testid="builder-leader2">
                  {t("builder.leaderN", { n: 2, name: leaderName(deck.leader2) })}
                </button>
              </>
            ) : (
              <button type="button" className="sve-leader-button" onClick={() => builder.chooseLeader("leader")} data-testid="builder-leader">
                {t("builder.leader", { name: leaderName(deck.leader) })}
              </button>
            )}
            <button type="button" onClick={() => builder.sort("type")} data-testid="builder-sort-type">
              {t("builder.sortByType")}
            </button>
            <button type="button" onClick={() => builder.sort("cost")} data-testid="builder-sort-cost">
              {t("builder.sortByCost")}
            </button>
            <button type="button" onClick={builder.clear}>
              {t("builder.clear")}
            </button>
            <button type="button" onClick={builder.editText}>
              {t("builder.textEditor")}
            </button>
            <button type="button" onClick={() => builder.setCodeOpen(true)} data-testid="builder-deck-code">
              {t("builder.deckCode")}
            </button>
            <span className="sve-hint">{t(touch ? "builder.removeHintTouch" : "builder.removeHint")}</span>
          </div>
        </div>
        <div
          ref={deckRef}
          className={`sve-builder-deck${dropping ? " sve-drop-ok" : ""}`}
          onDragOver={(e) => {
            if (has(e, POOL_DATA) || has(e, DECK_DATA)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = has(e, POOL_DATA) ? "copy" : "move";
              if (has(e, POOL_DATA)) setDropping(true);
            }
          }}
          // Only when the pointer leaves the deck, not when it moves onto one of its tiles (their dragleave bubbles up here).
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={dropOnDeck}
          data-testid="builder-deck"
        >
          {section("main", t("builder.main"))}
          {section("evolve", t("builder.evolve"))}
        </div>
      </section>

      <aside className="sve-builder-pool" onDragOver={(e) => has(e, DECK_DATA) && e.preventDefault()} onDrop={dropOnPool}>
        <div className="sve-builder-filters">
          <input
            className="sve-builder-search"
            placeholder={t("builder.search")}
            value={filters.text}
            onChange={(e) => setFilter("text", e.target.value)}
            data-testid="builder-search"
          />
          <div className="sve-builder-filter-grid">
            <select value={filters.class} onChange={(e) => setFilter("class", e.target.value)} aria-label={t("builder.class")}>
              <option value="any">{t("builder.anyClass")}</option>
              {CLASSES.map((c) => (
                <option key={c} value={c}>
                  {t(`class.${c}` as const)}
                </option>
              ))}
            </select>
            <select value={filters.type} onChange={(e) => setFilter("type", e.target.value as TypeFilter)} aria-label={t("builder.type")} data-testid="builder-type">
              <option value="any">{t("builder.anyType")}</option>
              {TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`builder.type.${type}` as const)}
                </option>
              ))}
            </select>
            <select value={filters.cost} onChange={(e) => setFilter("cost", e.target.value)} aria-label={t("builder.cost")}>
              <option value="any">{t("builder.anyCost")}</option>
              {COSTS.map((c) => (
                <option key={c} value={c}>
                  {c === "10" ? t("builder.cost10") : t("builder.costN", { n: c })}
                </option>
              ))}
            </select>
            <select value={filters.set} onChange={(e) => setFilter("set", e.target.value)} aria-label={t("builder.set")}>
              <option value="any">{t("builder.anySet")}</option>
              {builder.sets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select value={filters.universe} onChange={(e) => setFilter("universe", e.target.value)} aria-label={t("builder.universe")}>
              <option value="any">{t("builder.anyUniverse")}</option>
              <option value="none">{t("builder.noUniverse")}</option>
              {builder.universes.map((u) => (
                <option key={u} value={u}>
                  {t(`universe.${u}` as const)}
                </option>
              ))}
            </select>
            <input list="sve-traits" placeholder={t("builder.trait")} value={filters.trait} onChange={(e) => setFilter("trait", e.target.value)} aria-label={t("builder.trait")} />
            <select value={filters.ability} onChange={(e) => setFilter("ability", e.target.value as "any" | AbilityTag)} aria-label={t("builder.ability")} data-testid="builder-ability">
              <option value="any">{t("builder.anyAbility")}</option>
              {ABILITIES.map((a) => (
                <option key={a} value={a}>
                  {t(`abilityTag.${a}` as const)}
                </option>
              ))}
            </select>
            <datalist id="sve-traits">
              {builder.traits.map((trait) => (
                <option key={trait} value={trait} />
              ))}
            </datalist>
            <select value={filters.sort} onChange={(e) => setFilter("sort", e.target.value as PoolFilters["sort"])} aria-label={t("builder.sortBy")}>
              <option value="number">{t("builder.sortBy.number")}</option>
              <option value="cost">{t("builder.sortBy.cost")}</option>
              <option value="name">{t("builder.sortBy.name")}</option>
            </select>
            <button type="button" onClick={builder.clearFilters}>
              {t("builder.clearFilters")}
            </button>
            <label className="sve-check sve-builder-all-printings" title={t("builder.allPrintingsHelp")}>
              <input type="checkbox" checked={allPrintings} onChange={(e) => updateSettings({ builderAllPrintings: e.target.checked })} data-testid="builder-all-printings" />
              {t("builder.allPrintings")}
            </label>
          </div>
          <header className="sve-builder-pool-header">
            <strong>{t(allPrintings ? "builder.resultsPrintings" : "builder.results", { n: results.length })}</strong>
            <span className="sve-hint">{t(touch ? "builder.addHintTouch" : "builder.addHint")}</span>
          </header>
        </div>
        {/* data-stale: the pool still shows the previous filters. */}
        <div
          ref={poolRef}
          className="sve-builder-pool-grid"
          style={{ "--sve-card-width": `${poolCard}px`, gridTemplateColumns: `repeat(${poolColumns}, ${poolCard}px)` } as CSSProperties}
          data-stale={stale ? "" : undefined}
          data-testid="builder-pool"
        >
          {results.slice(0, limit).map(({ card, printing }) => {
            // Copies of the card (any printing; the limit counts them together) and, listing printings, of this one.
            const total = copiesOfDefinition(deck, card.printings);
            const own = copiesOfDefinition(deck, [printing]);
            const alt = printing !== card.printings[0];
            return (
              <div
                key={printing}
                className="sve-pool-tile"
                draggable={!touch}
                onDragStart={(e) => startDrag(e, POOL_DATA, printing)}
                onClick={() => add(card, printing)}
                data-printing={printing}
              >
                <CardTile info={{ def: card.id, printing }} />
                {total > 0 ? <PoolCount own={allPrintings ? own : total} total={total} /> : null}
                {allPrintings && card.printings.length > 1 ? <span className={`sve-printing-label${alt ? " sve-alt" : ""}`}>{printing}</span> : null}
              </div>
            );
          })}
          <div ref={sentinel} className="sve-pool-sentinel" />
        </div>
      </aside>

      <BuilderDialogs builder={builder} />
    </div>
  );
}

/**
 * The card the panel shows, one copy more or fewer in the deck (beside "back": for reading a card before adding it, and for
 * players who'd rather press than click tiles). It goes where clicking it in the pool puts it: its section, this printing.
 * One fewer takes this printing out, or else another printing of the card. A card that can't be in a deck has none.
 */
function CopyButtons({ deck, onAdd, onRemove }: { deck: DeckFile; onAdd: (card: CatalogCard, printing: string) => void; onRemove: (section: DeckSection, printing: string) => void }) {
  const t = useT();
  const catalog = useApp((s) => s.catalog);
  const shown = useFocusSelect((f) => f.shown);
  const entry = catalog && shown ? deckCardOf(catalog, shown) : null;
  if (!entry) return null;
  const { card, printing } = entry;
  const section = sectionOf(card);
  const count = copiesOfDefinition(deck, card.printings);
  const taken = printingToTake(deck, section, card.printings, printing);
  return (
    <span className="sve-copy-buttons" data-testid="builder-copies" data-count={count}>
      <button type="button" disabled={taken === undefined} onClick={() => taken && onRemove(section, taken)} title={t("builder.removeOne")} data-testid="builder-minus">
        −1
      </button>
      <span className="sve-copy-count" title={t("builder.inDeck", { n: count })}>
        {count}
      </span>
      <button type="button" onClick={() => onAdd(card, printing)} title={t("builder.addOne")} data-testid="builder-plus">
        +1
      </button>
    </span>
  );
}
