// The deck on a phone: its two sections by turns, each card once with its copies. Held upright, small pictures over the pool
// (a tap takes a copy out); held sideways, a list beside it, by cost as the deck is sorted, with one copy more or fewer and
// the card's details behind its name.
import type { CSSProperties, RefObject } from "react";
import { cardName } from "../../app/catalog";
import { useSettings } from "../../app/settings";
import { useElementWidth } from "../../app/useElementWidth";
import { CardArt } from "../../game/card/CardArt";
import { CardTile } from "../../game/card/CardTile";
import { htmlLang, useT } from "../../i18n";
import { DeckStats } from "../DeckStats";
import { cardCount } from "../format";
import { copiesOf, type DeckSection } from "../model";
import type { Builder } from "../useDeckBuilder";
import { CopySteps } from "./CopySteps";
import { DECK_FIT, fitCards } from "./layout";

/** From this many copies on, the count stands out: a deck has no more of most cards (CR 6.1.1.4). */
const FULL = 3;

/** Which section shows, with how many cards each has. */
export function DeckHead({ builder, section, onSection, stats }: { builder: Builder; section: DeckSection; onSection: (section: DeckSection) => void; stats: boolean }) {
  const t = useT();
  const { deck } = builder;
  return (
    <div className="sve-pb-head">
      <div className="sve-pb-segments" role="tablist">
        {(["main", "evolve"] as const).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={key === section} onClick={() => onSection(key)} data-testid={`builder-section-${key}`}>
            {t(key === "main" ? "builder.main" : "builder.evolveShort")} <b>{cardCount(deck[key])}</b>
          </button>
        ))}
      </div>
      {stats ? <MainStats builder={builder} /> : null}
    </div>
  );
}

/** The main deck's followers, spells and amulets (where they fit) and its cost curve. */
export function MainStats({ builder }: { builder: Builder }) {
  return (
    <div className="sve-pb-stats">
      <DeckStats printings={copiesOf(builder.deck, "main")} defOf={builder.defOf} />
    </div>
  );
}

interface ListProps {
  builder: Builder;
  section: DeckSection;
  list: RefObject<HTMLDivElement | null>;
  /** The printing being read, if it is one of the deck's. */
  reading: string | null;
}

export function DeckTiles({ builder, section, list, reading, onTap }: ListProps & { onTap: (printing: string) => void }) {
  const { deck, defOf } = builder;
  const { columns, card: width } = fitCards(useElementWidth(list, 370), DECK_FIT);
  const cards = Object.entries(deck[section]);
  return (
    <div
      ref={list}
      className="sve-pb-deck"
      style={{ "--sve-card-width": `${width}px`, gridTemplateColumns: `repeat(${columns}, ${width}px)`, gap: DECK_FIT.gap } as CSSProperties}
      data-section={section}
      data-scroller=""
      data-testid="builder-deck"
    >
      {cards.map(([printing, n]) => (
        <div key={printing} className="sve-pb-tile" data-printing={printing} data-open={printing === reading ? "" : undefined}>
          <button type="button" className="sve-pb-card" onClick={() => onTap(printing)}>
            <CardTile info={{ def: defOf(printing)?.id ?? printing, printing }} />
          </button>
          <span className="sve-pb-copies" data-full={n >= FULL ? "" : undefined}>
            ×{n}
          </span>
        </div>
      ))}
      {cards.length === 0 ? <EmptySection /> : null}
    </div>
  );
}

export function DeckList({ builder, section, list, reading, onRead, onAdd, onTake }: ListProps & { onRead: (printing: string) => void; onAdd: (printing: string) => void; onTake: (printing: string) => void }) {
  const t = useT();
  const { cardLang } = useSettings();
  const { deck, defOf } = builder;
  const cards = Object.entries(deck[section]);
  return (
    <div ref={list} className="sve-pb-deck" data-section={section} data-scroller="" data-testid="builder-deck">
      {cards.map(([printing, n]) => {
        const card = defOf(printing);
        const name = cardName(card, cardLang, printing);
        return (
          <div key={printing} className="sve-pb-row" data-printing={printing} data-open={printing === reading ? "" : undefined}>
            <span className="sve-pb-row-art" aria-hidden="true">
              <CardArt printing={printing} def={card?.id ?? printing} name="" />
            </span>
            {card && card.cost === null ? (
              <span className="sve-pb-cost sve-pb-cost-evolve">{t("builder.evolveMark")}</span>
            ) : (
              <span className="sve-pb-cost" data-class={card?.class}>
                {card?.cost ?? "?"}
              </span>
            )}
            <button type="button" className="sve-pb-row-name" onClick={() => onRead(printing)} title={name} lang={htmlLang(cardLang)}>
              {name}
            </button>
            <CopySteps count={n} onLess={() => onTake(printing)} onMore={() => onAdd(printing)} />
          </div>
        );
      })}
      {cards.length === 0 ? <EmptySection /> : null}
    </div>
  );
}

function EmptySection() {
  const t = useT();
  return <p className="sve-pb-none">{t("builder.emptySectionPhone")}</p>;
}
