// The table: the opponent's hand, the two playmats facing each other, your hand. Cards the pending decision lets you use
// are lit; click one for its menu, drag a card from your hand onto your mat to play it, drag a follower onto an enemy to
// attack, click the cards a selection asks for. Every option comes from the decision (the GUI works out no rules). Cards on
// the field and in the EX area stand in the mat's drawn slots (slots.ts: only the look, the rules have none).
import { opponentOf, type CardId, type CardView, type HiddenCardView, type PlayerSideView } from "@sve/core";
import { cardName } from "../../app/catalog";
import { useSettings } from "../../app/settings";
import { useApp } from "../../app/store";
import { findCard } from "../../engine/view-utils";
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { GameUpdate } from "../../engine/protocol";
import { useT } from "../../i18n";
import { useShownCards } from "../animation/reveal";
import { CardTile, type CardMark } from "../card/CardTile";
import { DecisionDialog } from "../decisions/DecisionDialog";
import { arranged, useShownHand } from "../hand-order";
import { actionsFor, answerFor, attackTargets, dragKind, openManual, openMenu, sendAnswer, toggleChosen, useInteraction } from "../interaction";
import { ManualDialog } from "../manual/ManualDialog";
import { LookedCards } from "./LookedCards";
import { QuickAnnouncement } from "./QuickAnnouncement";
import { deckBasis, playerLabel } from "../labels";
import { setHandOpen, useHandOpen } from "../phone/hand";
import { AttackArrow } from "./AttackArrow";
import { CardMenu } from "./CardMenu";
import { setPlacingName } from "./center-state";
import { CenterLine, PlayerTotalTime } from "./CenterLine";
import { DiceRoll } from "./DiceRoll";
import { EndMainConfirm } from "./EndMainConfirm";
import { DragLayer } from "./DragLayer";
import { PIECES, pieceStyle, pileRect, rectStyle, rowRect, slotRect, spareRect, type PileZone, type SlotZone, type TableLayout, type TableMode } from "./layout";
import { usePileOrder, type ArrangedZone } from "./pile-order";
import { pressCard } from "./pointer";
import { ResultOverlay } from "./ResultOverlay";
import { TurnOrderNotice } from "./TurnOrderNotice";
import { EMPTY_ROW, chooseSlot, rowKey, useSlots, type Slots } from "./slots";
import { useTableLayout } from "./useTableLayout";
import { openZone } from "./zone-browser";

/** How the pending decision (and what the person is doing) marks each card. */
function useMarks(update: GameUpdate): Map<CardId, CardMark> {
  const chosen = useInteraction((s) => s.chosen);
  const menu = useInteraction((s) => s.menu);
  // Only what the marks need, so moving the pointer during a drag doesn't redraw the table.
  const dragKey = useInteraction((s) => (s.drag?.kind === "attack" ? `${s.drag.card}\n${s.drag.over ?? ""}` : ""));
  const drag = useMemo(() => {
    if (!dragKey) return null;
    const [card, over] = dragKey.split("\n") as [string, string];
    return { kind: "attack" as const, card, over: over || null };
  }, [dragKey]);
  return useMemo(() => {
    const marks = new Map<CardId, CardMark>();
    const decision = update.decision?.decision;
    if (!decision) return marks;
    if (decision.type === "mainPhase" || decision.type === "quick") {
      for (const action of decision.actions) {
        if (action.type === "attack") marks.set(action.attacker, "action");
        else if ("card" in action) marks.set(action.card, "action");
      }
    } else if (decision.type === "selectCards") {
      for (const id of decision.candidates) marks.set(id, chosen.includes(id) ? "selected" : "candidate");
    }
    if (drag?.kind === "attack") {
      for (const target of attackTargets(decision, drag.card)) marks.set(target, drag.over === target ? "target-over" : "target");
    }
    if (menu) marks.set(menu.card, "active");
    return marks;
  }, [update, chosen, menu, drag]);
}

