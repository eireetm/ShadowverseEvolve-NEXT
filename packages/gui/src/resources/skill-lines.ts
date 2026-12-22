// What a card says as one of its abilities is played (public/audio/cards/<number>-s<n>): the n-th ability of its script, the
// evolve abilities counted too, from 1. An ability played may come to nothing (no room on the field, the target gone, a
// condition not met); a line that tells a result is said only once the update's log shows it.
import type { GameEvent } from "@sve/core";
import type { LogEntry } from "../engine/protocol";
import type { Voice } from "./sound-plan";

type Played = Extract<GameEvent, { type: "abilityPlayed" }>;
type Result = (event: GameEvent, played: Played) => boolean;

const token = (def: string, zone: "field" | "ex"): Result => (e, p) =>
  e.type === "cardsMoved" && e.moves.some((m) => m.from === null && m.def === def && m.to.zone === zone && m.to.player === p.player);
const drew: Result = (e, p) => e.type === "cardsMoved" && e.moves.some((m) => m.reason === "draw" && m.to.zone === "hand" && m.to.player === p.player);
const healed: Result = (e, p) => e.type === "leaderDefenseChanged" && e.player === p.player && e.delta > 0;
const dealtDamage: Result = (e, p) => e.type === "damageDealt" && e.kind === "ability" && e.source === p.source && e.amount > 0;
const gaveAttack: Result = (e, p) => e.type === "statsGained" && e.card !== p.source && e.attack > 0;
const gainedAttack: Result = (e, p) => e.type === "statsGained" && e.card === p.source && e.attack > 0;
const gainedDefense: Result = (e, p) => e.type === "statsGained" && e.card === p.source && e.defense > 0;

/** The lines that tell a result, by card and ability ("BP02-001-s2"); any other is said as its ability is played. */
const RESULTS: Readonly<Record<string, Result>> = {
  "BP01-152-s2": healed,
  "BP01-153-s1": dealtDamage,
  "BP02-001-s2": token("BP02-T01", "field"),
  "BP02-016-s1": token("BP01-T02", "ex"),
  "BP02-083-s1": dealtDamage,
  "BP04-020-s2": gaveAttack,
  "BP04-021-s2": gaveAttack,
  "BP04-114-s1": gainedDefense,
  "BP05-023-s1": dealtDamage,
  "BP05-055-s2": gainedAttack,
  "BP05-056-s2": gainedAttack,
  "BP05-063-s2": drew,
  "BP06-102-s1": token("BP05-T05", "field"),
  "BP07-084-s1": token("BP01-T14", "field"),
  "BP08-001-s2": gaveAttack,
  "BP09-082-s2": healed,
  "BP09-083-s2": dealtDamage,
  "BP11-010-s1": token("BP05-T03", "ex"),
  "BP14-062-s2": dealtDamage,
  "BP15-004-s3": dealtDamage,
  "BP15-005-s2": dealtDamage,
  "BP15-066-s3": dealtDamage,
  "BP15-067-s2": dealtDamage,
};

/** Where what an ability did ends in the log: the next card or ability played, attack or part of the turn. */
const NEXT: ReadonlySet<GameEvent["type"]> = new Set(["abilityPlayed", "cardPlayed", "attackDeclared", "phaseStarted", "turnStarted", "gameEnded"]);

/** The line for the ability that entry `index` says was played, if it is one to say (whether there is a file: lookup.ts). */
export function skillLine(entries: readonly LogEntry[], index: number): Voice | undefined {
  const { event, cards } = entries[index]!;
  // A given ability's definition is none of a card's (its name has a ":").
  if (event.type !== "abilityPlayed" || event.sourceDef === "" || event.sourceDef.includes(":")) return undefined;
  const kind = `s${event.ability + 1}` as const;
  const result = RESULTS[`${event.sourceDef}-${kind}`];
  if (result) {
    const rest = entries.slice(index + 1);
    const end = rest.findIndex((entry) => NEXT.has(entry.event.type));
    if (!rest.slice(0, end < 0 ? rest.length : end).some((entry) => result(entry.event, event))) return undefined;
  }
  // By the ability's own card: before and after evolving, the same number is another ability. An alternate art of that card
  // may have its own line.
  const card = cards[event.source];
  const printing = card?.def === event.sourceDef ? card.printing : null;
  return { ids: printing && printing !== event.sourceDef ? [printing, event.sourceDef] : [event.sourceDef], kinds: [kind] };
}
