import { expect, it } from "vitest";
import { createEngine, script, type Answer, type CardDefinition, type CardId, type CardScript, type DeckList, type GameReader, type GameSession, type MainAction, type PlayerId } from "../../src";
import { randomInt, seedRng, shuffleInPlace } from "../../src/rng/rng";
import { ALL_CARDS, ALL_SCRIPTS, SETS, type SupportedSet } from "../../src/sets";
import { checkInvariants, playOut, randomAgent, randomAnswer, scenario, testAmulet, type Agent, type ScenarioSide } from "../../src/testing";

/**
 * Extra cards for the player in the busy scenario, so that cards with narrow requirements
 * (e.g. "select an Armed follower on your field") can be played too. Added for every card.
 */
export interface SmokeExtras {
  hand?: string[];
  field?: string[];
  cemetery?: string[];
  /** Other scenario settings for the player (e.g. `returnedToHand` for BP03-005). */
  side?: Partial<ScenarioSide>;
  /**
   * Cards that can't be played during their player's own turn (BP06-105): they are played in the
   * quick window of the opponent's end phase instead (CR 7.4.5).
   */
  opponentsTurn?: string[];
  /** Scenario settings for one card only, e.g. a field of 5 Machina followers for BP07-070. */
  perCard?: Record<string, Partial<ScenarioSide>>;
  /**
   * Cards the busy scenario can't use, with the reason (e.g. BP07-105: evolved only by BP07-104's
   * Last Words). Their card tests and the random games cover them.
   */
  notInScenario?: Record<string, string>;
}

/**
 * A crest in the player's EX area in every busy scenario (CR 10.3.6; BP20), so that every card also runs
 * next to one: a card that is not playable, has no cost and counts as a card in the EX area.
 */
const SMOKE_CREST = "BP20-T11";

/** The other cards on the player's field that have a waiting ability. */
const waitingOnField = (g: GameReader, player: PlayerId, self: CardId): CardId[] =>
  g.cards(player, "field").filter((id) => id !== self && g.state.pending.some((p) => p.source === id));
/**
 * An amulet beside which abilities are played after their card has left the field (CR 10.7.7): it waits together with whatever any
 * event triggers and, played first, puts the other cards on its controller's field whose abilities wait into the cemetery.
 */
const PIT = testAmulet("PIT", 1);
const PIT_SCRIPT: CardScript = script.defineCard({
  abilities: [
    {
      kind: "automatic",
      timing: "other",
      trigger: (e, me, g) => !me.lookBack && e.type !== "abilityPlayed" && !g.state.pending.some((p) => p.source === me.card),
      *resolve(fx) {
        yield* fx.bury(waitingOnField(fx.game, fx.controller, fx.self));
      },
    },
  ],
});

/**
 * Whole-set checks (every card script of one set, or of a few small sets together, runs in random situations):
 *  1. every card is played / evolved / activated in a busy scenario with random choices;
 *  2. every card's abilities are played after the card has left the field: none may need it to be there;
 *  3. random games between random decks built from the set.
 * All invariants are checked after every input, and games must restore identically from a
 * snapshot. The engine holds the whole card pool (later sets reuse earlier tokens).
 */
