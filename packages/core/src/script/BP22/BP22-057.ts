// BP22-057 イグニスドラゴン (evolved) — Dragoncraft, 5/7. 竜族.
// 【攻撃時】相手の場のフォロワーすべてに「これの攻撃力」と同じダメージ。
// (Strike - Deal damage equal to this follower's attack to each enemy follower on the field.)
import { attackOfThis, defineCard, strike } from "../helpers";

export default defineCard({
  abilities: [
    strike({
      *resolve(fx) {
        yield* fx.dealDamageEach(fx.game.followers(fx.game.opponent(fx.controller)), attackOfThis(fx));
      },
    }),
  ],
});
