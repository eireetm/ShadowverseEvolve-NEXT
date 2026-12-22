import { expect, test, type Page } from "@playwright/test";
import { pressAnnouncementOk, startGame, toMainPhase, useSettings } from "./helpers";

// A phone held upright: from the top a bar, the card panel, the players with the turn between them, the table (its mats
// as wide as the screen, your hand a row under them, played by tapping as anywhere) and the bar of buttons; the log comes
// down over the players and the table, as far as a finger drags it.
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

/** A long press of a finger on a card (the pointer events of a touch, held longer than long-press.ts waits): its name. */
async function longPress(page: Page, selector: string): Promise<string> {
  const outer = page.locator(selector).first();
  const target = (await outer.locator(".sve-card-art").count()) > 0 ? outer.locator(".sve-card-art").first() : outer;
  const card = (await outer.getAttribute("title")) !== null ? outer : outer.locator(".sve-card[title]").first();
  const name = (await card.getAttribute("title")) ?? "";
  const box = (await target.boundingBox())!;
  const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, pointerType: "touch", pointerId: 11, isPrimary: true };
  await target.dispatchEvent("pointerover", at);
  await target.dispatchEvent("pointerdown", { ...at, button: 0 });
  await page.waitForTimeout(700);
  await page.evaluate(`window.dispatchEvent(new PointerEvent("pointerup", ${JSON.stringify(at)}))`);
  await target.dispatchEvent("click", at);
  return name;
}

/**
 * A finger drags the lower edge of the log by `dy` pixels, and rests before it is lifted: right after a flick, the browser
 * makes no click of the next tap.
 */
async function dragLog(page: Page, dy: number): Promise<void> {
  const grip = (await page.getByTestId("phone-log-grip").boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: Math.max(1, y + (dy * i) / 12) }] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(250);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("a phone held upright: bars above and under the table, the mats as wide as the screen, a game played by tapping", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", botDelayMs: 0, setupDecks: ["samples/sd01.json", "samples/sd02.json"], setupControllers: ["human", "greedy"] });
  await page.goto("/");
  const play = page.getByTestId("menu-play");
  await expect(play).toBeEnabled({ timeout: 120_000 });
  await play.tap();
  await expect(page.getByTestId("start-game")).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId("start-game").tap();
  const table = page.locator('.sve-table[data-phone="portrait"]');
  await expect(table).toBeVisible();

  // From the top: the bar, the card panel, the players, the table, the bar of buttons, one under the other, all on the screen.
  const boxes = [];
  for (const part of [page.getByTestId("phone-tools"), page.getByTestId("game-left"), page.getByTestId("phone-right"), table, page.getByTestId("phone-bottom")]) {
    boxes.push((await part.boundingBox())!);
  }
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height - 1);
  const bottom = boxes[boxes.length - 1]!;
  expect(bottom.y + bottom.height).toBeLessThanOrEqual(844 + 1);
  // The mats are as wide as the screen (nearly), your hand is under them.
  const mats = (await page.locator(".sve-mats").boundingBox())!;
  expect(mats.width).toBeGreaterThan(390 * 0.9);
  const hand = (await page.locator(".sve-hand-own").boundingBox())!;
  expect(hand.y).toBeGreaterThanOrEqual(mats.y + mats.height - 1);
  await expect(page.getByTestId("player-panel-0")).toBeVisible();
  await expect(page.getByTestId("player-panel-1")).toBeVisible();

  // Keep the hand, go first when asked, until your main phase: the buttons are in the bar under the table.
  const bar = page.locator(".sve-decision");
  for (let i = 0; i < 40; i++) {
    const kind = await bar.getAttribute("data-decision");
    if (kind === "mainPhase") break;
    if (kind === "mulligan") await page.getByTestId("table-keep").tap();
    else if (kind === "chooseTurnOrder") await page.getByTestId("table-first").tap();
    else if (kind === "quick") await page.getByTestId("table-pass").tap();
    else if (kind === "announcement") await pressAnnouncementOk(page, true);
    await page.waitForTimeout(150);
  }
  await expect(bar).toHaveAttribute("data-decision", "mainPhase");
  await expect(page.getByTestId("phone-bottom").getByTestId("table-end")).toBeVisible();
  expect([await page.getByTestId("player-order-0").innerText(), await page.getByTestId("player-order-1").innerText()].sort()).toEqual(["1st", "2nd"]);

  // A long press on a card shows it in the card panel.
  const held = await longPress(page, ".sve-mat-opponent [data-card]");
  expect(held).not.toBe("");
  await expect(page.getByTestId("phone-panel")).toContainText(held);

  // A tap on a card the main phase lets you play (your hand isn't folded upright): its menu; tap "Play".
  const lit = page.locator(".sve-hand-own .sve-card-action");
  if ((await lit.count()) > 0) {
    const before = Number(await bar.getAttribute("data-inputs"));
    const card = (await lit.first().boundingBox())!;
    await page.touchscreen.tap(card.x + 8, card.y + card.height / 2);
    const item = page.getByTestId("card-menu").getByRole("menuitem").first();
    await expect(item).toBeVisible();
    await item.tap();
    await expect.poll(async () => Number(await bar.getAttribute("data-inputs"))).toBeGreaterThan(before);
  }
  expect(problems).toEqual([]);
});