interface TableCardProps {
  update: GameUpdate;
  card: CardView | HiddenCardView;
  side: PlayerSideView;
  marks: Map<CardId, CardMark>;
  size?: "small" | "normal" | "large";
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  /** A click when the decision gives the card nothing to do (a Cross Craft leader opens its window). */
  onClick?: () => void;
}

/** A card on the table that answers the decision: click for its menu (or to choose it), drag to play or attack. */
function TableCard({ update, card, side, marks, size, className, style, children, onClick }: TableCardProps) {
  const dragging = useInteraction((s) => s.drag?.card === card.id);
  if (card.hidden) return <CardTile card={card} side={side} size={size} className={className} style={style} />;
  const decision = update.decision?.decision;
  const id = card.id;
  const actions = actionsFor(decision, id);
  const plays = actions.filter((a) => a.type === "play");
  const attacks = actions.filter((a) => a.type === "attack");
  const candidate = decision?.type === "selectCards" && decision.candidates.includes(id);
  // Manual debugging: a click opens what can be done with the card by hand (its legal actions too); dragging stays legal.
  const manual = update.manual !== null;
  const press =
    actions.length > 0 || candidate || manual
      ? (e: React.PointerEvent<HTMLDivElement>) =>
          pressCard(e, {
            card: id,
            drag: candidate ? null : dragKind(actions),
            isTarget: (target) => attacks.some((a) => a.type === "attack" && a.target === target),
            onClick: (box) => {
              if (decision?.type === "selectCards") {
                if (decision.min === 1 && decision.max === 1) sendAnswer(update, { type: "selectCards", cards: [id] });
                else toggleChosen(id, decision.max);
              } else if (manual) {
                openManual(card.type === "leader" ? { kind: "leader", player: card.controller } : { kind: "card", card: id });
              } else {
                openMenu({ card: id, anchor: { left: box.left, top: box.top, right: box.right, bottom: box.bottom } });
              }
            },
            onDrop: (over) => {
              if (!decision) return;
              const action = over === "field" ? plays[0] : attacks.find((a) => a.type === "attack" && a.target === over);
              if (action) sendAnswer(update, answerFor(decision, action));
            },
          })
      : undefined;
  return (
    <CardTile
      card={card}
      side={side}
      size={size}
      mark={marks.get(id) ?? null}
      className={`${className ?? ""}${dragging ? " sve-card-dragged" : ""}`}
      style={style}
      onPointerDown={press}
      onClick={press ? undefined : onClick}
    >
      {children}
    </CardTile>
  );
}

/**
 * A pile's spot on the mat: its top card (face up) or a card back, and how many cards there are. `lit`: a card in it can
 * act (an ability used from the cemetery ...): the pile lights up, and its window lets the card be used.
 */
function Pile({
  side,
  zone,
  count,
  top,
  back,
  lit = false,
  manual = false,
}: {
  side: PlayerSideView;
  zone: "deck" | "cemetery" | "banished" | "evolveDeck";
  count: number;
  top?: CardView | null;
  back?: boolean;
  lit?: boolean;
  /** Manual debugging: the deck opens what can be done with it by hand. */
  manual?: boolean;
}) {
  const t = useT();
  const browsable = zone !== "deck" && count > 0;
  const open = browsable ? () => openZone({ player: side.id, zone }) : manual && zone === "deck" ? () => openManual({ kind: "deck", player: side.id }) : undefined;
  return (
    <div
      className={`sve-pile${open ? " sve-pile-browsable" : ""}${lit ? " sve-pile-action" : ""}`}
      data-zone={`${side.id}:${zone}`}
      role={open ? "button" : undefined}
      title={t(PILE_LABELS[zone])}
      onClick={open}
      data-testid={zone === "deck" ? `deck-${side.id}` : undefined}
    >
      {count > 0 && top ? <CardTile card={top} side={side} className="sve-slot-card" /> : null}
      {count > 0 && !top && back ? <div className={`sve-slot-back sve-card-back${zone === "evolveDeck" ? " sve-card-back-evolve" : ""}`} /> : null}
      {count > 0 ? <span className="sve-pile-count">{count}</span> : null}
    </div>
  );
}

