import type { CardDatabase } from "../../data/database";
import { MAGICAL_ITEM } from "../../data/universes";
import type { CardType, DefId, PrintingId } from "../../model/card";
import { opponentOf, type CardId, type PlayerId } from "../../model/ids";
import type { CardInstance, GameState, PlayerZone, UncapKind, ZoneName } from "../../model/state";
import type { CardMove, MoveCause, MoveReason } from "../../events/types";
import { EngineError } from "../errors";
import type { G } from "../runtime/context";
import { getCard, keepDeparted, nextSeq, type Env } from "./access";
import { activeScript, characteristics, grantedAbilitiesOf, namesOf, passiveSources, typeAndTraits } from "./characteristics";
import { effectInForce } from "./effects";
import { forgetZone, seenBy } from "./knowledge";
import { thisTurn } from "./turn-counts";
import { cardVisibleTo } from "../../view/visibility";

/**
 * Low-level zone movement. No decisions, no limit checks: callers that need CR 4.4.4.2 /
 * 4.8.3.2 (zone limits) or replacement choices use the procedures in engine/actions.
 */

export interface MoveSpec {
  card: CardId;
  to: PlayerZone | "resolution";
  /** Player whose zone receives the card. Default: the card's owner (CR 4.1.6). */
  player?: PlayerId;
  /**
   * Required when moving into a deck (CR 4.5.2.1 top / bottom), or a position counted from the
   * top (0 = top); with fewer cards it goes to the bottom (CR 4.1.3.1).
   */
  position?: "top" | "bottom" | number;
  /** Default: faceup in public zones, facedown otherwise (CR 4.2.3.3). */
  faceUp?: boolean;
  /** CR 2.14.3 — put a double-faced card into the evolve zone with its back face visible. */
  backFace?: boolean;
  /** Default: reserved (CR 4.2.2.3). */
  engaged?: boolean;
  /**
   * Keep persistent effects applied to the card (CR 4.8.3.3 EX area -> field,
   * 10.6.2.1.3 EX area -> resolution zone, 10.6.2.8.1.1 resolution zone -> field).
   * Otherwise they end, because the moved card is a new card (CR 4.1.4, 10.9.2).
   */
  keepEffects?: boolean;
  /**
   * Keep the card's counters (CR 10.6.2.1.3 EX area -> resolution zone, 10.6.2.8.1.1 resolution
   * zone -> field). A card moved from the EX area directly onto the field keeps its effects
   * (CR 4.8.3.3) and its counters (BP03-102 ruling) without asking.
   */
  keepCounters?: boolean;
  /** Overrides the batch's reason for this card (e.g. rules handling destroys some cards and
   *  moves others to the cemetery in the same simultaneous step, CR 11.1.3). */
  reason?: MoveReason;
  /**
   * A change of control (CR 5.22; the equipment and treasures of a stolen follower, 11.11.2, CR JP 11.12.2): the card goes to the same
   * zone of the other player. It isn't a new card (5.22.4): see `underNewControl`.
   */
  keepState?: boolean;
  /** The card whose ability moves it (CardMove.cause). */
  cause?: MoveCause;
  /** Link the moved card to this card on the field (a race-zone, drive-zone, equipment or uncap-zone card, CR 14). */
  linkTo?: CardId;
  /** A treasure moved into the uncap zone: what it does to the card it is linked to (CR JP 14.6.4.1 / JP 14.6.4.2). */
  uncaps?: readonly UncapKind[];
}

/** CR 4.2.3.3 — default faceup state per zone. */
const DEFAULT_FACE_UP: Readonly<Record<ZoneName, boolean>> = {
  leader: true,
  deck: false,
  hand: false,
  field: true,
  ex: true,
  cemetery: true,
  banished: true, // CR 4.10.2
  evolveDeck: false,
  evolveZone: true, // CR 4.12.2 public
  raceZone: true, // CR 4.13.2 public
  driveZone: true, // CR 4.14.2 public
  triggerZone: true, // CR 4.15.2 public
  equipmentZone: true, // CR 4.16.2 public
  uncapZone: true, // CR JP 4.17.2 public
  resolution: true, // CR 4.11.2 public
};

