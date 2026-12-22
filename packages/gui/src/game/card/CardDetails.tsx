import { useState } from "react";
import type { CardView } from "@sve/core";
import { cardName, cardText } from "../../app/catalog";
import { type CardLang, useSettings } from "../../app/settings";
import { useApp } from "../../app/store";
import { shownPrinting } from "../../app/token-art";
import { traitName } from "../../app/traits";
import { findCard, sideOf } from "../../engine/view-utils";
import { htmlLang, useT } from "../../i18n";
import { counterName } from "../../i18n/counters";
import { dataLang, type DataLang } from "../../i18n/hant";
import { showCard, useFocusSelect, type FocusCard } from "../focus";
import { ArtViewer, type ArtFace } from "./ArtViewer";
import { CardArt } from "./CardArt";
import { CardText, CardTextLine } from "./CardText";
import { otherForms } from "./card-forms";
import { displayOf } from "./display";
import { giftLines } from "./gifts";
import { cardLinks } from "./card-links";

const LANGS: readonly DataLang[] = ["en", "cn", "ja"];
/** The card data's other languages (Traditional Chinese is the Chinese one: not again). */
const otherLangs = (lang: CardLang): DataLang[] => LANGS.filter((l) => l !== dataLang(lang));

/** The last card the pointer rested on (CardReader). */
export function CardDetails() {
  return <CardReader shown={useFocusSelect((f) => f.shown)} onCard={showCard} />;
}

/**
 * The card being read (CardPanel). A card of the game is followed while it stays in its zone (it evolves, takes damage ...);
 * once it moves it is a new card (CR 4.1.4) and the panel keeps what it was. A card its text names opens in its place with a
 * click (`onCard`), and so does its other form (evolved, or before evolving): from there the way back is to that very card,
 * as it is in the game.
 */
export function CardReader({ shown, onCard }: { shown: FocusCard | null; onCard: (card: FocusCard) => void }) {
  const update = useApp((s) => s.update);
  const catalog = useApp((s) => s.catalog);
  const t = useT();
  if (!shown || !catalog) return <p className="sve-hint">{t("card.hint")}</p>;
  const current = (card: FocusCard): FocusCard => {
    const now = card.id && update ? findCard(update.view, card.id) : null;
    return now && update ? { ...displayOf(now, sideOf(update.view, now.id), catalog), view: now } : card;
  };
  // A card its text names: its first printing (a back face with its back up, CR 2.14).
  const named = (def: string): FocusCard => ({ def, printing: null, back: !!catalog.def(def)?.frontFace });
  const openForm = (def: string): void => {
    const from = shown.from ?? shown;
    const origin = current(from);
    if (origin.def === def) return onCard(from);
    // An evolved follower on the field as it was before: the printing that was played.
    onCard({ ...named(def), printing: origin.view?.def === def ? origin.view.printing : null, from });
  };
  return <CardPanel focus={current(shown)} onLink={(def) => onCard(named(def))} onForm={openForm} />;
}

/**
 * A card's panel: picture (click it for a large one), names, type, traits, stats, text, printings. `exact`: this printing as
 * it is, not a token's chosen art; without `art`, no picture (the token art window shows one printing large beside it).
 * With `onLink`, the cards its text names are links to them (card-links.ts); with `onForm`, a button shows it evolved, or as
 * it was before evolving (card-forms.ts).
 */
