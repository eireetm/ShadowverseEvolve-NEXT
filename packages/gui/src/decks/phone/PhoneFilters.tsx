// The card pool's filters on a phone. A row above the pool: the search, the class, the filters that are on (a tap takes one
// off) and the costs (a tap turns one on or off); its last button opens the panel with all of them.
import { useState } from "react";
import { updateSettings } from "../../app/settings";
import { useT, type Translate } from "../../i18n";
import { ABILITIES, activeFilters, CLASSES, COSTS, NO_FILTERS, TYPES, type AbilityTag, type PoolFilters, type TypeFilter } from "../filters";
import type { Builder } from "../useDeckBuilder";
import { Icon } from "./icons";
import { Sheet } from "./Sheet";

const costLabel = (cost: string) => (cost === "10" ? "10+" : cost);

/** The filters on that the row doesn't show in another way (the words, the class, the cost), as the panel names them. */
function shownFilters(f: PoolFilters, t: Translate): { key: "type" | "ability" | "set" | "universe" | "trait"; label: string }[] {
  const labels = {
    type: f.type === "any" ? null : t(`builder.type.${f.type}`),
    ability: f.ability === "any" ? null : t(`abilityTag.${f.ability}`),
    set: f.set === "any" ? null : f.set,
    universe: f.universe === "any" ? null : f.universe === "none" ? t("builder.noUniverse") : t(`universe.${f.universe}` as Parameters<Translate>[0]),
    trait: f.trait.trim() || null,
  };
  return (Object.keys(labels) as (keyof typeof labels)[]).flatMap((key) => (labels[key] === null ? [] : [{ key, label: labels[key] }]));
}

/** `upright`: the search is a button that turns the row into the field while words are typed; sideways there is room for both. */
export function FilterRow({ builder, upright, onPanel }: { builder: Builder; upright: boolean; onPanel: () => void }) {
  const t = useT();
  const [searching, setSearching] = useState(false);
  const { filters, setFilter } = builder;
  const on = activeFilters(filters);
  if (upright && searching) {
    return (
      <div className="sve-pb-filters">
        <SearchField builder={builder} opened onDone={() => setSearching(false)} />
      </div>
    );
  }
  const words = filters.text.trim();
  return (
    <div className="sve-pb-filters">
      {upright ? (
        <button type="button" className="sve-pb-chip" onClick={() => setSearching(true)} aria-label={t("builder.openSearch")} data-testid="builder-search-open">
          <Icon name="search" />
        </button>
      ) : (
        <>
          <button type="button" className="sve-pb-icon" onClick={builder.back} aria-label={t("common.back")} data-testid="builder-back">
            <Icon name="back" />
          </button>
          <SearchField builder={builder} />
        </>
      )}
      <div className="sve-pb-chips">
        {upright && words !== "" ? (
          <span className="sve-pb-chip sve-pb-words" data-on="">
            <button type="button" onClick={() => setSearching(true)} data-testid="builder-words">
              {words}
            </button>
            <button type="button" onClick={() => setFilter("text", "")} aria-label={t("builder.removeFilter")} data-testid="builder-words-clear">
              <Icon name="close" />
            </button>
          </span>
        ) : null}
        <button type="button" className="sve-pb-chip" data-set={filters.class === "any" ? undefined : ""} onClick={onPanel} data-testid="builder-class">
          {filters.class === "any" ? t("builder.anyClass") : <ClassName name={filters.class} />}
        </button>
        {shownFilters(filters, t).map(({ key, label }) => (
          <button key={key} type="button" className="sve-pb-chip" data-on="" onClick={() => setFilter(key, NO_FILTERS[key])} title={t("builder.removeFilter")} data-testid={`builder-on-${key}`}>
            {label}
            <Icon name="close" />
          </button>
        ))}
        {COSTS.map((cost) => (
          <button
            key={cost}
            type="button"
            className="sve-pb-chip"
            aria-pressed={filters.cost === cost}
            aria-label={cost === "10" ? t("builder.cost10") : t("builder.costN", { n: cost })}
            onClick={() => setFilter("cost", filters.cost === cost ? "any" : cost)}
            data-testid={`builder-cost-${cost}`}
          >
            {costLabel(cost)}
          </button>
        ))}
      </div>
      <button type="button" className="sve-pb-chip" onClick={onPanel} data-testid="builder-filters-open">
        <Icon name="filter" />
        {t("builder.filters")}
        {on > 0 ? <b className="sve-pb-on">{on}</b> : null}
      </button>
    </div>
  );
}

/** A class with its color. */
function ClassName({ name }: { name: string }) {
  const t = useT();
  return (
    <>
      <i className="sve-pb-dot" data-class={name} />
      {t(`class.${name}` as Parameters<Translate>[0])}
    </>
  );
}

