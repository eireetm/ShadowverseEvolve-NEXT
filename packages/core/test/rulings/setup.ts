import { createEngine, defaultAnswer, script, type CardDefinition, type CardId, type CardScript, type EffectContext, type GameReader, type Proc } from "../../src";
import { ALL_CARDS, ALL_SCRIPTS } from "../../src/sets";
import { drive, testAmulet, testSpell, type Driver, type DriveSpec } from "../../src/testing";
import { TEST_CARDS, TEST_SCRIPTS } from "../helpers";

// What the tests of this folder share. They are about official rulings that hold for more than the card that was asked about: the titles
// name them by card and question number, the comments the clause of the comprehensive rules. A principle is tried where it meets another
// one: a full zone, a card that has left, a stolen one, two copies, no target, a limit per turn, the other player's turn.
//
// The cards without abilities are those of ../helpers: V1 is 1c 2/2, V2 2c 2/3, V3 3c 3/4, V5 5c 5/5, ZERO 1c 0/3, AMULET a 1-cost amulet;
// EVOLVER is 2c 2/2 and evolves for 2 into EVOLVER-E (4/4) or EVOLVER-E2 (5/3, On Evolve: draw a card). Of the spells there KILL and
// QUICK-KILL destroy an enemy follower (1), QUICK-SAC one of your own (0), BUFF-SOME gives up to 2 of yours +1/+1 this turn (0).

const { defineCard, spell } = script;
const CARDS: CardDefinition[] = [
  testSpell("GO", 0), // put a card on either field into the cemetery
  testSpell("BREAK", 0), // destroy a card on either field
  testSpell("OUT", 0), // banish a card on either field
  testSpell("BACK", 0), // return a card on either field to its owner's hand
  testSpell("MUTE", 0), // a card on either field loses all abilities
  testSpell("STONE", 0), // Quick: change a follower on either field into an amulet
  testSpell("TAKE", 0), // steal an enemy follower
  testSpell("OWN-GO", 0), // put all cards on your field into the cemetery (at the same time)
  testSpell("ALL-GO", 0), // put all cards on both fields into the cemetery (at the same time)
  testSpell("ALL-BREAK", 0), // destroy all cards on both fields (at the same time)
  testAmulet("PIT", 1), // once per turn, when a card is put onto your field, put it into the cemetery
  testAmulet("SNARE", 1), // when another card is put onto your field or evolves there, put it into the cemetery
];
const onFields = (g: GameReader): CardId[] => [...g.cards(0, "field"), ...g.cards(1, "field")];
/** A spell that selects a card on either field. */
const onAny = (effect: (fx: EffectContext, cards: readonly CardId[]) => Proc<unknown>): CardScript =>
  defineCard({ abilities: [spell({ targets: [{ count: 1, candidates: onFields }], *resolve(fx) { yield* effect(fx, fx.targets[0]!); } })] });
/** A spell for all cards on the fields that `cards` names. */
const onAll = (effect: (fx: EffectContext, cards: readonly CardId[]) => Proc<unknown>, cards = (fx: EffectContext) => onFields(fx.game)): CardScript =>
  defineCard({ abilities: [spell({ *resolve(fx) { yield* effect(fx, cards(fx)); } })] });
