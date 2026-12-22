import { useT } from "../../i18n";
import { Icon } from "./icons";

/** One copy fewer, the copies there are, one more: on a card of the pool, in a row of the deck's list. */
export function CopySteps({ count, onLess, onMore }: { count: number; onLess: () => void; onMore: () => void }) {
  const t = useT();
  return (
    // Held down, they aren't a long press on the card (long-press.ts).
    <span className="sve-pb-steps" data-no-hold="">
      <button type="button" onClick={onLess} aria-label={t("builder.removeOne")} data-testid="step-less">
        <Icon name="minus" />
      </button>
      <b>{count}</b>
      <button type="button" onClick={onMore} aria-label={t("builder.addOne")} data-testid="step-more">
        <Icon name="plus" />
      </button>
    </span>
  );
}
