// BP15-108 Hermit of Repose — Havencraft follower, 3, 1/5. 絶傑・狂信.
// {[fanfare]} {[cost02]} Give this {[attack]}+2.
// At the start of each opponent's main phase, deal each enemy follower on the field damage equal to this follower's
// attack.
import { playPointsCost } from "../costs";
import { atStartOfOpponentsMainPhase, attackOfThis, defineCard, fanfare } from "../helpers";

export default defineCard({
  abilities: [
    fanfare({
      cost: playPointsCost(2),
      *resolve(fx) {
        if (fx.game.card(fx.self)?.zone === "field") yield* fx.giveStats(fx.self, 2, 0);
      },
    }),
    atStartOfOpponentsMainPhase({
      *resolve(fx) {
        yield* fx.dealDamageEach(fx.game.followers(fx.game.opponent(fx.controller)), attackOfThis(fx));
      },
    }),
  ],
});
