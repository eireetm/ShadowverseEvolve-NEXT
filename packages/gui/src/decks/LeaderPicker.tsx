// The deck builder's leader choice: every leader card in a window, each of its printings (alternate arts: the same card,
// CR 2.1.1), and the card panel on the left stays lit. The chosen printing is saved in the deck file (CR 6.1.1.1); the
// builder's main view only names it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cardName } from "../app/catalog";
import { useSettings } from "../app/settings";
import { useApp } from "../app/store";
import { CardTile } from "../game/card/CardTile";
import { useT } from "../i18n";
import { useBack } from "../app/back";
import { CLASSES } from "./filters";
import { keepInSight } from "./phone/layout";

interface Props {
  /** The deck's leader printing, or null. */
  current: string | null;
  /** On a phone: the classes as buttons (typing is work there), and the window opens at the deck's leader, among its class. */
  phone?: boolean;
  /** A leader printing, or null for none. */
  onPick: (printing: string | null) => void;
  onClose: () => void;
}

export function LeaderPicker({ current, phone = false, onPick, onClose }: Props) {
  const t = useT();
  const catalog = useApp((s) => s.catalog)!;
  const { cardLang } = useSettings();
  const [query, setQuery] = useState("");
  const [className, setClassName] = useState<string | null>(() => (phone && current ? (catalog.printing(current)?.class ?? null) : null));
  const leaders = useMemo(() => catalog.cards.filter((c) => c.type === "leader").flatMap((leader) => leader.printings.map((printing) => ({ leader, printing }))), [catalog]);
  const q = query.trim().toLowerCase();
  const shown = leaders.filter(
    ({ leader, printing }) =>
      (className === null || leader.class === className) &&
      (q === "" ||
        printing.toLowerCase().startsWith(q) ||
        [leader.name, leader.names.cn, leader.names.ja].some((n) => !!n && n.toLowerCase().includes(q)) ||
        t(`class.${leader.class}` as const).toLowerCase().includes(q)),
  );
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (phone) keepInSight(grid.current?.querySelector(".sve-leader-current"));
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useBack(true, onClose);
  return (
    <div className="sve-modal-backdrop" onClick={onClose}>
      <div className="sve-modal sve-leader-picker" onClick={(e) => e.stopPropagation()} data-testid="leader-picker">
        <header className="sve-modal-header">
          <span>{t("builder.leaderTitle")}</span>
          <input placeholder={t("builder.leaderSearch")} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus={!phone} enterKeyHint={phone ? "search" : undefined} onKeyDown={phone ? (e) => e.key === "Enter" && e.currentTarget.blur() : undefined} />
          <button type="button" onClick={onClose}>
            {t("game.close")}
          </button>
        </header>
        {phone ? (
          <div className="sve-pb-chips sve-leader-classes">
            {[null, ...CLASSES.filter((name) => leaders.some(({ leader }) => leader.class === name))].map((name) => (
              <button key={name ?? ""} type="button" className="sve-pb-chip" aria-pressed={name === className} onClick={() => setClassName(name)} data-class={name ?? "any"}>
                {name === null ? t("builder.anyClass") : t(`class.${name}`)}
              </button>
            ))}
          </div>
        ) : null}
        <div className="sve-leader-grid" ref={grid} data-scroller={phone ? "" : undefined}>
          <button type="button" className={`sve-leader-option sve-leader-none${current === null ? " sve-leader-current" : ""}`} onClick={() => onPick(null)}>
            {t("builder.noLeader")}
          </button>
          {shown.map(({ leader, printing }) => (
            <div key={printing} className={`sve-leader-option${printing === current ? " sve-leader-current" : ""}`} role="button" onClick={() => onPick(printing)} data-leader={printing}>
              <CardTile info={{ def: leader.id, printing }} />
              <span className="sve-leader-name">{cardName(leader, cardLang)}</span>
              {leader.printings.length > 1 ? <span className={`sve-printing-label${printing !== leader.printings[0] ? " sve-alt" : ""}`}>{printing}</span> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