/**
 * CR 9.1.4 — may a token of this type exist in this zone? Followers and amulets: EX area, field,
 * resolution zone (9.1.4.1); crests: only the EX area (9.1.4.2); spells: EX area, resolution zone
 * (9.1.4.3); equipment: only the equipment zone (14.5.2.1.1); treasures: the EX area and the uncap zone
 * (CR JP 14.6.1.1.2).
 */
export function tokenMayExist(type: CardType, zone: ZoneName): boolean {
  if (type === "crest") return zone === "ex";
  if (type === "equipment") return zone === "equipmentZone";
  if (type === "treasure") return zone === "ex" || zone === "uncapZone";
  if (type === "spell") return zone === "ex" || zone === "resolution";
  return zone === "ex" || zone === "field" || zone === "resolution";
}
/** CR 9.2.2 — zones an advanced card can stay in; anywhere else it goes to the evolve deck faceup. */
const ADVANCED_ZONES: readonly ZoneName[] = ["field", "ex", "resolution", "evolveDeck"];

function zoneList(state: GameState, player: PlayerId, zone: ZoneName): CardId[] {
  return zone === "resolution" ? state.resolution : state.players[player].zones[zone];
}

function detach(state: GameState, card: CardInstance): void {
  const list = zoneList(state, card.controller, card.zone);
  const i = list.indexOf(card.id);
  if (i < 0) throw new EngineError(`card ${card.id} is not in its zone ${card.zone}`);
  list.splice(i, 1);
}

function attach(state: GameState, card: CardInstance, position: MoveSpec["position"]): void {
  const list = zoneList(state, card.controller, card.zone);
  if (card.zone === "deck") {
    if (position === undefined) throw new EngineError("moving a card into a deck needs a position");
    if (position === "top") list.unshift(card.id);
    else if (typeof position === "number") list.splice(Math.min(position, list.length), 0, card.id); // CR 4.1.3.1
    else list.push(card.id);
  } else {
    list.push(card.id);
  }
  state.cards[card.id] = card;
}

/**
 * Where a card put into a deck went, for its move (`ZoneRef.position`): the top or the bottom (CR 4.5.2.1), or its place
 * counted from the top when an effect said a number (CR 4.1.3.1: with fewer cards, the bottom). Nothing for other zones.
 */
function deckPlace(state: GameState, card: CardInstance, spec: MoveSpec): { position?: "top" | "bottom" | number } {
  if (card.zone !== "deck" || spec.position === undefined) return {};
  if (typeof spec.position !== "number") return { position: spec.position };
  return { position: zoneList(state, card.controller, "deck").indexOf(card.id) };
}

function freshInstance(
  state: GameState,
  printing: PrintingId,
  def: DefId,
  owner: PlayerId,
  controller: PlayerId,
  zone: ZoneName,
  opts: { faceUp?: boolean | undefined; engaged?: boolean | undefined; backFace?: boolean | undefined },
): CardInstance {
  const seq = nextSeq(state);
  return {
    id: `c${seq}`,
    printing,
    def,
    owner,
    controller,
    zone,
    engaged: opts.engaged ?? false,
    faceUp: opts.faceUp ?? DEFAULT_FACE_UP[zone],
    // CR 2.14.2.1 / 2.14.3 — the back face is visible only where rules or effects put it so.
    backFace: (opts.backFace ?? false) && (zone === "evolveZone" || zone === "field"),
    zoneSeq: seq,
    damage: 0,
    enteredFieldTurn: zone === "field" ? state.turn : null,
    evolvedTurn: null,
    evolvedWith: null,
    superEvolved: false,
    counters: {},
    abilityUses: {},
    playedFrom: null,
    enteredFrom: null,
  };
}

