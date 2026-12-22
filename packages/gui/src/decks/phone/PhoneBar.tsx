// The deck on a phone at a glance, and what it is asked for most: its name and format (a tap opens its menu), its leader — a
// button of its own, with the leader's picture (two in Cross Craft, CR Appendix B-2 6.1.1.1) — its menu, and saving it.
import type { Translate } from "../../i18n";
import { CardArt } from "../../game/card/CardArt";
import { useT } from "../../i18n";
import type { Builder, LeaderSlot } from "../useDeckBuilder";
import { Icon } from "./icons";

export function PhoneBar({ builder, upright, onMenu }: { builder: Builder; upright: boolean; onMenu: () => void }) {
  const t = useT();
  const { deck, dirty, format, list, defOf } = builder;
  const slots: readonly LeaderSlot[] = format === "crossCraft" ? ["leader", "leader2"] : ["leader"];
  // The deck's class or classes: its leaders'.
  const classes = new Set(slots.flatMap((slot) => (deck[slot] ? (defOf(deck[slot])?.class ?? []) : [])));
  const about = [[...classes].map((name) => t(`class.${name}` as Parameters<Translate>[0])).join(" / "), t(`format.${format}`), list?.id].filter(Boolean).join(" · ");
  return (
    <header className="sve-pb-bar">
      {upright ? (
        <button type="button" className="sve-pb-icon" onClick={builder.back} aria-label={t("common.back")} data-testid="builder-back">
          <Icon name="back" />
        </button>
      ) : null}
      <button type="button" className="sve-pb-name" onClick={onMenu} title={deck.name} data-testid="builder-deck-name">
        <strong>{deck.name.trim() || t("builder.name")}</strong>
        <small>{about}</small>
      </button>
      {slots.map((slot, i) => (
        <LeaderButton key={slot} builder={builder} slot={slot} number={slots.length > 1 ? i + 1 : null} />
      ))}
      <button type="button" className="sve-pb-icon" onClick={onMenu} aria-label={t("builder.menu")} data-testid="builder-menu">
        <Icon name="more" />
      </button>
      <button type="button" className="sve-primary sve-pb-save" onClick={builder.save} data-unsaved={dirty ? "" : undefined} title={dirty ? t("builder.unsaved") : undefined} data-testid="builder-save">
        {t("builder.save")}
      </button>
    </header>
  );
}

/** The leader's picture (a figure without one, or when there is none) over the word "Leader"; `number`: which of the two. */
function LeaderButton({ builder, slot, number }: { builder: Builder; slot: LeaderSlot; number: number | null }) {
  const t = useT();
  const printing = builder.deck[slot];
  const card = printing ? builder.defOf(printing) : undefined;
  const name = builder.leaderName(printing);
  const full = number === null ? t("builder.leader", { name }) : t("builder.leaderN", { n: number, name });
  return (
    <button type="button" className="sve-pb-leader" onClick={() => builder.chooseLeader(slot)} aria-label={full} title={full} data-none={card ? undefined : ""} data-testid={`builder-${slot}`}>
      <span className="sve-pb-portrait">
        <Icon name="leader" />
        {card && printing ? <CardArt key={printing} printing={printing} def={card.id} name="" /> : null}
      </span>
      <span className="sve-pb-leader-word">{number === null ? t("game.leader") : t("builder.leaderNumber", { n: number })}</span>
    </button>
  );
}
