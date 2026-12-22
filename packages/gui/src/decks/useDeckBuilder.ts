// The deck builder's state and what its buttons do, the same for its two layouts: the wide one (DeckBuilder.tsx) and a
// phone's (phone/PhoneBuilder.tsx). The deck files, the deck being edited, the format and its restriction list, the card
// pool's filters and the windows (dialogs: BuilderDialogs.tsx).
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useBack } from "../app/back";
import { cardName, type Catalog } from "../app/catalog";
import { errorText } from "../app/errors";
import { updateSettings, useSettings } from "../app/settings";
import { reportError, useApp } from "../app/store";
import { traitName } from "../app/traits";
import type { CatalogCard } from "../engine/protocol";
import { checkDeck, useFormat } from "../formats/check";
import type { FormatProblem } from "../formats/formats";
import type { FocusCard } from "../game/focus";
import { hostApi, type DeckFileEntry } from "../host/api";
import { useT } from "../i18n";
import { NO_FILTERS, poolEntries, setsOf, traitsOf, type PoolFilters } from "./filters";
import { cardCount, emptyDeck, type DeckFile } from "./format";
import { addCard, addInOrder, clearDeck, fileNameFor, isDeckCard, putCardBack, removeCard, sectionOf, sortDeck, type DeckOrder, type DeckSection } from "./model";

export interface DeckBuilderProps {
  onBack: () => void;
  /** The text editor for a deck file (the builder's "edit as text"). */
  onTextEditor: (file: string | null) => void;
  /** Open this deck file first (from the game setup), else the one edited last. */
  initialFile?: string | null;
}

/** The deck's leader; in Cross Craft, its two (CR Appendix B-2 6.1.1.1). */
export type LeaderSlot = "leader" | "leader2";

/** A tile of the pool: the card and the printing it shows. */
export interface PoolResult {
  card: CatalogCard;
  printing: string;
}

/** What one copy more of the card being read adds: the card and this printing of it, or else its first; null: no deck has it (a leader, a token). */
export function deckCardOf(catalog: Catalog, shown: FocusCard): PoolResult | null {
  const card = shown.back ? undefined : ((shown.printing ? catalog.printing(shown.printing) : undefined) ?? catalog.def(shown.def));
  if (!card || !isDeckCard(card)) return null;
  return { card, printing: shown.printing && card.printings.includes(shown.printing) ? shown.printing : (card.printings[0] ?? card.id) };
}

/** The pool is shown a page at a time, as its list scrolls. */
const POOL_PAGE = 72;

export type Builder = ReturnType<typeof useDeckBuilder>;

