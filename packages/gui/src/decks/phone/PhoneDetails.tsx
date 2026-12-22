// A card of the phone's deck builder, read (a long press on it): its picture, numbers and text, and one copy more or fewer of
// it in the deck. Held upright, a sheet along the bottom — the pool stays in sight above it, and a tap there reads another
// card; held sideways, in the place of the deck's list.
import { useBack } from "../../app/back";
import { cardName } from "../../app/catalog";
import { useSettings } from "../../app/settings";
import { CardReader } from "../../game/card/CardDetails";
import type { FocusCard } from "../../game/focus";
import { useT } from "../../i18n";
import { copiesOfDefinition } from "../model";
import { deckCardOf, type Builder, type PoolResult } from "../useDeckBuilder";
import { Icon } from "./icons";
import { usePullDown } from "./Sheet";

interface Props {
  builder: Builder;
  shown: FocusCard;
  upright: boolean;
  /** Over the window of the leaders (one of them is read), else under any window. */
  over: boolean;
  onCard: (card: FocusCard) => void;
  onAdd: (entry: PoolResult) => void;
  onTake: (entry: PoolResult) => void;
  onClose: () => void;
}

export function PhoneDetails({ builder, shown, upright, over, onCard, onAdd, onTake, onClose }: Props) {
  const t = useT();
  const { cardLang } = useSettings();
  const { catalog, deck } = builder;
  const pull = usePullDown(onClose);
  useBack(true, onClose);
  const entry = deckCardOf(catalog, shown);
  const count = entry ? copiesOfDefinition(deck, entry.card.printings) : 0;
  return (
    <section className="sve-pb-details" role="dialog" aria-label={cardName(catalog.def(shown.def), cardLang, shown.def)} data-over={over ? "" : undefined} data-testid="builder-details" data-def={shown.def}>
      {upright ? (
        <header className="sve-pb-details-grip" {...pull} />
      ) : (
        <button type="button" className="sve-pb-details-back" onClick={onClose} data-testid="builder-details-close">
          <Icon name="back" />
          {t(over ? "common.back" : "builder.backToDeck")}
        </button>
      )}
      {/* Another card starts at its top. */}
      <div className="sve-pb-details-card" key={`${shown.def}:${shown.printing}`}>
        <CardReader shown={shown} onCard={onCard} />
      </div>
      {upright ? (
        <button type="button" className="sve-pb-icon sve-pb-details-close" onClick={onClose} aria-label={t("app.dismiss")} data-testid="builder-details-close">
          <Icon name="close" />
        </button>
      ) : null}
      {entry ? (
        <div className="sve-pb-copy" data-testid="builder-copies" data-count={count}>
          <button type="button" onClick={() => onTake(entry)} disabled={count === 0} aria-label={t("builder.removeOne")} data-testid="builder-minus">
            <Icon name="minus" />
          </button>
          <span title={t("builder.inDeck", { n: count })}>
            <b>{count}</b>
            {t("builder.copies")}
          </span>
          <button type="button" className="sve-primary" onClick={() => onAdd(entry)} aria-label={t("builder.addOne")} data-testid="builder-plus">
            <Icon name="plus" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
