// BP21-097 Lou, Lady-in-Training (Evolved) — 2/2.
// On Evolve - Select an enemy follower on the field and deal it damage equal to this follower's attack.
import { damageEqualToAttack, defineCard, onEvolve } from "../helpers";
import { enemyFollower } from "../targets";

export default defineCard({
  abilities: [
    onEvolve({ targets: [enemyFollower()], resolve: damageEqualToAttack }),
  ],
});