/**
 * CR 5.22.4 — a card whose control changes isn't newly put onto the field and keeps all its information and states: damage, counters,
 * evolution, the uses of its abilities, how it came onto the field, effects (10.9.2), links (lost only when it leaves the field, 14.2.1.3)
 * — and what names it goes on meaning it: pending abilities and delayed triggers (BP03-109 rulings), what happened this turn. It
 * gets a new id, as by every move, which takes the place of the old one in the whole state.
 */
function underNewControl(state: GameState, old: CardInstance, controller: PlayerId): CardInstance {
  const card: CardInstance = { ...old, id: `c${nextSeq(state)}`, controller };
  if (card.zone === "field") card.controlChangedTurn = state.turn; // CR 8.4.2.1
  const rename = (x: object): void => {
    for (const [key, value] of Object.entries(x)) {
      if (value === old.id) (x as Record<string, unknown>)[key] = card.id;
      else if (value !== null && typeof value === "object") rename(value);
    }
  };
  rename(state);
  return card;
}

/** CR 13.3.2.2 — a card with Stack is put onto the field with one Stack counter. */
function initFieldCounters(g: G, card: CardInstance): void {
  if (card.zone === "field" && g.scripts[card.def]?.keywords?.includes("stack")) card.counters.stack = 1;
}

/**
 * CR 13.3.2.2 — "When this card would leave the field, if it has any Stack counters on it,
 * remove one instead, and this card remains on the field." Returns true if the move of
 * `card` is replaced.
 */
function stackReplacesLeaving(g: G, card: CardInstance, to: ZoneName): boolean {
  if (card.zone !== "field" || to === "field") return false;
  const n = card.counters.stack ?? 0;
  if (n <= 0 || !characteristics(g, card.id).keywords.includes("stack")) return false;
  card.counters.stack = n - 1;
  g.emit({ type: "countersChanged", card: card.id, counter: "stack", count: n - 1 });
  return true;
}

/**
 * CR 9.1.5.1.3 — a crest is not moved into an EX area that already has a crest with the same name
 * (nor a second one with the same name moved there by the same process).
 */
function withoutDuplicateCrests(g: G, specs: readonly MoveSpec[]): MoveSpec[] {
  const taken = new Map<PlayerId, Set<string>>();
  const namesIn = (p: PlayerId): Set<string> => {
    let names = taken.get(p);
    if (!names) {
      names = new Set(crestNames(g, g.state.players[p].zones.ex));
      taken.set(p, names);
    }
    return names;
  };
  return specs.filter((spec) => {
    const c = getCard(g.state, spec.card);
    const def = g.db.get(c.def);
    if (def.type !== "crest" || spec.to !== "ex") return true;
    const names = namesIn(spec.player ?? c.owner);
    if (names.has(def.name)) return false;
    names.add(def.name);
    return true;
  });
}

/** The names of the crests among these cards (CR 9.1.5.1). */
export function crestNames(g: { state: GameState; db: CardDatabase }, cards: readonly CardId[]): string[] {
  const out: string[] = [];
  for (const id of cards) {
    const def = g.db.get(getCard(g.state, id).def);
    if (def.type === "crest") out.push(def.name);
  }
  return out;
}

/**
 * CR 10.10.1 — "If an enemy follower would be put from the field into the cemetery, banish it
 * instead" (BP18-061, while a card with it is on the other side's field): the move goes to the
 * banished zone, so it is not a destruction or a burial (10.10.1.1) and Last Words don't trigger
 * (ruling). A follower that can't be banished by abilities goes to the cemetery (CR 1.3.3; ruling).
 */
function banishInsteadOfCemetery(g: G, spec: MoveSpec): MoveSpec {
  if (spec.to !== "cemetery") return spec;
  const c = getCard(g.state, spec.card);
  if (c.zone !== "field" || characteristics(g, c.id).type !== "follower") return spec;
  if (activeScript(g, c.id)?.cannotBeBanishedByAbilities) return spec;
  const replacing = passiveSources(g, opponentOf(c.controller)).some(
    (id) => activeScript(g, id)?.field?.banishesEnemyFollowersInsteadOfCemetery === true,
  );
  return replacing ? { ...spec, to: "banished", reason: "banish" } : spec;
}