export function setSmokeTests(sets: SupportedSet | readonly SupportedSet[], opts: { games: number; extras?: SmokeExtras }): void {
  const engine = createEngine({ cards: [...ALL_CARDS, PIT], scripts: { ...ALL_SCRIPTS, PIT: PIT_SCRIPT } });
  const extras = opts.extras ?? {};
  // Small sets (starter decks, special packs) are checked together: their cards make one pool.
  const list: readonly SupportedSet[] = typeof sets === "string" ? [sets] : sets;
  const set = list.join(" + ");
  const defs = list.flatMap((s) => SETS[s].cards);
  const playable = defs.filter((c) => !c.token && !c.evolved && !c.advanced && c.type !== "leader");
  const spells = playable.filter((c) => c.type === "spell");
  // Evolve deck cards (CR 6.1.1.3): evolved and advanced cards. Back faces of double-faced cards
  // (CR 2.14) are not cards by themselves.
  const evolvedCards = defs.filter((c) => (c.evolved || c.advanced) && c.frontFace === undefined);
  // Collaboration sets (CR 14): decks of the set's cards with one of its leaders are based on its universe (6.1.1.5.2), so
  // its rules apply; its evolve-deck resources (Carrot, Drive Point: evolved spells) are used by serving and riding. An
  // extra set (ECP01, ECP02) has no leader nor resource of its own: the universe's from the pool (CP01's Carrot, whose
  // ECP01 printings it merged).
  const universe = playable.find((c) => c.universe !== undefined)?.universe;
  const inUniverse = (c: CardDefinition) => universe !== undefined && c.universe === universe;
  const universeLeader = defs.find((c) => c.type === "leader" && inUniverse(c)) ?? ALL_CARDS.find((c) => c.type === "leader" && inUniverse(c));
  const resources = ALL_CARDS.filter((c) => c.evolved && c.type === "spell" && inUniverse(c));

  const assertOk = (g: GameSession) => {
    const errors = checkInvariants(g.state as never, engine.db, g.decision);
    if (errors.length > 0) throw new Error(errors.join("\n"));
  };

  /** Answer everything randomly until the next main phase decision (or the end). */
  const settle = (g: GameSession, seed: string) => {
    const rng = seedRng(seed);
    for (let i = 0; i < 200 && g.decision && g.decision.type !== "mainPhase"; i++) {
      g.act(randomAnswer(rng, g.decision));
      assertOk(g);
    }
  };

  const pick = (seed: string, xs: readonly CardDefinition[], n: number) => {
    const rng = seedRng(seed);
    const pool = [...xs];
    shuffleInPlace(rng, pool);
    return pool.slice(0, n).map((c) => c.id);
  };

  /**
   * The card a card is on the field with: itself, or what evolves into it. An evolved card normally shares its base's name
   * (CR 5.16.1.1.1); some are evolved into by an evolve ability that names part of their name instead (BP03-056 -> BP03-058, and
   * from an earlier set: BP03-056 -> BP04-061), or names them (a face of a double-faced card, BP09-004 -> BP09-005 and its back
   * face BP09-005_back). (Not a token of the same English name: BP01-T12 "Mimi" is a spell token, CP04-104's base is CP04-103
   * "Mimi".)
   */
  const baseOf = (card: CardDefinition): CardDefinition | undefined =>
    card.evolved
      ? (ALL_CARDS.find((d) => d.name === card.name && !d.evolved && !d.token) ??
        ALL_CARDS.find((d) =>
          (engine.scripts[d.id]?.abilities ?? []).some(
            (a) =>
              a.kind === "activated" &&
              ((a.evolveNameIncludes !== undefined && card.name.includes(a.evolveNameIncludes)) || (a.evolveInto?.includes(card.name) ?? false)),
          ),
        ))
      : card;

  it(`${set}: every card can be played, evolved or activated in a busy scenario`, () => {
    const skipped: string[] = [];
    for (const card of defs) {
      if (card.type === "leader" || extras.notInScenario?.[card.id] !== undefined) continue;
      // Evolve-deck resources (Carrot, Drive Point) are used by other cards' serve / ride abilities, not by themselves.
      if (card.evolved && card.type === "spell") continue;
      const base = baseOf(card);
      // The physical card of a back face is its front (CR 2.14.2).
      const physical = card.frontFace ?? card.id;
      if (!base) throw new Error(`${card.id} has no base card`);
      const inOpponentsTurn = extras.opponentsTurn?.includes(card.id) ?? false;
      // An equipment token exists only in the equipment zone (CR 14.5.2.1.1): a follower of the player equips it, and then
      // uses what it gives (an activated ability, a Strike) or plays on to the end phase.
      const equipment = card.type === "equipment";
      const g = scenario(engine, {
        seed: card.id,
        // Turn 6 belongs to the second player (the opponent here).
        ...(inOpponentsTurn ? { turn: 6 } : {}),
        players: [
          {
            // Tokens cannot exist in a hand (CR 9.1.4.1 / 9.1.4.3), nor can advanced cards (9.2.2), so
            // they are played from the EX area.
            hand: [...(card.evolved || card.token || card.advanced ? ["BP01-042"] : [card.id]), ...(extras.hand ?? [])],
            field: [
              ...(equipment ? [{ card: "BP01-042", equipped: [card.id] }] : []),
              ...(card.evolved ? [base.id] : []),
              "BP01-T10", // a Stack amulet for Earth Rite
              "BP01-042",
              { card: "BP01-173", engaged: true },
              ...(extras.field ?? []),
            ],
            evolveDeck: [...(card.evolved ? [physical] : []), ...resources.flatMap((r) => [r.id, r.id, r.id])],
            ...(universe ? { universe } : {}),
            ex: [
              "BP01-T03",
              "BP01-T11",
              ...(card.id === SMOKE_CREST ? [] : [SMOKE_CREST]),
              ...((card.token || card.advanced) && !equipment ? [card.id] : []),
            ],
            // 10 spells for Spellchain, plus a few other cards for Necrocharge.
            cemetery: [...pick(`${card.id}:spells`, spells, 10), ...pick(`${card.id}:cem`, playable, 6), ...(extras.cemetery ?? [])],
            deck: pick(`${card.id}:deck`, playable, 12),
            playPoints: 10,
            maxPlayPoints: 10,
            evolutionPoints: 2,
            leaderDefense: 12,
            ...extras.side,
            ...extras.perCard?.[card.id],
          },
          {
            hand: ["BP01-179", "BP01-042"],
            field: ["BP01-146", { card: "BP01-173", engaged: true }, "BP01-138"],
            ex: ["BP01-T05"],
            deck: pick(`${card.id}:opp`, playable, 8),
            playPoints: 3,
          },
        ],
        config: { autoResolve: ["quick"] },
      });
      const mine = (id: string) => g.state.cards[id]!.def === card.id || g.state.cards[id]!.def === base.id;
      if (inOpponentsTurn) {
        // The opponent ends their main phase; play the card in the end phase's quick window.
        const rng = seedRng(`${card.id}:opp`);
        let played = false;
        for (let i = 0; i < 200 && g.decision && !played; i++) {
          const q = g.decision;
          if (q.type === "mainPhase" && q.player === 1) g.act({ type: "mainPhase", action: q.actions.find((a) => a.type === "endMainPhase")! });
          else if (q.type === "quick" && q.player === 0 && q.actions.some((a) => a.type === "play" && mine(a.card))) {
            g.act({ type: "quick", action: q.actions.find((a) => a.type === "play" && mine(a.card))! });
            played = true;
          } else g.act(randomAnswer(rng, q));
          assertOk(g);
        }
        if (!played) skipped.push(card.id);
        else settle(g, card.id);
        continue;
      }
      const d = g.decision;
      if (d?.type !== "mainPhase") throw new Error(`${card.id}: expected a main phase decision`);
      // The evolve action that reveals this card (face).
      const revealed = (a: (typeof d.actions)[number]) => {
        if (a.type !== "evolve") return null;
        const def = g.state.cards[a.evolveCard]!.def;
        return a.backFace ? engine.db.get(def).backFace : def;
      };
      const equipped = equipment ? g.state.players[0].zones.field[0] : undefined;
      const action =
        d.actions.find((a) => a.type === "evolve" && mine(a.card) && revealed(a) === card.id) ??
        d.actions.find((a) => a.type === "play" && mine(a.card)) ??
        d.actions.find((a) => a.type === "activate" && mine(a.card)) ??
        // A crest can't be played (CR 8.2.1): without an activated ability it works through the end phase.
        (card.type === "crest" ? d.actions.find((a) => a.type === "endMainPhase") : undefined) ??
        (equipped === undefined
          ? undefined
          : (d.actions.find((a) => a.type === "activate" && a.card === equipped) ??
            d.actions.find((a) => a.type === "attack" && a.attacker === equipped) ??
            d.actions.find((a) => a.type === "endMainPhase")));
      if (!action) skipped.push(card.id);
      else {
        g.act({ type: "mainPhase", action });
        assertOk(g);
        settle(g, card.id);
        // Then use any activated ability of the card that is now available.
        const again = g.decision?.type === "mainPhase" ? g.decision.actions.find((a) => a.type === "activate" && mine(a.card)) : undefined;
        if (again) {
          g.act({ type: "mainPhase", action: again });
          settle(g, `${card.id}:act`);
        }
      }
    }
    expect(skipped).toEqual([]);
  }, 60_000);

  // SMOKE_BOARDS=20 tries more boards per card, for abilities that need a narrow situation.
  it(`${set}: every ability also resolves when its card has left the field (CR 10.7.7, 10.6.2.8.2.1)`, () => {
    for (const card of defs) {
      const abilities = engine.scripts[card.id]?.abilities ?? [];
      const own = abilities.flatMap((a, i) => (a.kind === "automatic" && a.timing !== "lastWords" && !a.delayed && (a.validIn?.includes("field") ?? true) ? [i] : []));
      const base = baseOf(card);
      if (own.length === 0 || !base || !["follower", "amulet"].includes(base.type)) continue;
      for (let board = 0; board < Number(process.env.SMOKE_BOARDS ?? 2); board++) {
        const seed = `${card.id}:gone:${board}`;
        const g = scenario(engine, {
          seed,
          players: [
            {
              hand: [...(base.token || base.advanced ? [] : [base.id, base.id]), ...pick(`${seed}:hand`, playable, 3)],
              // An evolved card: one board to evolve into it (On Evolve), one with it.
              field: [card.evolved && board % 2 === 1 ? { card: base.id, evolvedInto: card.id } : base.id, "BP01-T10", "PIT"],
              evolveDeck: [...(card.evolved ? [card.frontFace ?? card.id] : []), ...resources.flatMap((r) => [r.id, r.id, r.id])],
              ...(universe ? { universe } : {}),
              ex: ["BP01-T03", "BP01-T11"],
              cemetery: [...pick(`${seed}:spells`, spells, 10), ...pick(`${seed}:cem`, playable, 8)],
              deck: pick(`${seed}:deck`, playable, 12),
              playPoints: 10,
              maxPlayPoints: 10,
              evolutionPoints: 2,
              leaderDefense: 9,
            },
            {
              hand: ["BP01-179", "BP01-042"],
              field: ["BP01-146", { card: "BP01-173", engaged: true }, { card: "BP01-138", engaged: true }],
              deck: pick(`${seed}:opp`, playable, 8),
              playPoints: 3,
            },
          ],
          config: { autoResolve: ["quick"] },
        });
        const rng = seedRng(seed);
        const left = new Set(own);
        for (let step = 0, turns = 0; step < 150 && g.decision && turns < 3; step++) {
          const d = g.decision;
          if (left.size === 0 && d.type === "mainPhase") break; // all of them were played, and resolved
          if (d.type === "selectPending") {
            const pending = d.options.map((o) => g.state.pending.find((p) => p.id === o)!);
            const next = pending.find((p) => p.sourceDef === PIT.id) ?? pending[randomInt(rng, pending.length)]!;
            if (next.sourceDef === card.id && !g.state.cards[next.source]) left.delete(next.ability);
            g.act({ type: "selectPending", id: next.id });
          } else if (d.type === "mainPhase") {
            // The card itself first: evolve it, attack with it, play or activate it; then anything.
            const cardOf = (a: MainAction) => (a.type === "attack" ? a.attacker : "card" in a ? a.card : null);
            const mine = d.actions.filter((a) => g.state.cards[cardOf(a) ?? ""]?.def === base.id);
            const from = [mine.filter((a) => a.type === "evolve"), mine.filter((a) => a.type === "attack"), mine, d.actions].find((xs) => xs.length > 0)!;
            const action = from[randomInt(rng, from.length)]!;
            if (action.type === "endMainPhase") turns += 1;
            g.act({ type: "mainPhase", action });
          } else g.act(randomAnswer(rng, d));
        }
        assertOk(g);
      }
    }
  }, 60_000);

  // SMOKE_GAMES=3000 runs a longer fuzz: rare crashes need thousands of games (BP03-027 needed ~2000).
  const games = Number(process.env.SMOKE_GAMES ?? opts.games);
  it(`${set}: random games with random decks keep every invariant and replay identically`, () => {
    let finished = 0;
    for (let i = 0; i < games; i++) {
      const deck = (p: PlayerId): DeckList => {
        const rng = seedRng(`${set}-deck-${i}-${p}`);
        const main = Array.from({ length: 40 }, () => playable[randomInt(rng, playable.length)]!.id);
        const pick = (xs: readonly CardDefinition[]) => xs[randomInt(rng, xs.length)]!.id;
        // Sets without evolved cards (a few small ones) use the universe's resources only, or no evolve deck.
        const evolvePool = evolvedCards.length > 0 ? evolvedCards : resources;
        const evolve =
          evolvePool.length === 0 ? [] : Array.from({ length: 10 }, (_, k) => (resources.length > 0 && k < 5 ? pick(resources) : pick(evolvePool)));
        return { ...(universeLeader ? { leader: universeLeader.printings[0]! } : {}), main, evolve };
      };
      const g = engine.newGame({ seed: `${set}-game-${i}`, players: [deck(0), deck(1)], config: { deckRestrictions: false } });
      const agents: [Agent, Agent] = [randomAgent(`${set}x${i}`), randomAgent(`${set}y${i}`)];
      let snapshot: ReturnType<GameSession["snapshot"]> | null = null;
      const later: Answer[] = [];
      let step = 0;
      playOut(g, agents, {
        maxSteps: 4000,
        onStep: (s, answer) => {
          step += 1;
          assertOk(s);
          if (snapshot) later.push(answer);
          else if (step === 30 + i && s.decision) snapshot = JSON.parse(JSON.stringify(s.snapshot()));
        },
      });
      if (g.result) finished += 1;
      if (snapshot) {
        const copy = engine.restore(snapshot);
        for (const a of later) copy.act(a);
        expect(JSON.stringify(copy.state), `game ${i}`).toBe(JSON.stringify(g.state));
      }
    }
    expect(finished).toBe(games);
    // A time limit per game, not a speed requirement: a set with only a few expensive cards makes long games (PCS01's decks are 40
    // Princess Knights, about 30 turns each).
  }, 120_000 + games * 500);
}
