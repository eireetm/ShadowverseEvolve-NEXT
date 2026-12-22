// The card pool on a phone: as many cards side by side as fit. A tap adds a card (or, while a card is read, reads the one
// tapped). Held upright, a card in the deck shows its copies; sideways, where the deck beside it is a list, one copy more or
// fewer under it.
import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { useElementWidth } from "../../app/useElementWidth";
import type { CatalogCard } from "../../engine/protocol";
import { CardTile } from "../../game/card/CardTile";
import { useT } from "../../i18n";
import { copiesOfDefinition } from "../model";
import { PoolCount } from "../PoolCount";
import { usePoolPages, type Builder } from "../useDeckBuilder";
import { CopySteps } from "./CopySteps";
import { fitCards, POOL_FIT } from "./layout";

interface Props {
  builder: Builder;
  upright: boolean;
  /** The card being read, if the pool lists it: its printing shown here. */
  reading: string | null;
  /** The same functions at every render (the tiles are drawn again only when their own card changes). */
  onTap: (card: CatalogCard, printing: string, tile: HTMLElement) => void;
  onAdd: (card: CatalogCard, printing: string) => void;
  onTake: (card: CatalogCard, printing: string) => void;
}

export function PhonePool({ builder, upright, reading, onTap, onAdd, onTake }: Props) {
  const t = useT();
  const { deck, results, stale, allPrintings } = builder;
  const { poolRef, sentinel, limit } = usePoolPages(builder);
  const fit = POOL_FIT[upright ? "portrait" : "landscape"];
  const room = useElementWidth(poolRef, 370);
  const { columns, card: width } = fitCards(room, fit);
  // The card a person scrolled to its top (null: not scrolled): there again once the phone is turned and the cards have other
  // places. What the turn itself scrolls doesn't count, however late a busy phone tells of it: the pool then isn't as wide
  // as its cards were laid out for (`laidOut`), or still where it was put (`put`; NaN: scrolled since).
  const top = useRef<{ printing: string | null; laidOut: number; put: number }>({ printing: null, laidOut: 0, put: 0 });
  const noteTop = () => {
    const pool = poolRef.current!;
    if (pool.clientWidth !== top.current.laidOut || Math.abs(pool.scrollTop - top.current.put) < 1) return;
    const box = pool.getBoundingClientRect();
    const tile = document.elementFromPoint(box.left + 24, box.top + 24)?.closest<HTMLElement>(".sve-pb-tile");
    if (pool.scrollTop < 1) top.current.printing = null;
    else if (tile) top.current.printing = tile.dataset.printing!;
    top.current.put = NaN;
  };
  useLayoutEffect(() => {
    const pool = poolRef.current!;
    const { printing } = top.current;
    const tile = printing !== null ? pool.querySelector(`[data-printing="${CSS.escape(printing)}"]`) : null;
    if (tile) pool.scrollTop += tile.getBoundingClientRect().top - pool.getBoundingClientRect().top - fit.gap;
    Object.assign(top.current, { laidOut: pool.clientWidth, put: pool.scrollTop });
  }, [room, upright]);
  return (
    // data-stale: the pool still shows the previous filters.
    <div
      ref={poolRef}
      className="sve-pb-pool"
      style={{ "--sve-card-width": `${width}px`, gridTemplateColumns: `repeat(${columns}, ${width}px)`, gap: fit.gap } as CSSProperties}
      onScroll={noteTop}
      data-stale={stale ? "" : undefined}
      data-scroller=""
      data-testid="builder-pool"
    >
      <p className="sve-pb-pool-head">
        {results.length === 0 ? null : (
          <>
            <strong data-testid="builder-results">{t(allPrintings ? "builder.resultsPrintings" : "builder.results", { n: results.length })}</strong> · {t("builder.addHintTouch")}
          </>
        )}
      </p>
      {results.slice(0, limit).map(({ card, printing }) => (
        <PoolTile
          key={printing}
          card={card}
          printing={printing}
          own={copiesOfDefinition(deck, allPrintings ? [printing] : card.printings)}
          total={copiesOfDefinition(deck, card.printings)}
          label={allPrintings && card.printings.length > 1}
          steps={!upright}
          open={reading === printing}
          onTap={onTap}
          onAdd={onAdd}
          onTake={onTake}
        />
      ))}
      {results.length === 0 ? <p className="sve-pb-none">{t("builder.noResults")}</p> : null}
      <div ref={sentinel} className="sve-pool-sentinel" />
    </div>
  );
}

interface TileProps extends Pick<Props, "onTap" | "onAdd" | "onTake"> {
  card: CatalogCard;
  printing: string;
  /** Copies in the deck: of the card, or (every printing listed) of this printing; and of the card over all its printings. */
  own: number;
  total: number;
  /** The printing's number under it: every printing of a card is listed. */
  label: boolean;
  steps: boolean;
  open: boolean;
}

const PoolTile = memo(function PoolTile({ card, printing, own, total, label, steps, open, onTap, onAdd, onTake }: TileProps) {
  const tile = useRef<HTMLDivElement>(null);
  return (
    <div ref={tile} className="sve-pb-tile" data-printing={printing} data-open={open ? "" : undefined}>
      <div className="sve-pb-face">
        {/* A button beside the two small ones, not around them: a browser gives a finger that touches both to the nearer
            button, and would give it to one of the small ones if the card weren't one. */}
        <button type="button" className="sve-pb-card" onClick={() => onTap(card, printing, tile.current!)}>
          <CardTile info={{ def: card.id, printing }} />
        </button>
        {steps && own > 0 ? (
          <CopySteps count={own} onLess={() => onTake(card, printing)} onMore={() => onAdd(card, printing)} />
        ) : total > 0 ? (
          <PoolCount own={own} total={total} />
        ) : null}
      </div>
      {label ? <span className={`sve-printing-label${printing !== card.printings[0] ? " sve-alt" : ""}`}>{printing}</span> : null}
    </div>
  );
});