export function useDeckBuilder({ onBack, onTextEditor, initialFile }: DeckBuilderProps) {
  const t = useT();
  const catalog = useApp((s) => s.catalog)!;
  const settings = useSettings();
  const { cardLang, builderAllPrintings: allPrintings } = settings;
  const [files, setFiles] = useState<DeckFileEntry[]>([]);
  const [file, setFile] = useState<string | null>(null);
  const [deck, setDeck] = useState<DeckFile>(() => emptyDeck(t("builder.newName")));
  const [saved, setSaved] = useState<string>(() => JSON.stringify(emptyDeck(t("builder.newName"))));
  // The first load, until it has settled (loaded or not): the list of deck files, then the deck the builder opens with
  // (`file`; null: none). Until then `deck` is only the empty placeholder.
  const [opening, setOpening] = useState<{ file: string | null } | null>(() => ({ file: initialFile ?? settings.builderDeck }));
  const [saveAs, setSaveAs] = useState<string | null>(null);
  // What just happened (saved, deleted, imported): a new object each time, so the same words twice are told twice.
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [filters, setFilters] = useState<PoolFilters>(NO_FILTERS);
  const [choosingLeader, setChoosingLeader] = useState<LeaderSlot | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const { format, list } = useFormat();
  // The deck's problems in the format, told after saving or before leaving (`then`: leave anyway).
  const [told, setTold] = useState<{ problems: FormatProblem[]; then: (() => void) | null } | null>(null);
  const dirty = JSON.stringify(deck) !== saved;

  const refresh = async (): Promise<DeckFileEntry[]> => {
    try {
      const list = await hostApi.listDecks();
      setFiles(list);
      return list;
    } catch (err) {
      reportError(String(err));
      return [];
    }
  };

  // How often a deck to show was asked for (a file, a new one, an imported one): a file that comes once another was asked
  // for is not put over it, nor over what was done to it since.
  const asked = useRef(0);
  const load = (name: string) => {
    const mine = ++asked.current;
    return hostApi.loadDeck(name).then(
      (loaded) => {
        if (asked.current !== mine) return;
        setFile(name);
        setDeck(loaded);
        setSaved(JSON.stringify(loaded));
        setSaveAs(null);
        setMessage(null);
        updateSettings({ builderDeck: name });
      },
      (err: unknown) => reportError(`${name}: ${errorText(err, t)}`),
    );
  };

  useEffect(() => {
    const first = opening?.file;
    const before = asked.current;
    let left = false;
    // Loaded or not (`refresh` and `load` report what went wrong), the first load settles.
    void refresh()
      .then((list) => (!left && asked.current === before && first && list.some((d) => d.file === first) ? load(first) : undefined))
      .finally(() => {
        if (!left) setOpening(null);
      });
    // Once, when the builder opens (the dev server's React, StrictMode, runs it twice: the first of them loads nothing).
    return () => {
      left = true;
    };
  }, []);

  // The card pool: filtered and sorted.
  const poolCards = useMemo(() => catalog.cards, [catalog]);
  const sets = useMemo(() => setsOf(poolCards.filter((c) => c.type !== "leader")), [poolCards]);
  // Trait suggestions in the card language (the filter matches any language).
  const traits = useMemo(() => [...new Set(traitsOf(poolCards).map((trait) => traitName(trait, cardLang)))].sort((a, b) => a.localeCompare(b)), [poolCards, cardLang]);
  const universes = useMemo(() => [...new Set(poolCards.flatMap((c) => (c.universe ? [c.universe] : [])))], [poolCards]);
  // Typing stays smooth: the pool follows the filters a moment later.
  const deferredFilters = useDeferredValue(filters);
  const results = useMemo(
    () => poolEntries(poolCards, deferredFilters, allPrintings, (c) => cardName(c as CatalogCard, cardLang)) as PoolResult[],
    [poolCards, deferredFilters, allPrintings, cardLang],
  );

  const setFilter = <K extends keyof PoolFilters>(key: K, value: PoolFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const defOf = useCallback((printing: string) => catalog.printing(printing), [catalog]);
  const add = useCallback((card: CatalogCard, printing = card.printings[0] ?? card.id) => setDeck((d) => addCard(d, sectionOf(card), printing)), []);
  /** As `add`, but a deck kept in cost or type order stays in it (model.ts). */
  const addSorted = useCallback((card: CatalogCard, printing: string) => setDeck((d) => addInOrder(d, sectionOf(card), printing, defOf)), [defOf]);
  const remove = useCallback((section: DeckSection, printing: string) => setDeck((d) => removeCard(d, section, printing)), []);
  /** Undo a removal: the copy goes back, a card whose last copy it was to where it stood. */
  const putBack = useCallback((section: DeckSection, printing: string, at: number) => setDeck((d) => putCardBack(d, section, printing, at)), []);
  const rename = (name: string) => setDeck((d) => ({ ...d, name }));
  const sort = (by: DeckOrder) => setDeck((d) => sortDeck(d, defOf, by));
  const clear = () => {
    if (cardCount(deck.main) + cardCount(deck.evolve) === 0 || window.confirm(t("builder.confirmClear"))) setDeck(clearDeck);
  };
  const pickLeader = (printing: string | null) => {
    if (!choosingLeader) return;
    setDeck((d) => {
      const next = { ...d };
      if (printing) next[choosingLeader] = printing;
      else delete next[choosingLeader];
      return next;
    });
    setChoosingLeader(null);
  };
  const leaderName = (printing: string | undefined) => {
    const card = printing ? defOf(printing) : undefined;
    return card ? cardName(card, cardLang) : t("builder.noLeader");
  };

  const discardChanges = () => !dirty || window.confirm(t("builder.confirmDiscard"));
  const newDeck = () => {
    if (!discardChanges()) return;
    const fresh = emptyDeck(t("builder.newName"));
    asked.current++;
    setFile(null);
    setDeck(fresh);
    setSaved(JSON.stringify(fresh));
    setMessage(null);
  };
  /** Another deck file, unless the person keeps the deck being edited (unsaved changes). */
  const openFile = (name: string) => {
    if (discardChanges()) void load(name);
  };
  /** A deck from a deck code (DeckCodeDialog), as a new deck not saved yet; false: the person kept their unsaved changes. */
  const importDeck = (imported: DeckFile): boolean => {
    if (!discardChanges()) return false;
    asked.current++;
    setFile(null);
    setDeck(imported);
    setSaved(JSON.stringify(emptyDeck(t("builder.newName"))));
    setSaveAs(null);
    setMessage({ text: t("deckCode.imported", { name: imported.name }) });
    return true;
  };
  /** The deck's problems in the chosen format (none in unlimited: anything goes). */
  const problems = async (): Promise<FormatProblem[]> => (format === "unlimited" ? [] : checkDeck(deck, format, list, catalog));
  /**
   * Leave the builder (back, or its text editor), telling first what the deck doesn't meet. Until the first load has
   * settled, `deck` is only the placeholder, no deck the person has seen, so they leave at once, unchecked: holding Back
   * and "edit as text" until the load is done would make them look broken (Android's back key can't even look disabled).
   */
  const leave = async (go: () => void) => {
    if (opening) return go();
    const found = await problems();
    if (found.length > 0) setTold({ problems: found, then: go });
    else go();
  };
  const back = () => void leave(() => discardChanges() && onBack());
  useBack(true, back);
  /** The text editor opens the deck shown or, while the first load is on its way, the deck being opened. */
  const editText = () => void leave(() => discardChanges() && onTextEditor(file ?? opening?.file ?? null));
  const write = async (name: string) => {
    const before = asked.current;
    try {
      await hostApi.saveDeck(name, deck);
      // (Unless another deck was asked for while this one was being written: that one is not this file.)
      if (asked.current === before) {
        setFile(name);
        setSaved(JSON.stringify(deck));
        setSaveAs(null);
        updateSettings({ builderDeck: name });
      }
      setMessage({ text: t("decks.saved", { file: name }) });
      await refresh();
    } catch (err) {
      reportError(err instanceof Error ? err.message : String(err));
      return;
    }
    const found = await problems();
    if (found.length > 0) setTold({ problems: found, then: null });
  };
  const askSaveAs = () => setSaveAs(fileNameFor(deck.name));
  const save = () => (file ? void write(file) : askSaveAs());
  const confirmSaveAs = () => {
    if (saveAs === null) return;
    const name = saveAs.trim().endsWith(".json") ? saveAs.trim() : `${saveAs.trim()}.json`;
    if (name === ".json") return;
    if (files.some((f) => f.file === name) && name !== file && !window.confirm(t("builder.confirmOverwrite", { file: name }))) return;
    void write(name);
  };
  const deleteFile = async () => {
    if (!file || !window.confirm(t("builder.confirmDelete", { file }))) return;
    const before = asked.current;
    try {
      await hostApi.deleteDeck(file);
      if (asked.current === before) {
        const fresh = emptyDeck(t("builder.newName"));
        setFile(null);
        setDeck(fresh);
        setSaved(JSON.stringify(fresh));
        updateSettings({ builderDeck: null });
      }
      setMessage({ text: t("builder.deleted", { file }) });
      await refresh();
    } catch (err) {
      reportError(err instanceof Error ? err.message : String(err));
    }
  };

  return {
    catalog,
    // The deck and its file.
    files,
    file,
    deck,
    dirty,
    /** The first load is still on its way (the deck shown is only the placeholder). */
    loading: opening !== null,
    message,
    defOf,
    add,
    addSorted,
    remove,
    putBack,
    rename,
    sort,
    clear,
    leaderName,
    newDeck,
    openFile,
    save,
    askSaveAs,
    saveAs,
    setSaveAs,
    confirmSaveAs,
    deleteFile,
    back,
    editText,
    // The format and its restriction list (chosen in formats/FormatPicker.tsx).
    format,
    list,
    // The card pool.
    allPrintings,
    filters,
    setFilter,
    clearFilters: () => setFilters(NO_FILTERS),
    /** The pool still shows the previous filters (they are applied in the background, useDeferredValue). */
    stale: filters !== deferredFilters,
    results,
    sets,
    traits,
    universes,
    // The windows.
    choosingLeader,
    chooseLeader: setChoosingLeader,
    pickLeader,
    codeOpen,
    setCodeOpen,
    importDeck,
    told,
    setTold,
  };
}

/** The pool's list: how many of the results it shows (a page more whenever its end, `sentinel`, comes into view); other filters start it at the top again. */
export function usePoolPages({ filters, allPrintings, results }: Pick<Builder, "filters" | "allPrintings" | "results">): {
  poolRef: RefObject<HTMLDivElement | null>;
  sentinel: RefObject<HTMLDivElement | null>;
  limit: number;
} {
  const [limit, setLimit] = useState(POOL_PAGE);
  const poolRef = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLimit(POOL_PAGE);
    poolRef.current?.scrollTo({ top: 0 });
  }, [filters, allPrintings]);
  useEffect(() => {
    const element = sentinel.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + POOL_PAGE);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [results]);
  return { poolRef, sentinel, limit };
}
