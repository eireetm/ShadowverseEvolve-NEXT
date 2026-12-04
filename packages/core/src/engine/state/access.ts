import type { CardDatabase } from "../../data/database";
import type { CardId, PlayerId } from "../../model/ids";
import type { CardInstance, DepartedCard, GameState, PlayerState, PlayerZone } from "../../model/state";
import type { ScriptRegistry } from "../../script/types";
import { EngineError } from "../errors";

/** The read-only part of the runtime context (G satisfies it). */
export interface Env {
  readonly state: GameState;
  readonly db: CardDatabase;
  readonly scripts: ScriptRegistry;
}

export function findCard(state: GameState, id: CardId): CardInstance | undefined {
  return state.cards[id];
}

export function getCard(state: GameState, id: CardId): CardInstance {
  const c = state.cards[id];
  if (!c) throw new EngineError(`card ${id} does not exist`);
  return c;
}

export function getPlayer(state: GameState, p: PlayerId): PlayerState {
  return state.players[p];
}

export function zoneOf(state: GameState, p: PlayerId, zone: PlayerZone): CardId[] {
  return state.players[p].zones[zone];
}

/** CR 4.3 — the leader card of a player. */
export function leaderOf(state: GameState, p: PlayerId): CardId {
  const id = state.players[p].zones.leader[0];
  if (id === undefined) throw new EngineError(`player ${p} has no leader`);
  return id;
}

export function isOnField(state: GameState, id: CardId): boolean {
  const c = state.cards[id];
  return c !== undefined && c.zone === "field";
}

export function isLeader(state: GameState, id: CardId): boolean {
  const c = state.cards[id];
  return c !== undefined && c.zone === "leader";
}

/** The card object, or what can still be asked about it when it left its zone this turn (GameState.departed). */
export function cardOrDeparted(state: GameState, id: CardId): CardInstance | DepartedCard | undefined {
  return state.cards[id] ?? state.departed?.[id];
}

/**
 * A card object leaves its zone for good (CR 4.1.4): what can still be asked about it stays known by its id until the turn ends.
 * `onField`: the stats it had there, when it leaves the field.
 */
export function keepDeparted(state: GameState, card: CardInstance, onField: { attack: number | null; defense: number | null } | null): void {
  const kept: DepartedCard = {};
  if (onField) kept.onField = { attack: onField.attack, defense: onField.defense, engaged: card.engaged };
  for (const key in card.abilityUses) {
    const use = card.abilityUses[key]!;
    if (use.turn === state.turn && key !== ATTACKS_KEY) (kept.abilityUses ??= {})[key] = { ...use };
  }
  if (card.enteredFieldTurn === state.turn) {
    if (card.enteredFrom !== null) kept.enteredFrom = card.enteredFrom;
    if (card.enteredBy) kept.enteredBy = card.enteredBy;
    if (card.playedWith) kept.playedWith = card.playedWith;
  }
  if (Object.keys(kept).length > 0) (state.departed ??= {})[card.id] = kept;
}

/** Times ability `key` ("<def>#<index>") of card object `id` was used this turn (CR 10.7.2.2), also when it has left its zone since. */
export function usesThisTurn(state: GameState, id: CardId, key: string): number {
  const u = cardOrDeparted(state, id)?.abilityUses?.[key];
  return u !== undefined && u.turn === state.turn ? u.count : 0;
}

/** Count one use of ability `key` of card object `id` in the current turn, also when it has left its zone. */
export function recordUse(state: GameState, id: CardId, key: string): void {
  const card = cardOrDeparted(state, id) ?? ((state.departed ??= {})[id] = {});
  (card.abilityUses ??= {})[key] = { turn: state.turn, count: usesThisTurn(state, id, key) + 1 };
}

/**
 * The `abilityUses` key of this card object's attacks this turn (CR 8.4.5), e.g. CP04-012 "must attack once per turn if able"
 * (an attack before the requirement began counts — rulings; a card put onto the field again is a new object).
 */
export const ATTACKS_KEY = "attack";

/** Next value of the monotonic counter used for ids and timestamps. */
export function nextSeq(state: GameState): number {
  state.seq += 1;
  return state.seq;
}