const SCRIPTS: Record<string, CardScript> = {
  GO: onAny((fx, cards) => fx.bury(cards)),
  BREAK: onAny((fx, cards) => fx.destroy(cards)),
  OUT: onAny((fx, cards) => fx.banish(cards)),
  BACK: onAny((fx, cards) => fx.returnToHand(cards)),
  MUTE: onAny((fx, cards) => fx.loseAbilities(cards[0]!, null)),
  STONE: { ...onAny((fx, cards) => fx.changeType(cards[0]!, "amulet")), keywords: ["quick"] },
  TAKE: defineCard({
    abilities: [spell({ targets: [{ count: 1, candidates: (g, c) => g.followers(g.opponent(c)) }], *resolve(fx) { yield* fx.steal(fx.targets[0]![0]!); } })],
  }),
  "OWN-GO": onAll((fx, cards) => fx.bury(cards), (fx) => [...fx.game.cards(fx.controller, "field")]),
  "ALL-GO": onAll((fx, cards) => fx.bury(cards)),
  "ALL-BREAK": onAll((fx, cards) => fx.destroy(cards)),
  PIT: defineCard({
    abilities: [
      {
        kind: "automatic",
        timing: "other",
        oncePerTurn: true,
        trigger: (e, me, g) => {
          const card = e.type === "cardsMoved" ? (e.moves.find((m) => m.to.zone === "field")?.newCard ?? null) : null;
          return card !== null && g.card(card)?.controller === me.controller && [{ card }];
        },
        *resolve(fx) { yield* fx.bury([fx.data!.card!]); },
      },
    ],
  }),
  SNARE: defineCard({
    abilities: [
      {
        kind: "automatic",
        timing: "other",
        trigger: (e, me, g) => {
          if (me.lookBack) return false;
          const card = e.type === "evolved" ? e.card : e.type === "cardsMoved" ? e.moves.find((m) => m.to.zone === "field" && m.newCard !== me.card)?.newCard : undefined;
          return card != null && g.card(card)?.controller === me.controller && [{ card }];
        },
        *resolve(fx) { yield* fx.bury([fx.data!.card!]); },
      },
    ],
  }),
};
export const E = createEngine({ cards: [...ALL_CARDS, ...TEST_CARDS, ...CARDS], scripts: { ...ALL_SCRIPTS, ...TEST_SCRIPTS, ...SCRIPTS } });
export const d = (spec: DriveSpec): Driver => drive(E, spec);
export const n = (count: number, id = "V1"): string[] => Array<string>(count).fill(id);

// ---------------------------------------------------------------- cards that the tests often need
export const FAIRY = "BP01-T03";
export const STEELCLAD = "BP01-T07"; // 2/2
export const GOLEM = "BP01-T09";
export const SEDIMENT = "BP01-T10"; // Stack
export const DRAGON = "BP01-T11";
export const GHOST = "BP01-T14";
export const BAT = "BP01-T15"; // 1/1
export const SERPENT = "BP04-T01";
export const PUPPET = "BP05-T03";
export const REPAIR = "BP07-T02";
export const TREE = "BP07-T03"; // Naterran Great Tree
export const VAL = "BP11-T01"; // a vehicle: an amulet that is a follower while it is maneuvered (CR 5.32)
export const STEED = "BP11-T03";
export const GOLD = "BP14-T02"; // Glittering Gold, a spell token
export const BEAR = "BP17-T01";
export const CLONE = "BP18-T10";
export const ITEM = "CP02-T01"; // Magical Item
export const SHOCK = "DSD01b-T01";
export const CARROT = "CP01-085";
export const DRIVE_POINT = "CP03-127";
export const ADVANCED = "BP17-092"; // an advanced follower, 7c 6/6: no ability damage, not destroyed by abilities
export const EVOLVED = { card: "EVOLVER", evolvedInto: "EVOLVER-E" };
export const EVOLVED_AMULET = { card: "BP08-089", evolvedInto: "BP08-090" };
export const GINSETSU = { card: "BP06-073", evolvedInto: "BP06-074" }; // your Yokai followers deal 1 more damage
/** BP03-109 steals an enemy follower and refreshes it; its ability banishes 3 Fallen Angel cards from the cemetery. */
export const THIEF = "BP03-109";
export const FALLEN = n(3, "BP03-118");
export const SUPER = { superEvolutionPoints: 1, turnsPassed: 8 }; // can super-evolve
export const VG = { universe: "vanguard" as const };
export const PRI = { universe: "princessConnect" as const };