/**
 * CR 10.6.2.1 — runs `check` on the game as it is once `card` has been revealed and moved to the resolution zone to be
 * played by `player`. What playing it decides after that move (10.6.2.2 choices, 10.6.2.3 targets, 10.6.2.5 the cost,
 * 10.6.2.6 the field) is checked on the same game, so only plays that can be carried out are offered (10.6.2.1.2). A card
 * being played isn't in the zone it is played from (BP01-053, BP18-046 rulings: it doesn't count for that zone; DSD01a-014
 * Q2: it can't pay its own additional cost).
 * The move is moveCards' "play" move, made in place for the time of the check and undone afterwards, also when `check`
 * throws: the card leaves its zone and waits in the resolution zone as the new card it becomes (4.1.4: no counters, ability
 * uses or effects but those it had in the EX area, 10.6.2.1.3; controlled by the player playing it; it remembers where it
 * is played from, 5.5.3). It keeps its id meanwhile: nothing outside it refers to the new card yet. `check` only reads
 * (plain code: nothing else runs during it). A card already in the resolution zone is checked where it is.
 */
export function withCardInResolution<T>(g: Env, card: CardId, player: PlayerId, check: (g: Env) => T): T {
  const { state } = g;
  const old = state.cards[card];
  if (!old || old.zone === "resolution") return check(g);
  const list = zoneList(state, old.controller, old.zone);
  const at = list.indexOf(card);
  if (at < 0) throw new EngineError(`card ${card} is not in its zone ${old.zone}`);
  const { seq, effects } = state;
  const fromEx = old.zone === "ex";
  const played: CardInstance = { ...freshInstance(state, old.printing, old.def, old.owner, player, "resolution", {}), id: card, playedFrom: old.zone };
  if (fromEx && Object.keys(old.counters).length > 0) played.counters = { ...old.counters };
  list.splice(at, 1);
  state.resolution.push(card);
  state.cards[card] = played;
  if (!fromEx && effects.some((e) => e.target === card)) state.effects = effects.filter((e) => e.target !== card);
  try {
    return check(g);
  } finally {
    state.seq = seq;
    state.effects = effects;
    state.cards[card] = old;
    state.resolution.splice(state.resolution.lastIndexOf(card), 1);
    list.splice(at, 0, card);
  }
}

/**
 * Move cards simultaneously. Each moved card becomes a new card object with a new id
 * (CR 4.1.4). Emits one `cardsMoved` event, so automatic abilities see all moves of the
 * batch together (CR 10.7.4.2). Tokens that land in a zone where they cannot exist are
 * eliminated right after the move (CR 9.1.4.4).
 * Returns the moves, in spec order: not those that Stack replaced (CR 13.3.2.2, the card stays), and
 * a card banished instead of being put into the cemetery (10.10.1) as it was moved.
 */
