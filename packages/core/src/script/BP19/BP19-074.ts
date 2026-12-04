// BP19-074 Istyndet, Soul Convict — Abysscraft follower, 2, 3/2. 八獄・死霊術師.
// Once on each of your turns, whenever you have at least 10 cards in your cemetery and another 3-cost or lower Condemned
// follower on your field is put into the cemetery, summon it. Its {[fanfare]} abilities don't activate.
// (Also when this leaves at the same time, CR 10.7.4.2; the 10 cards are counted before that follower arrives: 9 plus it is
// not enough — rulings. 元のコスト. Of several put there together you choose the one, CR 10.7.2.2, as BP11-074's ruling.)
// {[fanfare]} Bury the top 2 cards of your deck.
// Activate {[engage]} this and bury a Condemned follower on your field not named Istyndet, Soul Convict: Select an enemy
// follower on the field and destroy it.
import type { CardMove } from "../../events/types";
import type { GameReader } from "../../engine/query";
import type { CardId, PlayerId } from "../../model/ids";
import type { AutomaticAbility, CustomCost } from "../types";
import { activated, defineCard, fanfare } from "../helpers";
import { enemyFollower, named } from "../targets";
import { condemnedFollower } from "./shared";

const istyndet = named("Istyndet, Soul Convict");

/** A 3-cost or lower Condemned follower of `player` put from the field into the cemetery, not `self` (Istyndet's id before or after it). */
const smallCondemnedFell = (m: CardMove, g: GameReader, player: PlayerId, self: CardId): boolean =>
  m.card !== self &&
  m.newCard !== self &&
  m.from?.zone === "field" &&
  m.to.zone === "cemetery" &&
  m.before !== null &&
  m.before.controller === player &&
  m.newCard !== null &&
  g.db.get(m.before.abilityDef).type === "follower" &&
  (m.before.traits ?? []).includes("八獄") &&
  (g.db.get(m.def).cost ?? Infinity) <= 3;

const raiseCondemned: AutomaticAbility = {
  kind: "automatic",
  timing: "other",
  oncePerTurn: true,
  triggerIf: (g, c) => g.activePlayer === c,
  // Once for the cards that leave together: which of them it is for is chosen when it resolves.
  trigger: (e, me, game) => {
    if (e.type !== "cardsMoved" || me.zone !== "field") return false;
    const intoMyCemetery = e.moves.filter((m) => m.to.zone === "cemetery" && m.to.player === me.controller).length;
    if (game.cards(me.controller, "cemetery").length - intoMyCemetery < 10) return false;
    return e.moves.some((m) => smallCondemnedFell(m, game, me.controller, me.card));
  },
  *resolve(fx) {
    const e = fx.event;
    if (e?.type !== "cardsMoved") return;
    const fallen = e.moves.filter((m) => smallCondemnedFell(m, fx.game, fx.controller, fx.self)).map((m) => m.newCard!);
    // A token is gone from there (CR 9.1.4.4); copies of one card are the same to choose from.
    const there = fallen.filter((id) => fx.game.card(id)?.zone === "cemetery");
    const several = new Set(there.map((id) => fx.game.info(id).def.id)).size > 1;
    const [card] = several ? yield* fx.chooseCards(there, 1, 1) : there;
    if (card === undefined) return;
    for (const id of yield* fx.putOntoField([card])) yield* fx.blockFanfare(id);
  },
};

const buryOtherCondemned: CustomCost = {
  canPay: (g, c) => g.followers(c).some((id) => condemnedFollower(g, id) && !istyndet(g, id)),
  *pay(fx) {
    const cards = fx.game.followers(fx.controller).filter((id) => condemnedFollower(fx.game, id) && !istyndet(fx.game, id));
    yield* fx.bury(yield* fx.chooseCards(cards, 1, 1));
  },
};

export default defineCard({
  abilities: [
    raiseCondemned,
    fanfare({
      *resolve(fx) {
        yield* fx.mill(2);
      },
    }),
    activated(
      { engageSelf: true, custom: buryOtherCondemned },
      {
        targets: [enemyFollower()],
        *resolve(fx) {
          yield* fx.destroy(fx.targets[0]!);
        },
      },
    ),
  ],
});
