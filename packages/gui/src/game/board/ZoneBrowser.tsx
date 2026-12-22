import { useEffect, useState, type ReactNode } from "react";
import type { CardView, HiddenCardView, PlayerId } from "@sve/core";
import { useSettings } from "../../app/settings";
import { onBeforeUpdate, useApp } from "../../app/store";
import type { GameUpdate } from "../../engine/protocol";
import { actionsFor, openManual, openMenu } from "../interaction";
import type { SideZone } from "../../engine/view-utils";
import { useT, type MessageKey } from "../../i18n";
import { CardTile } from "../card/CardTile";
import { arranged } from "../hand-order";
import { playerLabel } from "../labels";
import { CemeteryStats } from "./CemeteryStats";
import { usePileDrag } from "./pile-drag";
import { forgetGone, isArrangedZone, setPileOrder, usePileOrder, type ArrangedZone } from "./pile-order";
import { openZone, useOpenZone, type OpenZone } from "./zone-browser";
import { useBack } from "../../app/back";

onBeforeUpdate((update) => {
  if (update.logReset) forgetGone(update);
});

const ZONE_KEYS: Record<SideZone | "leader", MessageKey> = {
  leader: "game.leader",
  hand: "game.hand",
  field: "game.field",
  ex: "game.ex",
  cemetery: "game.cemetery",
  banished: "game.banished",
  evolveDeck: "game.evolveDeck",
  evolveZone: "log.zone.evolveZone",
  raceZone: "log.zone.raceZone",
  driveZone: "log.zone.driveZone",
  triggerZone: "log.zone.triggerZone",
  equipmentZone: "log.zone.equipmentZone",
  uncapZone: "log.zone.uncapZone",
};

/**
 * The cards of a cemetery or a banished zone, in the order this screen shows them (pile-order.ts). `arranging`: each can be
 * dragged to another place (pile-drag.ts); a click on one does what it always does.
 */
function PileCards({ update, player, zone, arranging, tile }: { update: GameUpdate; player: PlayerId; zone: ArrangedZone; arranging: boolean; tile: (card: CardView | HiddenCardView) => ReactNode }) {
  const t = useT();
  const { animations } = useSettings();
  const cards = arranged<CardView | HiddenCardView>(update.view.players[player][zone], usePileOrder(update, player, zone));
  const { grid, held, onPointerDown } = usePileDrag(
    cards.map((card) => card.id),
    (order) => setPileOrder(update, player, zone, order),
    arranging,
    animations,
  );
  return (
    <div
      className={`sve-modal-cards${arranging ? " sve-zone-arranging" : ""}${held !== null ? " sve-zone-holding" : ""}`}
      ref={grid}
      onPointerDown={onPointerDown}
      // A finger resting on a card picks it up: it doesn't read it (long-press.ts).
      data-no-hold={arranging ? "" : undefined}
      data-testid="zone-cards"
    >
      {cards.length === 0 ? <span className="sve-hint">{t("game.empty")}</span> : null}
      {cards.map((card) => (
        <div key={card.id} className={held === card.id ? "sve-zone-held" : undefined} data-pile-card={card.id}>
          <div>{tile(card)}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * A pile opened from the board (cemetery, banished, evolve deck; a Cross Craft player's leaders): every card its viewer may
 * see. A card the pending decision lets act (an ability used from the cemetery ...) is lit: a click closes the window and
 * opens its menu. A cemetery's window has its stats too, folded out by a button (and still out when it is opened again); a
 * cemetery's and a banished zone's cards can be put in another order by hand once "Arrange" is pressed (until it is pressed
 * again, or the window closes).
 */
export function ZoneBrowser({ update }: { update: GameUpdate }) {
  const open = useOpenZone();
  const catalog = useApp((s) => s.catalog);
  const t = useT();
  const [statsOut, setStatsOut] = useState(false);
  /** The window whose cards are being arranged: a window opened later starts without it. */
  const [arrangingIn, setArrangingIn] = useState<OpenZone | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") openZone(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useBack(open !== null, () => openZone(null));
  if (!open) return null;
  const side = update.view.players[open.player];
  // The leaders: the one the engine plays with, and the second one (Cross Craft), known only by its printing.
  const second = open.zone === "leader" ? update.secondLeaders[open.player] : null;
  const secondDef = second ? catalog?.printing(second) : undefined;
  const cards = (open.zone === "leader" ? (side.leader ? [side.leader] : []) : side[open.zone]) as readonly (CardView | HiddenCardView)[];
  const pile = isArrangedZone(open.zone) ? open.zone : null;
  const arranging = arrangingIn === open;
  const decision = update.decision?.decision;
  const tile = (card: CardView | HiddenCardView) => {
    // Manual debugging: any card of the pile opens what can be done with it by hand.
    if (!card.hidden && update.manual !== null) {
      return (
        <div className="sve-zone-action" onClick={() => (openZone(null), openManual({ kind: "card", card: card.id }))}>
          <CardTile card={card} side={side} />
        </div>
      );
    }
    if (card.hidden || actionsFor(decision, card.id).length === 0) return <CardTile card={card} side={side} evolveBack={open.zone === "evolveDeck"} />;
    return (
      <div
        className="sve-zone-action"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          openZone(null);
          openMenu({ card: card.id, anchor: { left: box.left, top: box.top, right: box.right, bottom: box.bottom } });
        }}
      >
        <CardTile card={card} side={side} mark="action" />
      </div>
    );
  };
  return (
    <div className="sve-modal-backdrop" onClick={() => openZone(null)}>
      <div className="sve-modal sve-zone-window" onClick={(e) => e.stopPropagation()}>
        <header className="sve-modal-header">
          <span>{t("game.zoneTitle", { player: playerLabel(open.player, update, t), zone: t(ZONE_KEYS[open.zone]) })}</span>
          <span className="sve-zone-buttons">
            {open.zone === "cemetery" ? (
              <button type="button" className="sve-zone-stats-toggle" aria-expanded={statsOut} onClick={() => setStatsOut(!statsOut)} data-testid="zone-stats-toggle">
                {t("game.cemeteryStats")}
              </button>
            ) : null}
            {pile ? (
              <button
                type="button"
                className={arranging ? "sve-tab-active" : undefined}
                aria-pressed={arranging}
                disabled={cards.length < 2}
                onClick={() => setArrangingIn(arranging ? null : open)}
                data-testid="zone-arrange"
              >
                {t("game.arrangePile")}
              </button>
            ) : null}
            <button type="button" onClick={() => openZone(null)} data-testid="zone-close">
              {t("game.close")}
            </button>
          </span>
        </header>
        <div className="sve-zone-body">
          {open.zone === "cemetery" && statsOut ? <CemeteryStats cards={side.cemetery} /> : null}
          {pile ? (
            <PileCards key={`${open.player}:${pile}`} update={update} player={open.player} zone={pile} arranging={arranging} tile={tile} />
          ) : (
            <div className="sve-modal-cards">
              {cards.length === 0 ? <span className="sve-hint">{t("game.empty")}</span> : null}
              {cards.map((card) =>
                // In the evolve deck, the face-up cards (CR 4.6.3) are marked; face-down ones aren't.
                open.zone === "evolveDeck" && !card.hidden && card.faceUp ? (
                  <div key={card.id} className="sve-face-up-card">
                    {tile(card)}
                    <span className="sve-face-up-tag">{t("game.faceUp")}</span>
                  </div>
                ) : (
                  <div key={card.id}>{tile(card)}</div>
                ),
              )}
              {secondDef && second ? (
                <div key="second-leader">
                  <CardTile info={{ def: secondDef.id, printing: second }} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