export function performMoves(g: G, allSpecs: readonly MoveSpec[], reason: MoveReason): CardMove[] {
  const { state } = g;
  const specs = withoutDuplicateCrests(
    g,
    allSpecs.filter((s) => !stackReplacesLeaving(g, getCard(state, s.card), s.to)).map((s) => banishInsteadOfCemetery(g, s)),
  );
  if (specs.length === 0) return [];
  // Look-back information is captured before anything moves (CR 10.7.4.1).
  const olds = specs.map((s) => getCard(state, s.card));
  // Who can tell which card each one is (knowledge.ts): it is in their sight now, or they know it and it is taken by its place
  // (a draw takes the top card, CR 5.10.1) or out of their own zone (they handle their own cards).
  const PLAYERS = [0, 1] as const;
  const follows = olds.map((c, i) =>
    PLAYERS.map((p) => seenBy(state, c, p) || (c.knownBy?.includes(p) === true && ((specs[i]!.reason ?? reason) === "draw" || c.controller === p))),
  );
  // CR 4.1.5, 4.1.5.1 — several cards put into one deck at once: their order is decided, unseen by the others, by the
  // deck's owner, or by the cards' controller when they come from a public zone. Only a player who controlled every one of
  // them keeps knowing which is where (a batch of several players' cards: nobody).
  const intoDeck = new Map<PlayerId, { count: number; controllers: Set<PlayerId> }>();
  specs.forEach((s, i) => {
    if (s.to !== "deck") return;
    const deck = s.player ?? olds[i]!.owner;
    const entry = intoDeck.get(deck) ?? { count: 0, controllers: new Set<PlayerId>() };
    entry.count += 1;
    entry.controllers.add(olds[i]!.controller);
    intoDeck.set(deck, entry);
  });
  const visibleAfter: boolean[][] = [];
  const fieldInfos = olds.map((c) => (c.zone === "field" ? characteristics(g, c.id) : null));
  // A card discarded, as it was in the hand (TurnCounts.discardedCards, CR 10.7.4.1).
  const discardedInfos = olds.map((c, i) =>
    (specs[i]!.reason ?? reason) === "discard" ? { names: namesOf(g, c.id), ...typeAndTraits(g, c.id) } : null,
  );
  const fieldTypes = fieldInfos.map((info) => info?.type ?? null);
  const befores = olds.map((c) => {
    const onField = c.zone === "field" ? characteristics(g, c.id) : null;
    const before: NonNullable<CardMove["before"]> = {
      abilityDef: onField ? onField.def.id : c.def,
      controller: c.controller,
      counters: { ...c.counters },
      // Every name it had there, e.g. "this follower's name is also Ghost" (CR 10.7.4.1.2).
      names: onField ? [...onField.names] : [g.db.get(c.def).name],
    };
    if (onField) before.keywords = [...onField.keywords]; // BP06-090
    if (onField) {
      before.type = onField.type; // BP11-002 "a Mount card", BP12-088 "an amulet"
      before.traits = [...onField.traits];
      if (onField.attack !== null) before.attack = onField.attack; // BP22-025
      if (onField.defense !== null) before.defense = onField.defense;
    }
    const grants = onField ? grantedAbilitiesOf(g, c.id) : [];
    if (grants.length > 0) before.grants = grants; // BP07-038 a given Last Words
    if (onField && onField.abilitiesLostAt !== null) before.abilitiesLost = true; // BP05-061
    // "This follower doesn't deal damage" in force there (BP12-109 ruling on BP10-T01's Last Words).
    if (onField && state.effects.some((e) => e.target === c.id && e.change.kind === "cannotDealDamage" && effectInForce(state, e))) {
      before.noDamage = true;
    }
    return before;
  });

  const moves: CardMove[] = [];
  const eliminated: CardId[] = [];
  specs.forEach((spec, i) => {
    const old = olds[i]!;
    detach(state, old);
    delete state.cards[old.id];
    if (!spec.keepState) keepDeparted(state, old, fieldInfos[i]!); // its abilities may trigger with this move or be pending (CR 10.7.4.2, 10.7.7)
    const toPlayer = spec.player ?? old.owner;
    const card = spec.keepState ? underNewControl(state, old, toPlayer) : freshInstance(state, old.printing, old.def, old.owner, toPlayer, spec.to, spec);
    if (!spec.keepState) initFieldCounters(g, card);
    const exToField = old.zone === "ex" && spec.to === "field"; // CR 4.8.3.3, BP03-102 ruling
    if ((spec.keepCounters || exToField) && Object.keys(old.counters).length > 0) {
      card.counters = { ...card.counters, ...old.counters };
    }
    if (spec.linkTo !== undefined) card.linkedTo = spec.linkTo;
    if (spec.uncaps !== undefined) card.uncaps = [...spec.uncaps];
    // Nothing else of a card that moved zones stays: it is a new card (CR 4.1.4), so one that rode, went to the hand and came back
    // may ride again (CR 14.4.9.2 "this card this game" — the official answer on CP03-009, 2026-10).
    if (spec.to === "resolution" && (spec.reason ?? reason) === "play") {
      card.playedFrom = old.zone; // CR 5.5.3 the zone the card is played from
    } else if (spec.to === "field" && !spec.keepState) {
      card.enteredFrom = old.zone === "resolution" ? (old.playedFrom ?? old.zone) : old.zone;
      if (old.zone !== "resolution" || (spec.reason ?? reason) !== "resolve") card.enteredByAbility = true; // BP21-023
      if (spec.cause) card.enteredBy = { ...spec.cause }; // ECP01-006
    }
    attach(state, card, spec.position);
    visibleAfter.push(PLAYERS.map((p) => cardVisibleTo(card, p)));
    for (const p of PLAYERS) {
      if (!follows[i]![p] || visibleAfter[i]![p]) continue;
      const batch = spec.to === "deck" ? intoDeck.get(toPlayer)! : null;
      if (batch && batch.count >= 2 && !(batch.controllers.size === 1 && batch.controllers.has(p))) continue;
      card.knownBy = [...(card.knownBy ?? []), p];
    }

    if (spec.keepEffects || exToField) {
      for (const e of state.effects) if (e.target === old.id) e.target = card.id; // (after a change of control none names the old id)
    } else if (state.effects.some((e) => e.target === old.id)) {
      state.effects = state.effects.filter((e) => e.target !== old.id);
    }

    moves.push({
      card: old.id,
      newCard: card.id,
      def: old.def,
      printing: old.printing,
      owner: old.owner,
      from: { player: old.controller, zone: old.zone, faceUp: old.faceUp },
      to: { player: toPlayer, zone: spec.to, faceUp: card.faceUp, ...deckPlace(state, card, spec) },
      reason: spec.reason ?? reason,
      before: befores[i]!,
      ...(spec.cause ? { cause: spec.cause } : {}),
    });
    const printed = g.db.get(old.def);
    if (printed.token && !tokenMayExist(printed.type, spec.to)) eliminated.push(card.id); // CR 9.1.4.4
    // "This turn" counts for card conditions (turn-counts.ts).
    const why = spec.reason ?? reason;
    if (why === "discard") {
      const counts = thisTurn(state, old.controller);
      counts.discarded += 1; // CR 5.12
      const info = discardedInfos[i]!;
      counts.discardedCards.push({ names: [...info.names], type: info.type, traits: [...info.traits] }); // CP05-017
    }
    if (old.zone === "field" && spec.to === "hand") {
      const counts = thisTurn(state, old.controller);
      counts.returnedToHand += 1;
      const info = fieldInfos[i]!;
      counts.returnedCards.push({ names: [...info.names], type: info.type, traits: [...info.traits] }); // BP10-009
    }
    // Left the field (not a change of control): BP16-011, BP17-061.
    if (old.zone === "field" && spec.to !== "field") {
      const info = fieldInfos[i]!;
      thisTurn(state, old.controller).leftField.push({ names: [...info.names], type: info.type, traits: [...info.traits] });
    }
    // A follower destroyed: what it was on the field counts (CR 10.7.4.1.2, 5.25.1), as below.
    if (why === "destroy" && fieldTypes[i] === "follower") {
      thisTurn(state, old.controller).followersDestroyed += 1; // CR 5.6
    }
    // CR 14.3.2.1 — a Magical Item banished from the EX area (CP02-007).
    if (old.zone === "ex" && spec.to === "banished" && g.db.get(old.def).name === MAGICAL_ITEM) {
      thisTurn(state, old.controller).magicalItemsBanished += 1;
    }
    // A follower on the field (its current type, BP07-005 ruling) put into the cemetery.
    if (old.zone === "field" && spec.to === "cemetery" && fieldTypes[i] === "follower") {
      thisTurn(state, old.controller).followersToCemetery += 1;
    }
  });

  // A card that left a zone hidden from a player who couldn't tell which it was (not a draw: a draw takes the known top card):
  // they forget the cards of that zone it could have been (knowledge.ts).
  specs.forEach((spec, i) => {
    const old = olds[i]!;
    if (old.zone === "resolution" || (spec.reason ?? reason) === "draw") return;
    for (const p of PLAYERS) {
      if (!follows[i]![p]) forgetZone(state, old.controller, old.zone, p, visibleAfter[i]![p] ? old.def : undefined);
    }
  });
  g.emit({ type: "cardsMoved", moves });
  if (eliminated.length > 0) eliminateTokens(g, eliminated);
  // CR 9.2.2 — an advanced card moved anywhere else (a cemetery, hand, deck, banished) is put
  // into its owner's evolve deck faceup right after the move, before the rest of the process.
  const strays = moves.flatMap((m) => {
    const c = state.cards[m.newCard!];
    return c !== undefined && g.db.get(c.def).advanced === true && !ADVANCED_ZONES.includes(c.zone) ? [c.id] : [];
  });
  if (strays.length > 0) moveCards(g, strays.map((card) => ({ card, to: "evolveDeck", faceUp: true })), "rules");
  return moves;
}