// ---------------------------------------------------------------- answers
/** Answers whatever comes up until the next main phase decision (an optional cost is declined). */
export const settle = (t: Driver): Driver => {
  while (t.decision && !main(t)) t.answer(defaultAnswer(t.decision));
  return t;
};
/** The same, but what may be done is done. */
export const settleYes = (t: Driver): Driver => {
  while (t.decision && !main(t)) t.answer(t.decision.type === "confirm" ? { type: "confirm", yes: true } : defaultAnswer(t.decision));
  return t;
};
/** Leaves Ward followers as they are, when they enter and in the end phase (CR 12.8.2). */
export const noWard = (t: Driver): Driver => {
  while (t.decision?.type === "selectCards" && t.decision.reason.startsWith("ward")) t.none();
  return t;
};
/** Plays the pending ability number `ability` of the card `def` next (CR 10.5.2.2). */
export const next = (t: Driver, def: string, ability = 0): Driver => {
  const p = t.game.state.pending.find((x) => x.sourceDef === def && x.ability === ability);
  if (!p) throw new Error(`${def}#${ability} is not pending`);
  return t.answer({ type: "selectPending", id: p.id });
};
/** Plays a spell that selects a card on either field (a single candidate is selected by itself). */
export const cast = (t: Driver, spellCard: string, target: string): Driver => {
  t.play(spellCard);
  return t.decision?.type === "selectCards" && t.decision.reason === "target" ? t.pick(target) : t;
};
/** Chooses the options with these numbers, 1 being the first (CR 5.18). */
export const choose = (t: Driver, ...numbers: number[]): Driver => {
  if (t.decision?.type !== "choose") throw new Error(`nothing to choose: ${t.decision?.type}`);
  const { options } = t.decision;
  return t.choose(...numbers.map((k) => options[k - 1]!.id));
};

// ---------------------------------------------------------------- what is there
/** Whether it is the main phase, with nothing left to ask. */
export const main = (t: Driver): boolean => t.decision?.type === "mainPhase";
export const canEnd = (t: Driver): boolean => t.decision?.type === "mainPhase" && t.decision.actions.some((a) => a.type === "endMainPhase");
export const me = (t: Driver) => t.game.state.players[0];
export const info = (t: Driver, ref: string) => t.game.reader().info(t.id(ref));
export const defs = (t: Driver, ids: readonly CardId[]): string[] => ids.map((id) => t.game.state.cards[id]!.def);
export const deck = (t: Driver, who: "me" | "opp" = "me"): string[] => t.zone(who, "deck");
export const banished = (t: Driver, who: "me" | "opp" = "me"): string[] => t.zone(who, "banished");
/** The faceup or facedown cards of a player's evolve deck. */
export const evolveDeck = (t: Driver, who: "me" | "opp", up: boolean): string[] =>
  defs(t, t.game.state.players[who === "me" ? 0 : 1].zones.evolveDeck.filter((id) => t.game.state.cards[id]!.faceUp === up));
/** The faceup evolved followers and other cards of an evolve deck, as the rules count them. */
export const faceUp = (t: Driver, p: 0 | 1 = 0): string[] => defs(t, t.game.reader().faceUpEvolveDeck(p));
/** The cards that can be selected now. */
export const offered = (t: Driver): string[] => (t.decision?.type === "selectCards" ? defs(t, t.decision.candidates) : []);
/** The same with their zones, as the driver names them. */
export const candidates = (t: Driver): string[] =>
  t.decision?.type !== "selectCards"
    ? []
    : t.decision.candidates.map((id) => {
        const c = t.game.state.cards[id]!;
        return `${c.controller === 1 ? "opp:" : ""}${c.def}@${c.zone}`;
      });
/** The ids of the options that can be chosen now. */
export const options = (t: Driver): string[] => (t.decision?.type === "choose" ? t.decision.options.map((o) => o.id) : []);
/** The cards whose abilities wait to be played (CR 10.7.2). */
export const waiting = (t: Driver): string[] => t.game.state.pending.map((p) => p.sourceDef).sort();
/** How often an ability of `def` became pending. */
export const triggered = (t: Driver, def: string): number => t.events.filter((e) => e.type === "abilityTriggered" && e.sourceDef === def).length;
/** The abilities played, in order: "player card". */
export const played = (t: Driver): string[] => t.events.flatMap((e) => (e.type === "abilityPlayed" ? [`${e.player} ${e.sourceDef}`] : []));
