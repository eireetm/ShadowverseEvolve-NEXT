// BP11-005 Terrorformer (Evolved) — Forestcraft follower, 0/6. 精霊.
// Storm.
// On Evolve - Select an enemy follower on the field and deal it damage equal to this follower's attack.
import { damageEqualToAttack, defineCard, onEvolve } from "../helpers";
import { enemyFollower } from "../targets";

export default defineCard({
  keywords: ["storm"],
  abilities: [
    onEvolve({ targets: [enemyFollower()], resolve: damageEqualToAttack }),
  ],
});
