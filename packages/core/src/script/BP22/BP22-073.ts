// BP22-073 竜の峡谷 — Dragoncraft amulet, 8. 竜族.
// 自分の場にドラゴンフォロワーが出たとき、相手の場のフォロワー1体を選ぶ。それに「場に出たフォロワーの攻撃力」と同じダメージ。
// ファンファーレ自分のデッキの上3枚を見る。その中から、ドラゴンフォロワー1枚を場に出してよい。残りを好きな順にデッキの下に置く。
// (Whenever a Dragoncraft follower is put onto your field, select an enemy follower on the field and deal it damage equal to that
// follower's attack — its attack then, or when it left the field if it has left (CR 10.11.1). Fanfare - Look at the top 3 cards of
// your deck; you may put a Dragoncraft follower among them onto your field; put the rest on the bottom in any order.)
import { defineCard, fanfare, lookAtTopCards, whenFollowerEntersYourField } from "../helpers";
import { and, enemyFollower, isClass, isFollower } from "../targets";

const dragonFollower = and(isFollower, isClass("Dragoncraft"));

export default defineCard({
  abilities: [
    whenFollowerEntersYourField(
      {
        targets: [enemyFollower()],
        *resolve(fx) {
          yield* fx.dealDamage(fx.targets[0]![0]!, fx.game.lastOnField(fx.data!.card!)?.attack ?? 0);
        },
      },
      { filter: dragonFollower },
    ),
    fanfare({
      *resolve(fx) {
        yield* lookAtTopCards(fx, 3, { filter: dragonFollower, to: "field" });
      },
    }),
  ],
});
