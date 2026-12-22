// The order this screen shows a cemetery's and a banished zone's cards in, as the person dragged them ("Arrange" in the
// zone's window, ZoneBrowser.tsx). The rules don't track the order of these zones (CR 4.9.2, 4.10.2), so its cards may be
// moved about at any time (CR 4.1.3 keeps only a tracked order as it is). Only this screen's drawing: the engine's list, the
// other player's screen and the replays stay as they are.
import type { CardId, PlayerId } from "@sve/core";
import { useSyncExternalStore } from "react";
import type { GameUpdate } from "../../engine/protocol";
import type { SideZone } from "../../engine/view-utils";
import { arrangedIds } from "../hand-order";

export const ARRANGED_ZONES = ["cemetery", "banished"] as const satisfies readonly SideZone[];
export type ArrangedZone = (typeof ARRANGED_ZONES)[number];

export const isArrangedZone = (zone: SideZone | "leader"): zone is ArrangedZone => (ARRANGED_ZONES as readonly string[]).includes(zone);

type Orders = ReadonlyMap<string, readonly CardId[]>;

/** As the game has them: the last card put there comes last. */
const AS_PUT: readonly CardId[] = [];

let game: string | null = null;
let orders: Orders = new Map();
const listeners = new Set<() => void>();

/** A replay being watched has orders of its own: it starts as the game had its piles. */
const gameOf = (update: GameUpdate): string => `${update.watch ? "watch" : "play"} ${update.seed}`;
const keyOf = (player: PlayerId, zone: ArrangedZone): string => `${player}:${zone}`;

/** The order of a pile's cards on this screen; cards it doesn't list come after, on top (hand-order.ts arranged). */
export function pileOrder(update: GameUpdate, player: PlayerId, zone: ArrangedZone): readonly CardId[] {
  return (gameOf(update) === game ? orders.get(keyOf(player, zone)) : undefined) ?? AS_PUT;
}

/** The person put a pile's cards in this order. A new game starts as the game has its piles. */
export function setPileOrder(update: GameUpdate, player: PlayerId, zone: ArrangedZone, order: readonly CardId[]): void {
  const now = gameOf(update);
  orders = new Map(now === game ? orders : []).set(keyOf(player, zone), order);
  game = now;
  for (const listener of listeners) listener();
}

/**
 * For an update that begins the log again (GameUpdate.logReset: answers taken back, a replay sought, a game started), before
 * it is shown: the game will give the numbers of the cards that came later to other cards, so only the cards in a pile now
 * keep their places there. While the game goes on, one that left keeps its place: taking that back brings it there again.
 */
export function forgetGone(update: GameUpdate): void {
  if (gameOf(update) !== game) return;
  orders = new Map(
    update.view.players.flatMap((side) =>
      ARRANGED_ZONES.map((zone) => {
        const here = new Set(side[zone].map((card) => card.id));
        return [keyOf(side.id, zone), pileOrder(update, side.id, zone).filter((id) => here.has(id))] as const;
      }),
    ),
  );
}

/** Cards listed elsewhere (those to choose from), where the ones of a pile share their places in the pile's order. */
export function listedAsShown(ids: readonly CardId[], update: GameUpdate): CardId[] {
  const out = [...ids];
  for (const side of update.view.players) {
    for (const zone of ARRANGED_ZONES) {
      const order = pileOrder(update, side.id, zone);
      if (order.length === 0) continue;
      const here = new Set(side[zone].map((card) => card.id));
      const places = out.flatMap((id, i) => (here.has(id) ? [i] : []));
      const shown = arrangedIds(places.map((i) => out[i]!), order);
      places.forEach((place, i) => (out[place] = shown[i]!));
    }
  }
  return out;
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePileOrder(update: GameUpdate, player: PlayerId, zone: ArrangedZone): readonly CardId[] {
  return useSyncExternalStore(subscribe, () => pileOrder(update, player, zone));
}

export function useListedAsShown(ids: readonly CardId[], update: GameUpdate): CardId[] {
  useSyncExternalStore(subscribe, () => orders);
  return listedAsShown(ids, update);
}
