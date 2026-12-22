// The deck builder on a phone (app/compact.ts useBuilderLayout), the deck and the card pool both in sight. Held upright: the
// deck above, each card a small picture with its copies, and the pool below, with a grip between them; a tap on a card of
// the pool adds it, a tap on one of the deck takes a copy out (and can be undone). Held sideways: the pool on the left, the
// deck as a list on the right, with one copy more or fewer in both. A long press on a card (a right click with a mouse)
// reads it (PhoneDetails.tsx). Everything there is to set about the deck is in the menu behind its name; its leader has a
// button of its own.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cardName } from "../../app/catalog";
import { getSettings, useSettings } from "../../app/settings";
import type { CatalogCard } from "../../engine/protocol";
import type { FocusCard } from "../../game/focus";
import { installLongPress } from "../../game/long-press";
import { useT } from "../../i18n";
import { BuilderDialogs } from "../BuilderDialogs";
import { printingToTake, sectionOf, type DeckSection } from "../model";
import { deckCardOf, type Builder } from "../useDeckBuilder";
import { DeckGrip, deckHeight } from "./DeckGrip";
import { useKeyboardFor } from "./keyboard";
import { keepInSight } from "./layout";
import { PhoneBar } from "./PhoneBar";
import { DeckHead, DeckList, DeckTiles, MainStats } from "./PhoneDeck";
import { PhoneDeckMenu, SaveAsWindow } from "./PhoneDeckMenu";
import { PhoneDetails } from "./PhoneDetails";
import { FilterPanel, FilterRow } from "./PhoneFilters";
import { PhonePool } from "./PhonePool";

/** How long a note stays (ms): longer when it can be undone. */
const NOTE_MS = 2600;
const UNDO_MS = 4500;

interface Note {
  text: string;
  undo?: () => void;
}

/** A function that stays the same from render to render while it does what the last one given does (for the pool's tiles). */
function useStable<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args: A) => latest.current(...args), []);
}

/** A card just added, in the pool and in the deck. */
function pulse(element: Element | null | undefined): void {
  if (!element || !getSettings().animations) return;
  element.animate([{}, { transform: "scale(1.07)", filter: "brightness(1.35)", offset: 0.4 }, {}], { duration: 320, easing: "ease-out" });
}

const inList = (list: Element | null, printing: string) => list?.querySelector(`[data-printing="${CSS.escape(printing)}"]`);