/** Move cards simultaneously (`performMoves`); returns the new ids of the cards that moved, in spec order. */
export function moveCards(g: G, specs: readonly MoveSpec[], reason: MoveReason): CardId[] {
  return performMoves(g, specs, reason).map((m) => m.newCard!);
}

/** CR 9.1.3 — remove tokens from the game. */
export function eliminateTokens(g: G, ids: readonly CardId[]): void {
  for (const id of ids) {
    const c = getCard(g.state, id);
    detach(g.state, c);
    delete g.state.cards[id];
    if (g.state.effects.some((e) => e.target === id)) {
      g.state.effects = g.state.effects.filter((e) => e.target !== id);
    }
  }
  g.emit({ type: "tokensEliminated", cards: [...ids] });
}

export interface CreateSpec {
  def: DefId;
  player: PlayerId;
  to: "field" | "ex" | "equipmentZone";
  engaged?: boolean;
  /** An equipment token is linked to the follower that equips it (CR 14.5.2.2.2). */
  linkTo?: CardId;
}

/**
 * CR 9.1.2 — create tokens directly in a zone (owner and controller: that zone's player,
 * 9.1.2.1). Counts as being put into that zone (9.1.2.2). No limit checks here.
 */
export function createCards(g: G, specs: readonly CreateSpec[], reason: MoveReason): CardId[] {
  const moves: CardMove[] = [];
  const ids = specs.map((spec) => {
    const def = g.db.get(spec.def);
    const card = freshInstance(g.state, def.printings[0]!, def.id, spec.player, spec.player, spec.to, spec);
    if (spec.to === "field") card.enteredByAbility = true; // a summoned token (CR 5.5.2.1; BP21-023)
    if (spec.linkTo !== undefined) card.linkedTo = spec.linkTo;
    initFieldCounters(g, card);
    attach(g.state, card, undefined);
    moves.push({
      card: null,
      newCard: card.id,
      def: def.id,
      printing: card.printing,
      owner: spec.player,
      from: null,
      to: { player: spec.player, zone: spec.to, faceUp: card.faceUp },
      reason,
      before: null,
    });
    return card.id;
  });
  g.emit({ type: "cardsMoved", moves });
  return ids;
}

/**
 * Put a card into a zone while building a game state (CR 6.2.1.1–6.2.1.5, or a test
 * scenario). Not a game action: no events, no triggers. Decks are filled top to bottom.
 */
export function placeInitialCard(
  state: GameState,
  db: CardDatabase,
  printing: PrintingId,
  owner: PlayerId,
  zone: PlayerZone,
  opts: { engaged?: boolean; faceUp?: boolean; backFace?: boolean } = {},
): CardId {
  const def = db.ofPrinting(printing);
  const card = freshInstance(state, printing, def.id, owner, owner, zone, opts);
  attach(state, card, "bottom");
  return card.id;
}
