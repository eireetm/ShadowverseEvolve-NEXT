import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { showSidebar, startGame, useSettings } from "./helpers";

// Redrawing the opening hand (CR 6.2.1.8): the hand goes to the bottom of the deck in the order the person chooses. The
// "Redraw" button opens the decision window with the hand as a pile; a card is dragged to its place, or "Up" and "Down"
// move it there at once; "Cancel" goes back to keeping or redrawing, "Look at the table" folds the window away with the order
// kept, and the order chosen is the one the engine gets (the bug report file's answers).

/** The cards of the pile, top first. */
async function order(page: Page): Promise<string[]> {
  const rows = page.locator("[data-card-order]");
  const out: string[] = [];
  for (let i = 0; i < (await rows.count()); i++) out.push((await rows.nth(i).getAttribute("data-card-order"))!);
  return out;
}

/** A new game up to keeping or redrawing the hand. */
async function toMulligan(page: Page): Promise<Locator> {
  await useSettings(page, { uiLang: "en", botDelayMs: 0, setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  await startGame(page);
  const bar = page.locator(".sve-decision");
  for (let i = 0; i < 40 && (await bar.getAttribute("data-decision")) !== "mulligan"; i++) {
    if ((await bar.getAttribute("data-decision")) === "chooseTurnOrder") await page.getByTestId("table-first").click();
    await page.waitForTimeout(100);
  }
  await expect(bar).toHaveAttribute("data-decision", "mulligan");
  return bar;
}

/** The middle of the `n`th row of the pile, over its card's picture. */
async function row(page: Page, n: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator("[data-card-order]").nth(n).locator(".sve-card").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("redrawing: the hand's order on the bottom of the deck is the person's", async ({ page }) => {
  const bar = await toMulligan(page);

  await page.getByTestId("table-redraw").click();
  await expect(page.locator("[data-card-order]")).toHaveCount(4);
  const hand = await order(page);
  // The first card goes down one, the last one up one: the list shows it at once.
  await page.getByTestId("order-down").first().click();
  await page.getByTestId("order-up").last().click();
  expect(await order(page)).toEqual([hand[1], hand[0], hand[3], hand[2]]);
  await expect(page.getByTestId("order-up").first()).toBeDisabled();
  await expect(page.getByTestId("order-down").last()).toBeDisabled();

  // Cancel: back to keeping or redrawing; nothing was answered.
  await page.getByTestId("mulligan-cancel").click();
  await expect(page.getByTestId("card-order")).toHaveCount(0);
  await expect(page.getByTestId("table-keep")).toBeVisible();
  await expect(bar).toHaveAttribute("data-decision", "mulligan");

  // Redraw with the third card on top.
  await page.getByTestId("table-redraw").click();
  expect(await order(page)).toEqual(hand);
  await page.getByTestId("order-up").nth(2).click();
  await page.getByTestId("order-up").nth(1).click();
  const chosen = [hand[2], hand[0], hand[1], hand[3]];
  expect(await order(page)).toEqual(chosen);
  await page.getByTestId("mulligan-redraw").click();
  await expect(bar).not.toHaveAttribute("data-decision", "mulligan");

  // The engine got that order.
  await showSidebar(page);
  await page.getByRole("button", { name: /^Debug$/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Save a bug report file$/ }).click();
  const replay = JSON.parse(readFileSync((await (await download).path())!, "utf8")) as { inputs: { input: { type: string; redraw?: boolean; bottomOrder?: string[] } }[] };
  const redraws = replay.inputs.map((recorded) => recorded.input).filter((input) => input.type === "mulligan" && input.redraw);
  expect(redraws.map((input) => input.bottomOrder)).toContainEqual(chosen);
});

test("redrawing: a card is dragged to its place, and the order is kept while looking at the table", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await toMulligan(page);
  await page.getByTestId("table-redraw").click();
  await expect(page.locator("[data-card-order]")).toHaveCount(4);
  const hand = await order(page);

  // The first card to the third place: it follows the pointer, and the others make room at once.
  const from = await row(page, 0);
  const to = await row(page, 2);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, to.y, { steps: 10 });
  await expect(page.locator(".sve-order-held")).toHaveAttribute("data-card-order", hand[0]!);
  expect(await order(page)).toEqual([hand[1], hand[2], hand[0], hand[3]]);
  // Escape puts the pile back; the button let go after it changes nothing.
  await page.keyboard.press("Escape");
  expect(await order(page)).toEqual(hand);
  await page.mouse.up();
  await expect(page.locator(".sve-order-held")).toHaveCount(0);
  expect(await order(page)).toEqual(hand);

  // The last one to the top, past it.
  const last = await row(page, 3);
  await page.mouse.move(last.x, last.y);
  await page.mouse.down();
  await page.mouse.move(last.x, from.y - 60, { steps: 10 });
  await page.mouse.up();
  const chosen = [hand[3], hand[0], hand[1], hand[2]];
  expect(await order(page)).toEqual(chosen);

  // Folded, to look at the table: the button that brings it back stands where "Redraw" did; the order is as it was left.
  await page.getByTestId("decision-fold").click();
  await expect(page.getByTestId("decision-dialog")).toBeHidden();
  await expect(page.getByTestId("table-keep")).toBeVisible();
  await expect(page.getByTestId("table-redraw")).toHaveCount(0);
  await page.getByTestId("table-unfold").click();
  await expect(page.getByTestId("decision-dialog")).toBeVisible();
  await expect(page.getByTestId("table-unfold")).toHaveCount(0);
  expect(await order(page)).toEqual(chosen);
  expect(problems).toEqual([]);
});

// Where the window shows the whole pile, and where it has to scroll (a finger then drags a card by its number).
for (const [screen, viewport] of [["a phone held upright", { width: 390, height: 844 }], ["a short phone held sideways", { width: 667, height: 320 }]] as const) {
  test.describe(screen, () => {
    test.use({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

    test("redrawing: a finger drags a card by its number", async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(e.message));
      await toMulligan(page);
      await page.getByTestId("table-redraw").tap();
      await expect(page.locator("[data-card-order]")).toHaveCount(4);
      // Who goes first, told over the table for three seconds, isn't in the way.
      await expect(page.getByTestId("turn-order")).toHaveCount(0, { timeout: 1500 });
      const hand = await order(page);
      const number = page.locator("[data-card-order]").first().locator(".sve-order-position");
      const box = (await number.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const step = (await row(page, 1)).y - (await row(page, 0)).y;
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 12; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (step * i) / 12 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(() => order(page)).toEqual([hand[1], hand[0], hand[2], hand[3]]);
      expect(problems).toEqual([]);
    });
  });
}