export function CardPanel({
  focus,
  exact = false,
  art = true,
  onLink,
  onForm,
}: {
  focus: FocusCard;
  exact?: boolean;
  art?: boolean;
  onLink?: (def: string) => void;
  onForm?: (def: string) => void;
}) {
  const catalog = useApp((s) => s.catalog)!;
  const playCosts = useApp((s) => s.update?.playCosts);
  const { cardLang, uiLang, tokenArt } = useSettings();
  const t = useT();
  const [viewing, setViewing] = useState<readonly ArtFace[] | null>(null);
  const def = catalog.def(focus.def);
  if (!def) return <p className="sve-hint">{focus.def}</p>;
  const view = focus.view;
  // The name in the card language, then in the other two (each drawn in its own language's characters).
  const name = cardName(def, cardLang);
  // Only the languages' own names, each once (a language without one would repeat the card name, e.g. a pre-release card's
  // Japanese name where it has no Chinese one).
  const others = otherLangs(cardLang)
    .map((l) => ({ lang: l, name: def.names[l] ?? "" }))
    .filter((o, i, all) => o.name !== "" && o.name !== name && all.findIndex((x) => x.name === o.name) === i);
  const stat = (label: string, now: number | null | undefined, printed: number | null) =>
    printed === null && (now === null || now === undefined) ? null : (
      <div className="sve-details-stat">
        <span>{label}</span>
        <strong>{now ?? printed}</strong>
        {now !== undefined && now !== null && printed !== null && now !== printed ? <small>{t("card.printed", { value: printed })}</small> : null}
      </div>
    );
  // CR 10.4.4.1 — a card the viewer sees where it may be played from (theirs, or the other player's in their EX area) that
  // would cost another number of play points to play now (the engine worker asks the core, GameUpdate.playCosts): beside
  // its cost, which doesn't change.
  const playCost = view ? playCosts?.[view.id] : undefined;
  const text = cardText(def, cardLang);
  const forms = onForm ? otherForms(catalog, def.id) : [];
  const viewForm = t(def.evolved ? "card.viewBase" : "card.viewEvolved");
  // The physical card's printings (a back face has none: its front's).
  const physical = def.frontFace ? catalog.def(def.frontFace) : def;
  const printings = physical?.printings ?? [];
  // Its own printing (a card opened by a link of a text has none: its first one), and a token's the picture shows (token-art.ts).
  const own = focus.printing ?? printings[0] ?? null;
  const printing = exact ? own : shownPrinting(catalog, tokenArt, def.id, own);
  const faces = (): ArtFace[] => {
    const front = physical ?? def;
    const face = (id: string, back: boolean): ArtFace => ({ def: id, printing, back, name: cardName(catalog.def(id), cardLang, id) });
    return front.backFace ? [face(front.id, false), face(front.backFace, true)] : [face(def.id, focus.back ?? false)];
  };
  return (
    <div className="sve-details">
      {art ? (
        <button type="button" className="sve-details-art" onClick={() => setViewing(faces())} title={t("card.enlarge")} data-testid="details-art">
          <CardArt printing={own} def={def.id} back={focus.back} name={name} subtitle={t(`type.${def.type}` as const)} exact={exact} />
        </button>
      ) : null}
      <h3 className="sve-details-name" lang={htmlLang(cardLang)}>
        {name}
      </h3>
      {others.length > 0 ? (
        <div className="sve-details-names">
          {others.map((o, i) => (
            <span key={o.lang} lang={htmlLang(o.lang)}>
              {i > 0 ? " / " : ""}
              {o.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="sve-details-kind">
        <div className="sve-details-type">
          {[
            t(`class.${def.class}` as const),
            t(`type.${def.type}` as const),
            def.evolved ? t("card.evolved") : null,
            def.token ? t("card.token") : null,
            def.universe ? t(`universe.${def.universe}` as const) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {/* More than one (the two faces of a double-faced card, BP03-056's four): each by its name, after what they are. */}
        {forms.length > 1 ? <span className="sve-details-forms">{viewForm}</span> : null}
        {forms.map((id) => {
          const form = cardName(catalog.def(id), cardLang, id);
          return (
            <button
              key={id}
              type="button"
              className="sve-details-form"
              onClick={() => onForm?.(id)}
              aria-label={forms.length > 1 ? `${viewForm} · ${form}` : undefined}
              lang={forms.length > 1 ? htmlLang(cardLang) : undefined}
              data-testid="details-form"
              data-form={id}
            >
              {forms.length > 1 ? form : viewForm}
            </button>
          );
        })}
      </div>
      {def.traits.length > 0 ? (
        <div className="sve-details-traits">
          {t("card.traits")}: <span lang={htmlLang(cardLang)}>{def.traits.map((trait) => traitName(trait, cardLang)).join("・")}</span>
          <span className="sve-details-other">
            {" ("}
            {otherLangs(cardLang).map((l, i) => (
              <span key={l} lang={htmlLang(l)}>
                {i > 0 ? " / " : ""}
                {def.traits.map((trait) => traitName(trait, l)).join("・")}
              </span>
            ))}
            {")"}
          </span>
        </div>
      ) : null}
      <div className="sve-details-stats">
        {def.type !== "leader" ? stat(t("card.cost"), view?.cost, def.cost) : null}
        {playCost !== undefined ? (
          <div
            className={`sve-details-stat sve-details-play-cost ${playCost < (view?.cost ?? def.cost ?? 0) ? "sve-cheaper" : "sve-dearer"}`}
            title={t("card.playCostHint")}
            data-testid="details-play-cost"
          >
            <span>{t("card.playCost")}</span>
            <strong>{playCost}</strong>
          </div>
        ) : null}
        {stat(t("card.attack"), view?.attack, def.attack)}
        {stat(t("card.defense"), view?.defense, def.defense)}
      </div>
      {view ? (
        <div className="sve-details-state">
          {view.keywords.length > 0 ? (
            <div>
              {t("card.keywords")}: {view.keywords.map((k) => t(`keyword.${k}` as const)).join(", ")}
            </div>
          ) : null}
          {Object.keys(view.counters).length > 0 ? (
            <div>
              {t("card.counters")}:{" "}
              {Object.entries(view.counters)
                .map(([k, n]) => `${counterName(k, uiLang)} ${n}`)
                .join(", ")}
            </div>
          ) : null}
          <div className="sve-details-flags">
            {view.engaged ? <span>{t("card.engaged")}</span> : null}
            {view.evolvedWith ? <span>{view.superEvolved ? t("card.superEvolved") : t("card.evolved")}</span> : null}
            {view.uncapped ? <span>{t("card.uncapped")}</span> : null}
            {view.finalUncapped ? <span>{t("card.finalUncapped")}</span> : null}
            {view.boxed ? <span>{t("card.boxed")}</span> : null}
            {view.damage > 0 ? <span>{t("card.damage", { n: view.damage })}</span> : null}
          </div>
        </div>
      ) : null}
      {text ? (
        <CardText text={text} lang={cardLang} links={onLink ? { find: cardLinks(def, text, cardLang, catalog), open: onLink } : undefined} />
      ) : (
        // A card with no text says so; any other card's text isn't installed (the public builds and the apps carry none).
        <p className="sve-hint">{t(def.status === "vanilla" ? "card.noText" : "card.textNotInstalled")}</p>
      )}
      {view ? <Gifts view={view} lang={cardLang} /> : null}
      <div className="sve-details-meta">
        {printing ?? def.id}
        {printing && physical && printing !== physical.id ? ` · ${t("card.altPrinting", { card: physical.id })}` : ""}
        {/* Only a card whose effect isn't implemented says so: "implemented" told players nothing, and the text area above
            already tells a card without text from one whose text isn't installed. */}
        {def.status === "missing" ? ` · ${t("card.status.missing")}` : ""}
      </div>
      {printings.length > 1 ? (
        <div className="sve-details-printings" data-testid="details-printings">
          {t("card.printings")}:{" "}
          {printings.map((p, i) => (
            <span key={p} className={p === printing ? "sve-current" : undefined}>
              {i > 0 ? " · " : ""}
              {p}
            </span>
          ))}
        </div>
      ) : null}
      {viewing ? <ArtViewer faces={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

/**
 * Below a card's text in a game: the abilities it was given (CR 10.9.1.2), each as the text of the card that gave it quotes
 * it (gifts.ts; that card's name on hover), and whether it lost all its abilities. Nothing when it has neither.
 */
function Gifts({ view, lang }: { view: CardView; lang: CardLang }) {
  const catalog = useApp((s) => s.catalog)!;
  const t = useT();
  const lines = giftLines(view.gifts, catalog, lang);
  if (lines.length === 0 && !view.abilitiesLost) return null;
  return (
    <div className="sve-details-gifts" data-testid="details-gifts">
      {lines.map((line, i) => (
        <p key={i} className="sve-details-gift" title={cardName(catalog.def(line.by), lang, line.by)}>
          {i === 0 ? <span className="sve-details-gifts-label">{t("card.gained")}</span> : null}
          <CardTextLine line={line.lang === "en" ? `"${line.text}"` : `「${line.text}」`} lang={line.lang} />
        </p>
      ))}
      {view.abilitiesLost ? (
        <p className="sve-details-lost" data-testid="details-lost">
          <span className="sve-details-gifts-label">{t("card.lost")}</span>
          {t("card.lostAll")}
        </p>
      ) : null}
    </div>
  );
}
