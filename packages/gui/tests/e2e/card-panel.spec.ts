import { expect, test, type Locator, type Page } from "@playwright/test";
import { clickCard, startGame, toMainPhase, useSettings } from "./helpers";

// The card panel beside the table: the mouse has to rest on a card before it shows it, so the way to the panel, over other
// cards, doesn't take the card being read away; and a follower's other form (evolved, or before evolving) opens there with
// a button, from where the way back is to the card as it is in the game.

const middle = async (card: Locator): Promise<{ x: number; y: number }> => {
  const box = (await card.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function game(page: Page, seed: string, problems: string[]): Promise<void> {
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", cardLang: "en", botDelayMs: 0, animations: false, manualDebug: true, setupControllers: ["human", "greedy"], setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  await startGame(page, seed);
  await toMainPhase(page);
}

test("the card panel shows a card once the mouse rests on it: crossing others on the way to the panel changes nothing", async ({ page }) => {
  const problems: string[] = [];
  await game(page, "card-panel-rest", problems);
  const name = page.locator(".sve-details-name");
  // Two cards of different names, each the only one of its name on the table.
  const own = page.locator(".sve-mat-own .sve-leader-card");
  const other = page.locator(".sve-mat-opponent .sve-leader-card");
  const [first, second] = [(await own.getAttribute("title"))!, (await other.getAttribute("title"))!];
  expect(first).not.toBe(second);
  const from = await middle(own);
  const over = await middle(other);
  // (Two moves, as a hand makes many: a busy browser can lose the very first.)
  await page.mouse.move(from.x - 3, from.y);
  await page.mouse.move(from.x, from.y);
  await expect(name).toHaveText(first);

  // Over the other one without resting, on to the panel: still the first.
  await page.mouse.move(over.x, over.y);
  await page.mouse.move(150, 500, { steps: 3 });
  await page.waitForTimeout(350);
  await expect(name).toHaveText(first);

  // Resting on it: that one.
  await page.mouse.move(over.x, over.y);
  await expect(name).toHaveText(second);
  // A press doesn't wait.
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  expect(await name.innerText()).toBe(first);
  await page.mouse.up();
  expect(problems).toEqual([]);
});

test("a follower's other form: evolved and before evolving, back to the card as it is in the game", async ({ page }) => {
  const problems: string[] = [];
  await game(page, "card-panel-forms", problems);
  const manual = page.getByTestId("manual-dialog");
  const stats = page.locator(".sve-details-stats");
  const form = page.getByTestId("details-form");
  // By hand: a Water Fairy (1/1, evolved 2/2) onto the field.
  await page.getByTestId("deck-0").click();
  await manual.getByTestId("manual-search").filter({ hasText: "Water Fairy" }).first().click();
  await page.keyboard.press("Escape");
  await clickCard(page.locator('.sve-hand-own .sve-card[title="Water Fairy"]').first());
  await manual.getByTestId("manual-move-field").click();
  await page.keyboard.press("Escape");
  const fairy = page.locator('.sve-mat-own .sve-field-slot .sve-card[title="Water Fairy"]').first();
  await fairy.hover();
  await expect(stats).toHaveText("Cost1Attack1Defense1");
  await expect(form).toHaveText("View evolved");
  await form.click();
  await expect(page.locator(".sve-details-type")).toContainText("Evolved");
  await expect(stats).toHaveText("Attack2Defense2");
  await expect(form).toHaveText("View before evolving");
  await form.click();
  await expect(stats).toHaveText("Cost1Attack1Defense1");

  // Evolved on the field and damaged: its form before evolving is what is printed, and the way back shows it as it is.
  await fairy.click();
  await manual.getByRole("button", { name: /^Evolve → / }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".sve-mat-own .sve-card-evolved")).toHaveCount(1);
  await fairy.click();
  await manual.getByTestId("manual-damage").click();
  await page.keyboard.press("Escape");
  await fairy.hover();
  await expect(stats).toHaveText("Cost1Attack2Defense1printed 2");
  await form.click();
  await expect(page.locator(".sve-details-type")).not.toContainText("Evolved");
  await expect(stats).toHaveText("Cost1Attack1Defense1");
  await form.click();
  await expect(stats).toHaveText("Cost1Attack2Defense1printed 2");
  // A leader has no other form.
  await page.locator(".sve-mat-own .sve-leader-card").hover();
  await expect(form).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a follower with several evolved forms: a button for each, by its name, in the deck builder too", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", cardLang: "en", builderDeck: null });
  await page.goto("/");
  await expect(page.getByTestId("menu-decks")).toBeEnabled({ timeout: 120_000 });
  await page.getByTestId("menu-decks").click();
  // Orchis, Puppet Girl evolves into either face of a double-faced card.
  await page.getByTestId("builder-search").fill("BP08-002");
  const tile = page.locator('.sve-pool-tile[data-printing="BP08-002"]').first();
  await expect(tile).toBeVisible();
  await tile.hover();
  const name = page.locator(".sve-details-name");
  await expect(name).toHaveText("Orchis, Puppet Girl");
  const forms = page.getByTestId("details-form");
  await expect(page.locator(".sve-details-forms")).toHaveText("View evolved");
  await expect(forms).toHaveText(["Orchis, Resolute Puppet", "Orchis, Vengeful Puppet"]);
  for (const [i, form] of ["Orchis, Resolute Puppet", "Orchis, Vengeful Puppet"].entries()) {
    await forms.nth(i).click();
    await expect(name).toHaveText(form);
    await expect(forms).toHaveText(["View before evolving"]);
    await forms.click();
    await expect(name).toHaveText("Orchis, Puppet Girl");
  }
  expect(problems).toEqual([]);
});
