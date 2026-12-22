import { expect, test, type Page } from "@playwright/test";
import { clickCard, showSidebar, startGame, toMainPhase, useSettings, WARD_DECK } from "./helpers";

// The debug tab's "don't ask in the main phase whether to engage Ward followers" (app/ward-entry.ts): off at first, playing
// one asks as the rules say (CR 12.8.2 (i)); on, it comes onto the field reserved and the main phase goes on, the question
// never shown; the end phase still asks which to engage (CR 7.4.3). (An online game with it: server.spec.ts.)

type Watched = { __asked: number };

/** Count from now on how often the table comes to ask for cards, however short (`asked` reads it). */
async function watchQuestions(page: Page): Promise<void> {
  await page.evaluate(() => {
    const watched = window as unknown as Watched;
    const kind = () => document.querySelector(".sve-decision")?.getAttribute("data-decision");
    watched.__asked = 0;
    let last = kind();
    new MutationObserver(() => {
      const now = kind();
      if (now !== last && now === "selectCards") watched.__asked++;
      last = now;
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-decision"] });
  });
}
const asked = (page: Page) => page.evaluate(() => (window as unknown as Watched).__asked);

test("Ward followers in one's own main phase: asked at first; with the option on not, and the end phase still asks", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.route("**/api/decks/ward.json", (route) => route.fulfill({ json: WARD_DECK }));
  await useSettings(page, {
    uiLang: "zh",
    cardLang: "cn",
    botDelayMs: 0,
    format: "unlimited",
    setupControllers: ["human", "greedy"],
    setupDecks: ["ward.json", "samples/sd01.json"],
    setupTurnOrder: "player1",
  });
  await startGame(page, "ward-e2e");
  await toMainPhase(page);
  const bar = page.locator(".sve-decision");
  const prompt = page.locator(".sve-center-prompt");
  const field = page.locator(".sve-mat-own .sve-field-slot .sve-card[data-def='BP01-146']");
  const inputs = async () => Number(await bar.getAttribute("data-inputs"));
  const play = async () => {
    await clickCard(page.locator(".sve-hand-own .sve-card-action").first());
    await page.getByTestId("card-menu").getByRole("menuitem").first().click();
  };

  // Off: asked, answered by hand.
  await play();
  await expect(prompt).toContainText("这些持有守护的从者要以横置状态置于场上吗？");
  await page.getByTestId("table-none").click();
  await expect(bar).toHaveAttribute("data-decision", "mainPhase");
  await expect(field).toHaveCount(1);

  // The option (its words only), off at first; turned on.
  await showSidebar(page);
  await page.getByTestId("tab-debug").click();
  const option = page.getByTestId("debug-skip-ward-entry");
  await expect(option.locator("..")).toHaveText("主要阶段不询问是否横置守护从者");
  await expect(option).not.toBeChecked();
  await option.check();
  await page.getByTestId("sidebar-hide").click();

  // The end phase still asks which of them to engage.
  await page.getByTestId("table-end").click();
  await expect(prompt).toContainText("可以横置持有守护的从者");
  await page.getByTestId("table-none").click();
  await toMainPhase(page);

  // On: one after the other they come reserved, and the question isn't there at any moment.
  await watchQuestions(page);
  const before = await field.count();
  for (let i = 1; i <= 2; i++) {
    const place = await inputs();
    await play();
    await expect(bar).toHaveAttribute("data-inputs", String(place + 2));
    await expect(bar).toHaveAttribute("data-decision", "mainPhase");
    await expect(field).toHaveCount(before + i);
  }
  await expect(page.locator(".sve-mat-own .sve-field-slot .sve-card-engaged")).toHaveCount(0);
  expect(await asked(page)).toBe(0);

  // "Undo my last answer" goes back to before the last of them was played.
  const place = await inputs();
  await showSidebar(page);
  await page.getByTestId("debug-undo").click();
  await expect(bar).toHaveAttribute("data-inputs", String(place - 2));
  await expect(bar).toHaveAttribute("data-decision", "mainPhase");
  await expect(field).toHaveCount(before + 1);

  // Off again: asked. Turned on with the question on the table: it is answered too.
  await option.uncheck();
  await play();
  await expect(bar).toHaveAttribute("data-decision", "selectCards");
  expect(await asked(page)).toBe(1);
  await option.check();
  await expect(bar).toHaveAttribute("data-decision", "mainPhase");
  await expect(bar).toHaveAttribute("data-inputs", String(place));
  await expect(field).toHaveCount(before + 2);
  await expect(page.locator(".sve-toast")).toHaveCount(0);
  expect(problems).toEqual([]);
});
