// BP18-004 Tia, Crystalian Noble — Forestcraft follower, 2, 1/2. クリスタリア・プリンセス.
// {[fanfare]} Put a Crystalia Eve token into your EX area.
// Once on each of your turns, when a Crystalian card is put into your EX area, draw a card. (Also when this card itself is
// put there from the field — ruling: look-back, CR 10.7.4.2.)
// Activate {[engage]} this: Select a Crystalia Eve in your EX area. It costs X less to play this turn. X equals the number
// of cards you've played this turn. (X as it resolves.)
import { activated, defineCard, fanfare, whenCardPutIntoYourEx } from "../helpers";
import { inYourZone, named } from "../targets";
import { crystalian } from "./shared";

export default defineCard({
  abilities: [
    fanfare({
      *resolve(fx) {
        yield* fx.tokensToEx(["Crystalia Eve"]);
      },
    }),
    whenCardPutIntoYourEx(
      {
        oncePerTurn: true,
        triggerIf: (g, c) => g.activePlayer === c,
        *resolve(fx) {
          yield* fx.draw(1);
        },
      },
      crystalian,
    ),
    activated(
      { engageSelf: true },
      {
        targets: [inYourZone("ex", { filter: named("Crystalia Eve") })],
        *resolve(fx) {
          const x = fx.game.playedThisTurn(fx.controller);
          const eve = fx.targets[0]![0]!;
          if (x > 0 && fx.game.card(eve)?.zone === "ex") yield* fx.changePlayCost(eve, -x, "endOfTurn");
        },
      },
    ),
  ],
});