export function PhoneBuilder({ builder, upright }: { builder: Builder; upright: boolean }) {
  const t = useT();
  const { cardLang, builderDeckHeight, animations } = useSettings();
  const { catalog, deck, defOf, message, allPrintings, saveAs, choosingLeader } = builder;
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<DeckSection>("main");
  const [panel, setPanel] = useState<"filters" | "deck" | null>(null);
  // The card read, not the last one touched (game/focus.ts): scrolling the pool under it touches others.
  const [reading, setReading] = useState<FocusCard | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  // While the pool is searched with the on-screen keyboard up, the deck gives it its room (held upright: builder-phone.css).
  const keyboard = useKeyboardFor(".sve-pb-search");

  // ----- Reading a card -----
  const pressed = useRef<Element | null>(null);
  const read = (card: FocusCard, from: Element | null = null) => {
    // The on-screen keyboard makes room for the card.
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches("input, textarea")) document.activeElement.blur();
    pressed.current = from;
    setNote(null);
    setReading(card);
  };
  const readPrinting = (printing: string, from: Element | null = null) => {
    const card = defOf(printing);
    if (card) read({ def: card.id, printing }, from);
  };
  const readPressed = useStable((element: HTMLElement) => {
    const printing = element.dataset.printing ?? element.querySelector<HTMLElement>("[data-printing]")?.dataset.printing;
    if (printing) readPrinting(printing, element.closest(".sve-pb-tile, .sve-pb-row"));
  });
  const closeCard = () => setReading(null);
  useEffect(() => (root.current ? installLongPress(root.current, readPressed) : undefined), [readPressed]);
  // The card pressed stays in sight in the list, which has less room now.
  useLayoutEffect(() => {
    if (reading) keepInSight(pressed.current);
    pressed.current = null;
  }, [reading]);
  // A leader read in the window of the leaders: not any more once it is closed.
  useEffect(() => setReading(null), [choosingLeader]);
  const readCard = reading ? deckCardOf(catalog, reading) : null;

  // ----- One copy more or fewer -----
  const [added, setAdded] = useState<{ printing: string } | null>(null);
  const add = useStable((card: CatalogCard, printing: string) => {
    builder.addSorted(card, printing);
    setSection(sectionOf(card));
    setAdded({ printing });
    setNote(null);
  });
  // It shows in the deck: in the section it went to, wherever its place there is.
  useLayoutEffect(() => {
    const item = added ? inList(list.current, added.printing) : null;
    keepInSight(item);
    pulse(item);
  }, [added]);
  /** `tell`: with a note that can undo it (a tap on a card, or a card that goes from the list with its last copy). */
  const take = (from: DeckSection, printing: string, tell: boolean) => {
    const at = Object.keys(deck[from]).indexOf(printing);
    builder.remove(from, printing);
    if (!tell) return;
    const undo = () => {
      builder.putBack(from, printing, at);
      setSection(from);
      setNote(null);
    };
    setNote({ text: t("builder.removedOne", { name: cardName(defOf(printing), cardLang, printing) }), undo });
  };
  /** A copy of the card fewer, as the pool and the card being read take it: this printing, or else another. */
  const takeCard = useStable((card: CatalogCard, printing: string) => {
    const from = sectionOf(card);
    const taken = printingToTake(deck, from, card.printings, printing);
    if (taken) take(from, taken, false);
  });
  const tapPool = useStable((card: CatalogCard, printing: string, tile: HTMLElement) => {
    if (reading) return read({ def: card.id, printing }, tile);
    add(card, printing);
    pulse(tile.querySelector(".sve-card"));
  });
  const tapDeck = (printing: string) => (reading ? readPrinting(printing) : take(section, printing, true));

  // ----- What just happened -----
  const told = useRef(message);
  useEffect(() => {
    if (message && message !== told.current) setNote({ text: message.text });
    told.current = message;
  }, [message]);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), note.undo ? UNDO_MS : NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [note]);

  // Escape (a small window on a computer) closes what lies over the builder; a window over that has its own.
  const escape = useStable((e: KeyboardEvent) => {
    if (e.key !== "Escape" || document.querySelector(".sve-modal-backdrop")) return;
    if (panel) setPanel(null);
    else closeCard();
  });
  useEffect(() => {
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [escape]);

  // Another deck can be opened there: a card taken out of this one isn't to be put back into that.
  const openMenu = () => {
    setNote(null);
    setPanel("deck");
  };
  const deckReading = reading?.printing ?? readCard?.printing ?? null;
  return (
    // data-loading: the first load is still on its way (the deck shown is only the placeholder).
    <div
      className="sve-builder sve-builder-phone"
      data-phone={upright ? "portrait" : "landscape"}
      data-loading={builder.loading ? "" : undefined}
      data-reading={reading ? "" : undefined}
      data-searching={keyboard ? "" : undefined}
      data-still={animations ? undefined : ""}
      style={{ "--sve-pb-deck": deckHeight(builderDeckHeight) } as CSSProperties}
      ref={root}
      onContextMenu={(e) => {
        const card = (e.target as Element).closest<HTMLElement>("[data-printing]");
        if (card && (e.nativeEvent as PointerEvent).pointerType !== "touch") readPressed(card);
      }}
    >
      <PhoneBar builder={builder} upright={upright} onMenu={openMenu} />
      <DeckHead builder={builder} section={section} onSection={setSection} stats={upright} />
      {upright ? (
        <DeckTiles builder={builder} section={section} list={list} reading={deckReading} onTap={tapDeck} />
      ) : (
        <DeckList
          builder={builder}
          section={section}
          list={list}
          reading={deckReading}
          onRead={readPrinting}
          onAdd={(printing) => {
            const card = defOf(printing);
            if (card) builder.add(card, printing);
          }}
          onTake={(printing) => take(section, printing, deck[section][printing] === 1)}
        />
      )}
      {upright ? (
        <DeckGrip root={root} deck={list} />
      ) : (
        <div className="sve-pb-foot">
          <MainStats builder={builder} />
        </div>
      )}
      <FilterRow builder={builder} upright={upright} onPanel={() => setPanel("filters")} />
      <PhonePool builder={builder} upright={upright} reading={readCard ? (allPrintings ? readCard.printing : (readCard.card.printings[0] ?? readCard.card.id)) : null} onTap={tapPool} onAdd={add} onTake={takeCard} />
      {note ? (
        <div className="sve-pb-note" role="status" data-testid="builder-note">
          <span>{note.text}</span>
          {note.undo ? (
            <button type="button" onClick={note.undo} data-testid="builder-undo">
              {t("builder.undo")}
            </button>
          ) : null}
        </div>
      ) : null}
      {reading ? (
        <PhoneDetails builder={builder} shown={reading} upright={upright} over={choosingLeader !== null} onCard={read} onAdd={({ card, printing }) => add(card, printing)} onTake={({ card, printing }) => takeCard(card, printing)} onClose={closeCard} />
      ) : null}
      {panel === "filters" ? <FilterPanel builder={builder} upright={upright} onClose={() => setPanel(null)} /> : null}
      {panel === "deck" ? <PhoneDeckMenu builder={builder} upright={upright} onClose={() => setPanel(null)} /> : null}
      {saveAs !== null ? <SaveAsWindow builder={builder} /> : null}
      <BuilderDialogs builder={builder} phone />
    </div>
  );
}