/**
 * A pile whose order the rules don't track (CR 4.9.2, 4.10.2): on top is the last card as this screen shows them
 * (pile-order.ts), the one put there last unless the person put another there.
 */
function ArrangedPile({ update, side, zone, back, lit }: { update: GameUpdate; side: PlayerSideView; zone: ArrangedZone; back?: boolean; lit: boolean }) {
  const cards = arranged<CardView | HiddenCardView>(side[zone], usePileOrder(update, side.id, zone));
  const top = cards[cards.length - 1];
  return <Pile side={side} zone={zone} count={cards.length} top={top && !top.hidden ? top : null} back={back} lit={lit} />;
}

const PILE_LABELS = { deck: "game.deck", cemetery: "game.cemetery", banished: "game.banished", evolveDeck: "game.evolveDeck" } as const;

/**
 * One player's playmat: the picture's pieces (layout.ts), the leader and the piles at their spots, the field's slots above
 * the line and the EX area's below. On a phone (no player panels beside the mats) the trigger zone is on the mat's spare spot.
 */
function Mat({ update, side, opponent, marks, slots, phone }: { update: GameUpdate; side: PlayerSideView; opponent: boolean; marks: Map<CardId, CardMark>; slots: Slots; phone: boolean }) {
  const t = useT();
  const catalog = useApp((s) => s.catalog);
  // Cross Craft: the second leader, shown behind the one the engine plays with (GameOptions.secondLeaders).
  const secondPrinting = update.secondLeaders[side.id];
  const second = secondPrinting ? catalog?.printing(secondPrinting) : undefined;
  const browseLeaders = () => openZone({ player: side.id, zone: "leader" });
  // The cards linked to a follower (CR 14.2.1.1, 14.4.9.2, 14.5.2.2, CR JP 14.6.4.1): shown under it.
  const linked = [...side.raceZone, ...side.driveZone, ...side.equipmentZone, ...side.uncapZone];
  const decision = update.decision?.decision;
  const lit = (cards: readonly (CardView | HiddenCardView)[]) => cards.some((c) => !c.hidden && actionsFor(decision, c.id).length > 0);
  const at = (zone: PileZone, content: ReactNode) => (
    <div className={`sve-mat-zone sve-mat-${zone}`} style={rectStyle(pileRect(zone, opponent))}>
      {content}
    </div>
  );
  const fieldCard = (card: CardView | HiddenCardView) => {
    const attached = card.hidden ? [] : linked.filter((l) => l.linkedTo === card.id);
    return (
      <TableCard key={card.id} update={update} card={card} side={side} marks={marks}>
        {attached.length > 0 ? (
          <div className="sve-attached">
            {attached.map((a) => (
              <TableCard key={a.id} update={update} card={a} side={side} marks={marks} size="small" />
            ))}
          </div>
        ) : null}
      </TableCard>
    );
  };
  const exCard = (card: CardView | HiddenCardView) => <TableCard key={card.id} update={update} card={card} side={side} marks={marks} className="sve-ex-card" />;
  // A row's cards in their slots; the slot a waiting card may take lights up (the waiting card's own slot too).
  const row = (zone: SlotZone, show: (card: CardView | HiddenCardView) => ReactNode) => {
    const cards = side[zone];
    const key = rowKey(side.id, zone);
    const ids = slots.rows[key] ?? EMPTY_ROW;
    const byId = new Map(cards.map((c) => [c.id, c]));
    const waiting = slots.waiting[0];
    const choosing = waiting !== undefined && ids.includes(waiting);
    return (
      <>
        <div className="sve-mat-row-zone" style={rectStyle(rowRect(zone, opponent))} data-zone={`${side.id}:${zone}`} />
        {cards.every((c) => ids.includes(c.id)) ? (
          ids.map((id, i) => {
            const card = id === null ? undefined : byId.get(id);
            const choosable = choosing && (id === null || id === waiting);
            return (
              <div
                key={i}
                className={`sve-slot sve-${zone}-slot${choosable ? " sve-slot-choosable" : ""}${id !== null && id === waiting ? " sve-slot-waiting" : ""}`}
                style={rectStyle(slotRect(zone, i, opponent))}
                data-slot={i}
              >
                {card ? show(card) : null}
                {choosable ? <div className="sve-slot-pick" role="button" title={t("table.slotHere")} onClick={() => chooseSlot(i)} data-testid={`slot-${zone}-${i}`} /> : null}
              </div>
            );
          })
        ) : (
          <div className={`sve-mat-row sve-${zone}-row`} style={rectStyle(rowRect(zone, opponent))}>
            {cards.map(show)}
          </div>
        )}
      </>
    );
  };
  // The evolve deck shows the card that last went into it face up (cards join a zone at its end), else its back.
  const lastFaceUp = [...side.evolveDeck].reverse().find((c): c is CardView => !c.hidden && c.faceUp) ?? null;
  return (
    <div className={`sve-mat ${opponent ? "sve-mat-opponent" : "sve-mat-own"}`} data-drop={opponent ? undefined : "play"} data-player={side.id}>
      <div className="sve-mat-picture">
        {PIECES.map((piece, i) => (
          <div key={i} className={`sve-mat-piece sve-mat-piece-${piece.kind}`} style={pieceStyle(piece)} />
        ))}
      </div>
      {at(
        "leader",
        side.leader ? (
          <div className={`sve-leader-stack${second ? " sve-leader-two" : ""}`} data-testid={`leader-${side.id}`}>
            {second ? (
              <div className="sve-leader-second" role="button" title={t("game.leader")} onClick={browseLeaders}>
                <CardTile info={{ def: second.id, printing: secondPrinting }} className="sve-slot-card" />
              </div>
            ) : null}
            <TableCard update={update} card={side.leader} side={side} marks={marks} className="sve-slot-card sve-leader-card" onClick={second ? browseLeaders : undefined}>
              <span className="sve-leader-defense" title={t("game.defense")}>
                {side.leaderDefense}
              </span>
            </TableCard>
            {second ? <span className="sve-pile-count">2</span> : null}
          </div>
        ) : null,
      )}
      {at("deck", <Pile side={side} zone="deck" count={side.deckCount} back manual={update.manual !== null} />)}
      {at("cemetery", <ArrangedPile update={update} side={side} zone="cemetery" lit={lit(side.cemetery)} />)}
      {at("banished", <ArrangedPile update={update} side={side} zone="banished" back lit={lit(side.banished)} />)}
      {at(
        "evolveDeck",
        <Pile side={side} zone="evolveDeck" count={side.evolveDeck.length} top={lastFaceUp} back lit={lit(side.evolveDeck)} />,
      )}
      {row("field", fieldCard)}
      {row("ex", exCard)}
      {phone && side.triggerZone.length > 0 ? (
        <div className="sve-mat-zone sve-mat-trigger" style={rectStyle(spareRect(opponent))} data-zone={`${side.id}:triggerZone`} title={t("game.trigger")}>
          {side.triggerZone.map((c) => (
            <TableCard key={c.id} update={update} card={c} side={side} marks={marks} className="sve-slot-card" />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Where the cards of a hand drawn face up at once stand (animation/reveal.ts: several revealed by one effect, searched
 * together): side by side, none over another, each wholly seen — in a row centred where they are in the hand (`indices`,
 * whose places are `step` apart, `cardWidth` wide), kept within the hand's room (`room` wide, centred on the hand's
 * `handWidth`). Each is as wide as a card revealed alone, or narrower when the room can't hold them all. In CSS terms, as a
 * theme may set that width (--sve-reveal-width): the card's own --sve-card-width (styles/app.css .sve-reveal-row).
 */
function revealRow(indices: readonly number[], step: number, cardWidth: number, handWidth: number, room: number) {
  const n = indices.length;
  const center = indices.reduce((sum, i) => sum + i * step + cardWidth / 2, 0) / n;
  const [lo, hi] = [(handWidth - room) / 2, (handWidth + room) / 2];
  const w = "var(--sve-card-width)";
  const first = `clamp(${lo}px, ${center}px - ${n} * ${w} / 2, ${hi}px - ${n} * ${w})`;
  return {
    place: (k: number): CSSProperties | undefined =>
      k < 0 ? undefined : ({ left: `calc(${first} + ${k} * ${w})`, "--sve-reveal-fit": `${room / n}px` } as CSSProperties),
  };
}

/**
 * A hand outside the mat: yours fanned (a card rises under the pointer), the opponent's backs turned around. On a phone held
 * sideways (`folding`) your hand is folded small in a corner, its cards covered by a button that spreads it (phone/hand.ts);
 * spread, its large cards stand in a row along the bottom of the screen (styles/phone.css) and are played as anywhere else.
 */
function HandStrip({
  update,
  side,
  opponent,
  marks,
  layout,
  folding = false,
  spread = false,
}: {
  update: GameUpdate;
  side: PlayerSideView;
  opponent: boolean;
  marks: Map<CardId, CardMark>;
  layout: TableLayout;
  folding?: boolean;
  spread?: boolean;
}) {
  const t = useT();
  const { animations } = useSettings();
  // As this screen draws it (game/hand-order.ts): a replay being watched, as the game has it.
  const hand = useShownHand(update.watch ? null : update.seed, side.id);
  const cards = arranged(side.hand, hand.order);
  const n = cards.length;
  const cardWidth = opponent ? layout.opponentHandCardWidth : layout.handCardWidth;
  const gap = cardWidth * 0.06;
  const natural = n * cardWidth + Math.max(0, n - 1) * gap;
  const step = n > 1 && natural > layout.handWidth ? (layout.handWidth - cardWidth) / (n - 1) : cardWidth + gap;
  const mid = (n - 1) / 2;
  // A phone's hands lie flat: no fan. Spread, all the cards fit the screen's width (6 pixels apart, 8 at each end).
  const flat = opponent || layout.compact;
  const screen = layout.matWidth + 2 * layout.sideWidth;
  const spreadWidth = Math.max(40, Math.min(layout.handOpenCardWidth, (screen - 16 - 6 * Math.max(0, n - 1)) / Math.max(1, n)));
  // Cards put into a hand in public, being shown (animation/reveal.ts): one hidden here is drawn face up meanwhile.
  const shown = useShownCards();
  // Several drawn face up at once stand side by side, none over another, so that each is wholly seen (revealRow).
  const facing = cards.flatMap((card, i) => {
    const s = shown.get(card.id);
    return s && card.hidden && s.phase !== "down" ? [i] : [];
  });
  const row = facing.length > 1 && !spread ? revealRow(facing, step, cardWidth, n > 0 ? step * (n - 1) + cardWidth : 0, layout.handWidth) : null;
  return (
    <div
      className={`sve-hand-strip ${opponent ? "sve-hand-opponent" : "sve-hand-own"}${hand.arranging && animations ? " sve-hand-arranging" : ""}`}
      data-zone={`${side.id}:hand`}
      data-spread={spread ? "" : undefined}
      style={spread ? ({ "--hand-spread-card-width": `${spreadWidth}px` } as CSSProperties) : undefined}
    >
      <div className="sve-hand-cards" style={spread ? undefined : { width: n > 0 ? step * (n - 1) + cardWidth : 0 }}>
        {cards.map((card, i) => {
          const tilt = flat ? 0 : (i - mid) * Math.min(2.5, 20 / Math.max(n, 1));
          const sink = flat ? 0 : (i - mid) ** 2 * Math.min(1.2, 10 / Math.max(n, 1));
          const className = opponent ? "sve-hand-card sve-card-opponent" : "sve-hand-card";
          const style = { ...(spread ? {} : { left: i * step }), zIndex: i + 1, "--fan-tilt": `${tilt}deg`, "--fan-sink": `${sink}px` } as CSSProperties;
          const s = shown.get(card.id);
          if (s && card.hidden && s.phase !== "down") {
            const place = row?.place(facing.indexOf(i));
            const look = `${className} sve-card-revealed sve-reveal-${s.phase}${place ? " sve-reveal-row" : ""}`;
            return <CardTile key={card.id} info={s.card} cardId={card.id} className={look} style={place ? { ...style, ...place } : style} />;
          }
          const showing = !s ? "" : s.phase === "down" ? " sve-reveal-down" : s.phase === "shake" ? " sve-card-searched" : "";
          return <TableCard key={card.id} update={update} card={card} side={side} marks={marks} className={className + showing} style={style} />;
        })}
      </div>
      {folding && !spread && n > 0 ? (
        <button type="button" className="sve-hand-spread" onClick={() => setHandOpen(true)} title={t("game.handSpread")} aria-label={t("game.handSpread")} data-testid="hand-spread" />
      ) : null}
    </div>
  );
}

/** Beside a mat: who plays it, leader defense, play points, evolution points, hand and deck sizes, the trigger zone. */
function PlayerPanel({ update, side, opponent, marks }: { update: GameUpdate; side: PlayerSideView; opponent: boolean; marks: Map<CardId, CardMark> }) {
  const t = useT();
  const catalog = useApp((s) => s.catalog);
  const active = update.view.activePlayer === side.id && update.view.phase !== "over";
  // What the deck is built on: its universe (CR 6.1.1.5.2), else, in a format, its leaders' classes (Cross Craft: two).
  const basis = deckBasis(update, side, catalog ?? null, t);
  const deciding = update.waitingFor === side.id;
  const you = side.id === update.perspective && update.controllers[side.id] === "human";
  // Manual debugging: the panel opens the player's points and tokens.
  const manual = update.manual !== null;
  return (
    <div
      className={`sve-player-panel ${opponent ? "sve-player-opponent" : "sve-player-own"}${active ? " sve-active" : ""}${deciding ? " sve-deciding" : ""}${manual ? " sve-manual-target" : ""}`}
      onClick={manual ? () => openManual({ kind: "player", player: side.id }) : undefined}
      data-testid={`player-panel-${side.id}`}
    >
      <div className="sve-player-name">
        {playerLabel(side.id, update, t)}
        {you ? ` · ${t("game.you")}` : ""}
      </div>
      {basis ? (
        <div className="sve-player-basis" data-testid={`player-basis-${side.id}`}>
          {basis}
        </div>
      ) : null}
      <div className="sve-player-defense" title={t("game.defense")}>
        {side.leaderDefense}
      </div>
      <div className="sve-player-pp" title={t("game.pp")}>
        <span className="sve-player-label">{t("game.pp")}</span>
        <strong>{side.playPoints}</strong>
        <span>/{side.maxPlayPoints}</span>
      </div>
      <div className="sve-player-points">
        <span title={t("game.ep")}>
          {t("game.ep")} <strong>{side.evolutionPoints}</strong>
        </span>
        <span title={t("game.sep")}>
          {t("game.sep")} <strong>{side.superEvolutionPoints}</strong>
        </span>
      </div>
      <div className="sve-player-counts">
        {t("game.hand")} {side.hand.length} · {t("game.deck")} {side.deckCount}
      </div>
      <PlayerTotalTime update={update} player={side.id} />
      {side.triggerZone.length > 0 ? (
        <div className="sve-trigger" data-zone={`${side.id}:triggerZone`}>
          <span className="sve-zone-label">{t("game.trigger")}</span>
          {side.triggerZone.map((c) => (
            <TableCard key={c.id} update={update} card={c} side={side} marks={marks} size="small" />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * `phone`: a phone's table, whose players and center (the status and the buttons) are the game screen's (game/phone/).
 * Held sideways ("landscape", LandscapeChrome.tsx lays its columns over the table): the mats take the whole height, and your
 * hand folds in a corner (phone/hand.ts). Held upright ("portrait", PortraitChrome.tsx puts bars above and below): the mats
 * take the width, your hand a row under them.
 */
export function Table({
  update,
  onNewGame,
  onMenu,
  onReplays,
  phone = null,
}: {
  update: GameUpdate;
  onNewGame: () => void;
  onMenu: () => void;
  onReplays: () => void;
  phone?: Exclude<TableMode, "wide"> | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const layout = useTableLayout(ref, phone ?? "wide");
  const folding = phone === "landscape";
  const spread = useHandOpen() && folding;
  const marks = useMarks(update);
  const slots = useSlots(update);
  const catalog = useApp((s) => s.catalog);
  const { cardLang } = useSettings();
  const t = useT();
  const me = update.perspective;
  const opponent = opponentOf(me);
  const view = update.view;
  // The card waiting for its slot (choose card spots by hand).
  const waiting = slots.waiting[0] !== undefined ? findCard(view, slots.waiting[0]) : null;
  const placing = waiting ? cardName(catalog?.def(waiting.def), cardLang, waiting.name) : null;
  // A phone shows the center's prompt outside the table (its columns or bars).
  useEffect(() => setPlacingName(phone !== null ? placing : null), [phone, placing]);
  const vars = {
    "--mat-width": `${layout.matWidth}px`,
    "--mat-height": `${layout.matHeight}px`,
    "--sve-card-base": `${layout.cardWidth}px`,
    "--hand-height": `${layout.handHeight}px`,
    "--opponent-hand-height": `${layout.opponentHandHeight}px`,
    "--hand-card-width": `${layout.handCardWidth}px`,
    "--opponent-hand-card-width": `${layout.opponentHandCardWidth}px`,
    "--side-width": `${layout.sideWidth}px`,
    "--hand-open-card-width": `${layout.handOpenCardWidth}px`,
  } as CSSProperties;
  return (
    <div
      className="sve-table"
      ref={ref}
      style={vars}
      data-compact={layout.compact ? "" : undefined}
      data-phone={phone ?? undefined}
      data-hand-spread={spread ? "" : undefined}
    >
      <HandStrip update={update} side={view.players[opponent]} opponent marks={marks} layout={layout} />
      <div className="sve-mats">
        <Mat update={update} side={view.players[opponent]} opponent marks={marks} slots={slots} phone={phone !== null} />
        <Mat update={update} side={view.players[me]} opponent={false} marks={marks} slots={slots} phone={phone !== null} />
        {phone !== null ? null : (
          <>
            <PlayerPanel update={update} side={view.players[opponent]} opponent marks={marks} />
            <PlayerPanel update={update} side={view.players[me]} opponent={false} marks={marks} />
            <CenterLine update={update} placing={placing} />
          </>
        )}
        {view.resolution.length > 0 ? (
          <div className="sve-resolution-zone" data-zone="resolution" title={t("game.resolution")}>
            {view.resolution.map((c) => (
              <CardTile key={c.id} card={c} side={view.players[c.controller]} size="large" mark={marks.get(c.id) ?? null} />
            ))}
          </div>
        ) : null}
      </div>
      <HandStrip update={update} side={view.players[me]} opponent={false} marks={marks} layout={layout} folding={folding} spread={spread} />
      <AttackArrow update={update} />
      <DragLayer update={update} />
      <CardMenu update={update} />
      <ManualDialog update={update} />
      <DecisionDialog key={update.inputCount} update={update} />
      <QuickAnnouncement update={update} />
      <LookedCards update={update} />
      <TurnOrderNotice update={update} />
      <DiceRoll update={update} />
      <EndMainConfirm update={update} />
      <ResultOverlay update={update} onNewGame={onNewGame} onMenu={onMenu} onReplays={onReplays} />
    </div>
  );
}