test("the log comes down over the table under the card panel, as far as a finger drags it; a card it names is read above it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", botDelayMs: 0, setupDecks: ["samples/sd01.json", "samples/sd02.json"], setupControllers: ["human", "greedy"] });
  await startGame(page, "portrait-log");
  await toMainPhase(page);
  const players = (await page.getByTestId("phone-right").boundingBox())!;
  const bottom = (await page.getByTestId("phone-bottom").boundingBox())!;

  // At first from the players down to the bar of buttons; the card panel stays above it.
  await page.getByTestId("phone-log").tap();
  const drawer = page.getByTestId("phone-log-drawer");
  const whole = (await drawer.boundingBox())!;
  expect(Math.abs(whole.y - players.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(whole.y + whole.height - bottom.y)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("phone-panel")).toHaveAttribute("data-panel", "card");

  // A finger drags its lower edge up: the table shows under it, and the log stays at its end.
  await dragLog(page, -300);
  await expect.poll(async () => Math.round(whole.height - (await drawer.boundingBox())!.height)).toBe(300);
  const list = page.locator(".sve-log-lines");
  await expect.poll(() => list.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThanOrEqual(1);

  // A card it names opens above; the log stays. So does a long press on a card of the table.
  const link = page.getByTestId("log-card-link").last();
  const name = await link.innerText();
  await link.tap();
  await expect(page.getByTestId("phone-panel").locator(".sve-details-name")).toHaveText(name);
  await expect(drawer).toBeVisible();
  const leader = await longPress(page, '[data-testid="leader-0"] [data-card]');
  await expect(page.getByTestId("phone-panel").locator(".sve-details-name")).toHaveText(leader);
  await expect(drawer).toBeVisible();

  // Its height is remembered, in the next visit too.
  await page.getByTestId("phone-log-close").tap();
  await expect(drawer).toHaveCount(0);
  await page.getByTestId("phone-log").tap();
  await expect.poll(async () => Math.round(whole.height - (await drawer.boundingBox())!.height)).toBe(300);
  const saved = await page.evaluate(() => (JSON.parse(localStorage.getItem("sve-gui-settings")!) as { portraitLog: number }).portraitLog);
  expect(Math.abs(saved - (whole.height - 300) / whole.height)).toBeLessThan(0.01);
  // A quick drag on a busy phone, let go before the page has drawn any of it, counts all the same.
  await page.getByTestId("phone-log-grip").evaluate((grip) => {
    const { x, y } = grip.getBoundingClientRect();
    const send = (type: string, dy: number) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, clientX: x + 5, clientY: y + 5 + dy }));
    send("pointerdown", 0);
    send("pointermove", 60);
    send("pointermove", 100);
    send("lostpointercapture", 100);
  });
  await expect.poll(async () => Math.round(whole.height - (await drawer.boundingBox())!.height)).toBe(200);
  // Never shorter than its tabs and a few lines.
  await dragLog(page, -800);
  await expect.poll(async () => Math.round((await drawer.boundingBox())!.height)).toBe(136);

  // The game over: the result is told over the table; the log opened then lies over it, to be read and dragged as before.
  await page.getByTestId("phone-log-close").tap();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByTestId("game-concede").tap();
  await expect(page.getByTestId("result-overlay")).toBeVisible();
  await page.getByTestId("phone-log").tap();
  await dragLog(page, 350);
  await expect.poll(async () => Math.round((await drawer.boundingBox())!.height)).toBe(136 + 350);
  await page.getByTestId("log-card-link").last().tap();
  await expect(page.getByTestId("phone-panel").locator(".sve-details-name")).toHaveText(await page.getByTestId("log-card-link").last().innerText());
  // Closed, the result is still there.
  await page.getByTestId("phone-log").tap();
  await expect(page.getByTestId("result-overlay").getByRole("button").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("a question only its window answers: after a look at the table, the way back is in the bar of buttons", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", cardLang: "en", botDelayMs: 0, manualDebug: true, setupControllers: ["human", "greedy"], setupDecks: ["samples/dsd01a.json", "samples/sd02.json"] });
  await startGame(page, "portrait-window");
  await toMainPhase(page);
  // By hand: Mysteria, Magic Founder and an Academic follower into the hand, and Mysteria played: her Fanfare asks whether to
  // pay its cost (reveal that follower).
  const manual = page.getByTestId("manual-dialog");
  const inHand = (name: string) => page.locator(`.sve-hand-own .sve-card[title="${name}"]`).first();
  for (const name of ["Mysteria, Magic Founder", "Palla, Student Teacher"]) {
    await page.getByTestId("deck-0").tap();
    await manual.getByTestId("manual-search").filter({ hasText: name }).first().tap();
    await expect(inHand(name)).toHaveCount(1);
    await page.keyboard.press("Escape");
  }
  await inHand("Mysteria, Magic Founder").click({ position: { x: 8, y: 30 } });
  await manual.getByTestId("manual-play").click();
  const dialog = page.getByTestId("decision-dialog");
  await expect(dialog.getByRole("button", { name: "Yes" })).toBeVisible();

  // The table's own buttons are none: the way back is there alone, on the screen.
  const bar = page.getByTestId("phone-bottom");
  await expect(bar.getByTestId("phone-actions")).toHaveCount(0);
  await dialog.getByTestId("decision-fold").tap();
  await expect(dialog).toBeHidden();
  const back = bar.getByTestId("table-unfold");
  const box = (await back.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await back.tap();
  await expect(dialog.getByRole("button", { name: "Yes" })).toBeVisible();
  await expect(back).toHaveCount(0);
  expect(problems).toEqual([]);
});