/** The words to search: the pool follows as they are typed. `opened`: in the row's place, until Enter or the field is left. */
function SearchField({ builder, opened = false, onDone }: { builder: Builder; opened?: boolean; onDone?: () => void }) {
  const t = useT();
  const { filters, setFilter } = builder;
  return (
    <div className="sve-pb-search">
      <Icon name="search" />
      <input
        autoFocus={opened}
        enterKeyHint="search"
        placeholder={t("builder.search")}
        aria-label={t("builder.search")}
        value={filters.text}
        onChange={(e) => setFilter("text", e.target.value)}
        // Enter while an input method composes (Chinese, Japanese) only takes its words.
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()}
        onBlur={onDone}
        data-testid="builder-search"
      />
      {opened || filters.text !== "" ? (
        <button
          type="button"
          // The field keeps the focus: leaving it would fold the row, and this button with it, before the click.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (filters.text === "" ? onDone?.() : setFilter("text", ""))}
          aria-label={t(filters.text === "" ? "app.dismiss" : "builder.removeFilter")}
          data-testid="builder-search-clear"
        >
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  );
}

/** One choice of a few, as buttons; the one chosen, tapped again, is taken off (`none`: what is chosen then; without it, one always is). */
function Choice<T extends string>({ title, value, none, options, onPick, label, testId }: { title: string; value: T; none?: T; options: readonly T[]; onPick: (value: T) => void; label: (option: T) => React.ReactNode; testId: string }) {
  return (
    <div className="sve-pb-group" role="group" aria-label={title} data-testid={testId}>
      <h3>{title}</h3>
      <div className="sve-pb-wrap">
        {options.map((option) => (
          <button key={option} type="button" className="sve-pb-chip" aria-pressed={option === value} onClick={() => onPick(option === value && none !== undefined ? none : option)} data-option={option}>
            {label(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Every filter: buttons for the ones with few choices, lists for the others, the order, and the printings listed. */
export function FilterPanel({ builder, upright, onClose }: { builder: Builder; upright: boolean; onClose: () => void }) {
  const t = useT();
  const { filters, setFilter, allPrintings, results, sets, universes, traits } = builder;
  // A trait typed in the wide layout can be a part of a name: listed too, so the list shows what is on.
  const listed = filters.trait === "" || traits.includes(filters.trait) ? traits : [filters.trait, ...traits];
  return (
    <Sheet
      title={t("builder.filters")}
      upright={upright}
      onClose={onClose}
      testId="builder-filters"
      actions={
        <>
          <button type="button" onClick={builder.clearFilters} data-testid="builder-filters-clear">
            {t("builder.clearFilters")}
          </button>
          <button type="button" className="sve-primary" onClick={onClose} data-testid="builder-filters-show">
            {t(allPrintings ? "builder.showPrintings" : "builder.showResults", { n: results.length })}
          </button>
        </>
      }
    >
      <Choice title={t("builder.class")} value={filters.class} none="any" options={CLASSES} onPick={(v) => setFilter("class", v)} label={(name) => <ClassName name={name} />} testId="builder-filter-class" />
      <Choice title={t("builder.type")} value={filters.type} none="any" options={TYPES as readonly TypeFilter[]} onPick={(v) => setFilter("type", v)} label={(type) => t(`builder.type.${type}`)} testId="builder-filter-type" />
      <Choice title={t("builder.cost")} value={filters.cost} none="any" options={COSTS} onPick={(v) => setFilter("cost", v)} label={costLabel} testId="builder-filter-cost" />
      <Choice
        title={t("builder.ability")}
        value={filters.ability}
        none="any"
        options={ABILITIES as readonly ("any" | AbilityTag)[]}
        onPick={(v) => setFilter("ability", v)}
        label={(tag) => t(tag === "any" ? "builder.anyAbility" : `abilityTag.${tag}`)}
        testId="builder-filter-ability"
      />
      <div className="sve-pb-fields">
        <label>
          <span>{t("builder.set")}</span>
          <select value={filters.set} onChange={(e) => setFilter("set", e.target.value)} data-testid="builder-filter-set">
            <option value="any">{t("builder.anySet")}</option>
            {sets.map((set) => (
              <option key={set} value={set}>
                {set}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("builder.universe")}</span>
          <select value={filters.universe} onChange={(e) => setFilter("universe", e.target.value)} data-testid="builder-filter-universe">
            <option value="any">{t("builder.anyUniverse")}</option>
            <option value="none">{t("builder.noUniverse")}</option>
            {universes.map((universe) => (
              <option key={universe} value={universe}>
                {t(`universe.${universe}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("builder.trait")}</span>
          <select value={filters.trait} onChange={(e) => setFilter("trait", e.target.value)} data-testid="builder-filter-trait">
            <option value="">{t("builder.anyTrait")}</option>
            {listed.map((trait) => (
              <option key={trait} value={trait}>
                {trait}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Choice
        title={t("builder.sortBy")}
        value={filters.sort}
        options={["number", "cost", "name"] as const}
        onPick={(v) => setFilter("sort", v)}
        label={(sort) => t(`builder.sortBy.${sort}`)}
        testId="builder-filter-sort"
      />
      <label className="sve-pb-switch" title={t("builder.allPrintingsHelp")}>
        <span>{t("builder.allPrintings")}</span>
        <input type="checkbox" role="switch" checked={allPrintings} onChange={(e) => updateSettings({ builderAllPrintings: e.target.checked })} data-testid="builder-all-printings" />
      </label>
    </Sheet>
  );
}
