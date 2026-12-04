// BP03-032 Rabbit Ear Attendant — Swordcraft follower, 3, 3/4. 童話.
// {[fanfare]} If another Fable follower is on your field, draw a card.
import { defineCard, fanfare } from "../helpers";
import { hasTrait } from "../targets";

export default defineCard({
  abilities: [
    fanfare({
      *resolve(fx) {
        const g = fx.game;
        if (g.followers(fx.controller).some((id) => id !== fx.self && hasTrait("童話")(g, id))) yield* fx.draw(1);
      },
    }),
  ],
});
