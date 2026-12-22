import { expect, test, type Page } from "@playwright/test";
import { clickCard, showSidebar, startGame, toMainPhase, useSettings } from "./helpers";

// "Arrange" in a cemetery's and a banished zone's window (src/game/board/ZoneBrowser.tsx, pile-drag.ts, pile-order.ts): the
// cards are dragged to other places, on this screen only (the rules don't track their order, CR 4.9.2, 4.10.2). The piles are
// filled by hand (manual debugging).

/** 40 of BP01-124 Undead King ("Fanfare: Select up to 2 followers in your cemetery and add them to your hand"). */
const KINGS = { format: "sve-deck", version: 1, name: "Kings", leader: "SD05-LD01", main: { "BP01-124": 40 }, evolve: {} };

/** How many answers the game has had. */
const inputs = async (page: Page) => Number(await page.locator(".sve-decision").getAttribute("data-inputs"));

/** Press a button of the window for doing things by hand, and wait until the game has done it. */
async function byHand(page: Page, button: string): Promise<void> {
  const before = await inputs(page);
  await page.getByTestId("manual-dialog").getByTestId(button).click();
  await expect.poll(() => inputs(page)).toBeGreaterThan(before);
}

/** Put the top `n` cards of a player's deck into their cemetery. */
async function mill(page: Page, seat: 0 | 1, n: number): Promise<void> {
  await page.getByTestId(`deck-${seat}`).click();
  await page.getByTestId("manual-mill-value").fill(String(n));
  await byHand(page, "manual-mill");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("manual-dialog")).toHaveCount(0);
}

async function startWithCemeteries(page: Page, n: number, settings: Record<string, unknown> = {}): Promise<string[]> {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "zh", cardLang: "cn", botDelayMs: 0, manualDebug: true, setupControllers: ["human", "greedy"], setupDecks: ["samples/sd05.json", "samples/sd02.json"], setupTurnOrder: "player1", ...settings });
  await startGame(page, "zone-order");
  await toMainPhase(page);
  await expect(page.getByTestId("turn-order")).toHaveCount(0);
  for (const seat of [0, 1] as const) await mill(page, seat, n);
  return problems;
}

const open = (page: Page, seat: 0 | 1, zone = "cemetery") => page.locator(`.sve-table [data-zone="${seat}:${zone}"]`).click();
/** The cards in the window, first to last. */
const order = (page: Page) => page.locator("[data-pile-card]").evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.pileCard!));
/** The card on top of a pile on the table. */
const top = (page: Page, seat: 0 | 1, zone = "cemetery") => page.locator(`.sve-table [data-zone="${seat}:${zone}"] .sve-card`).getAttribute("data-card");
const window_ = (page: Page) => page.locator(".sve-zone-window");

function moved(cards: readonly string[], from: number, to: number): string[] {
  const out = [...cards];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** The middle of the card at a place, once nothing slides any more. */
async function at(page: Page, place: number): Promise<{ x: number; y: number }> {
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a.effect as KeyframeEffect).target?.closest("[data-pile-card]")));
  const box = (await page.locator("[data-pile-card]").nth(place).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The mouse takes the card at one place to another; `hold`: and keeps it there. */
async function drag(page: Page, from: number, to: number, hold = false): Promise<void> {
  const [a, b] = [await at(page, from), await at(page, to)];
  await page.mouse.move(a.x - 10, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(b.x - 6, b.y + 8, { steps: 8 });
  if (!hold) await page.mouse.up();
}

test("with the mouse: a card dragged to another place stays there, in the window and on the table; the game isn't touched", async ({ page }) => {
  const problems = await startWithCemeteries(page, 9);
  const before = await inputs(page);
  await open(page, 0);
  const arrange = page.getByTestId("zone-arrange");
  const close = page.getByTestId("zone-close");
  await expect(arrange).toHaveText("手动排序");
  // Beside "close", to its left.
  const [a, b] = [(await arrange.boundingBox())!, (await close.boundingBox())!];
  expect(b.x - (a.x + a.width)).toBeGreaterThan(0);
  expect(b.x - (a.x + a.width)).toBeLessThan(12);
  expect(a.y).toBe(b.y);

  // As the game has them; without the button pressed nothing can be moved.
  let cards = await order(page);
  expect(cards).toHaveLength(9);
  expect(cards.at(-1)).toBe(await top(page, 0));
  await expect(arrange).toHaveAttribute("aria-pressed", "false");
  await drag(page, 0, 3);
  expect(await order(page)).toEqual(cards);
  await expect(window_(page)).toBeVisible();

  // Pressed: the first card to the fourth place. The others make room while it is held.
  await arrange.click();
  await expect(arrange).toHaveAttribute("aria-pressed", "true");
  await drag(page, 0, 3, true);
  await expect(page.locator(".sve-zone-held")).toHaveCount(1);
  await expect.poll(() => order(page)).toEqual(moved(cards, 0, 3));
  await page.mouse.up();
  await expect(page.locator(".sve-zone-held")).toHaveCount(0);
  cards = moved(cards, 0, 3);
  expect(await order(page)).toEqual(cards);
  // Not a click: the card's own window (manual debugging) stays closed.
  await expect(window_(page)).toBeVisible();
  await expect(page.getByTestId("manual-dialog")).toHaveCount(0);

  // Escape while a card is held puts it back, and only that.
  await drag(page, 6, 1, true);
  await expect.poll(() => order(page)).toEqual(moved(cards, 6, 1));
  await page.keyboard.press("Escape");
  await expect.poll(() => order(page)).toEqual(cards);
  await page.mouse.up();
  await expect(window_(page)).toBeVisible();
  await expect(page.getByTestId("manual-dialog")).toHaveCount(0);

  // The last one is the one on top on the table.
  await drag(page, 2, 8);
  cards = moved(cards, 2, 8);
  expect(await order(page)).toEqual(cards);
  await close.click();
  await expect(window_(page)).toHaveCount(0);
  expect(await top(page, 0)).toBe(cards[8]);

  // Opened again: the same order, the button not pressed. A click on a card is a click with it pressed, too.
  await open(page, 0);
  expect(await order(page)).toEqual(cards);
  await expect(arrange).toHaveAttribute("aria-pressed", "false");
  await arrange.click();
  await page.locator("[data-pile-card]").first().click();
  await expect(page.getByTestId("manual-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await inputs(page)).toBe(before);

  // The other player's too; not the evolve deck (its order isn't the person's to choose here).
  await open(page, 1);
  const theirs = await order(page);
  await arrange.click();
  await drag(page, 4, 0);
  expect(await order(page)).toEqual(moved(theirs, 4, 0));
  await close.click();
  await open(page, 0, "evolveDeck");
  await expect(window_(page)).toBeVisible();
  await expect(arrange).toHaveCount(0);
  await close.click();
  expect(await inputs(page)).toBe(before);
  expect(problems).toEqual([]);
});

test("a card put there later comes last, also after an answer taken back; the banished zone; the cards to choose from", async ({ page }) => {
  await page.route("**/api/decks/kings.json", (route) => route.fulfill({ json: KINGS }));
  const problems = await startWithCemeteries(page, 12, { format: "unlimited", setupDecks: ["kings.json", "samples/sd02.json"] });
  const arrange = page.getByTestId("zone-arrange");
  const close = page.getByTestId("zone-close");

  // One more: on top. Put first by hand; taken back; the next one, which gets its number, is on top again.
  await open(page, 0);
  await arrange.click();
  await drag(page, 11, 4);
  const cards = await order(page);
  await close.click();
  await mill(page, 0, 1);
  const late = (await top(page, 0))!;
  expect(cards).not.toContain(late);
  await open(page, 0);
  expect(await order(page)).toEqual([...cards, late]);
  await arrange.click();
  await drag(page, 12, 0);
  expect(await order(page)).toEqual([late, ...cards]);
  await close.click();
  await showSidebar(page);
  await page.getByTestId("tab-debug").click();
  await page.getByTestId("debug-undo").click();
  await expect.poll(() => top(page, 0)).toBe(cards[11]);
  await page.getByTestId("sidebar-hide").click();
  await mill(page, 0, 1);
  await expect.poll(() => top(page, 0)).toBe(late);
  await open(page, 0);
  expect(await order(page)).toEqual([...cards, late]);

  // Three of them banished: that pile has an order of its own (and no stats).
  for (let i = 0; i < 3; i++) {
    if (i > 0) await open(page, 0);
    await page.locator("[data-pile-card]").first().click();
    await byHand(page, "manual-move-banished");
  }
  await open(page, 0, "banished");
  await expect(page.getByTestId("zone-stats-toggle")).toHaveCount(0);
  const banished = await order(page);
  expect(banished).toHaveLength(3);
  await arrange.click();
  await drag(page, 2, 0);
  expect(await order(page)).toEqual(moved(banished, 2, 0));
  await close.click();
  expect(await top(page, 0, "banished")).toBe(banished[1]);

  // An Undead King played by hand (manual debugging: for nothing): the followers of the cemetery, listed as this screen has them.
  await open(page, 0);
  await arrange.click();
  await drag(page, 0, 7);
  await drag(page, 8, 2);
  const piled = await order(page);
  await close.click();
  await clickCard(page.locator(".sve-hand-own .sve-card").first());
  await byHand(page, "manual-play");
  await expect(page.locator(".sve-decision")).toHaveAttribute("data-decision", "selectCards");
  const listed = await page.locator("[data-testid=decision-dialog] .sve-choice-cards .sve-card").evaluateAll((tiles) => tiles.map((tile) => (tile as HTMLElement).dataset.card!));
  expect(listed).toEqual(piled);
  // The one clicked is the one chosen, wherever it is listed.
  await page.locator("[data-testid=decision-dialog] .sve-choice-cards .sve-card").first().click();
  await page.getByTestId("decision-dialog").getByRole("button", { name: /^确定|^确认/ }).click();
  await expect(page.locator(".sve-decision")).toHaveAttribute("data-decision", "mainPhase");
  await open(page, 0);
  expect(await order(page)).toEqual(piled.filter((id) => id !== listed[0]));
  expect(problems).toEqual([]);
});

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

  /** A finger from one point to another; `rest` (ms): it rests on the card first; `stay`: it stays where it went this long. */
  async function finger(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, { rest = 0, stay = 0 } = {}): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
    await send("touchStart", from);
    await page.waitForTimeout(rest);
    for (let i = 1; i <= 12; i++) {
      await send("touchMove", { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(stay);
    await send("touchEnd");
    await cdp.detach();
  }

  test("a window that shows every card: a drag any way moves one", async ({ page }) => {
    const problems = await startWithCemeteries(page, 8);
    await open(page, 0);
    await page.getByTestId("zone-arrange").tap();
    let cards = await order(page);
    // Down, a row of three further.
    await finger(page, await at(page, 1), await at(page, 4));
    await expect.poll(() => order(page)).toEqual(moved(cards, 1, 4));
    cards = await order(page);
    // And up, from the last row to the first.
    await finger(page, await at(page, 6), await at(page, 0));
    await expect.poll(() => order(page)).toEqual(moved(cards, 6, 0));
    cards = await order(page);
    // Past the end of the last row: the last place.
    const [first, last] = [await at(page, 0), await at(page, 7)];
    await finger(page, first, { x: last.x + 100, y: last.y });
    await expect.poll(() => order(page)).toEqual(moved(cards, 0, 7));
    // The next tap is a tap.
    await page.getByTestId("zone-close").tap();
    await expect(window_(page)).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("a window that scrolls: up and down scrolls it, sideways or after resting on a card moves the card", async ({ page }) => {
    const problems = await startWithCemeteries(page, 24);
    await open(page, 0);
    const pane = page.locator(".sve-zone-body");
    const scrolled = () => pane.evaluate((e) => Math.round(e.scrollTop));
    await page.getByTestId("zone-arrange").tap();
    let cards = await order(page);

    // Up at once: the cards scroll, none moves; the buttons stay where they are.
    const close = page.getByTestId("zone-close");
    const there = await close.boundingBox();
    await finger(page, await at(page, 10), await at(page, 1), { stay: 300 });
    await expect.poll(scrolled).toBeGreaterThan(100);
    expect(await order(page)).toEqual(cards);
    expect(await close.boundingBox()).toEqual(there);
    await pane.evaluate((e) => e.scrollTo(0, 0));

    // Sideways at once.
    await finger(page, await at(page, 0), await at(page, 2));
    await expect.poll(() => order(page)).toEqual(moved(cards, 0, 2));
    cards = await order(page);
    // Down after resting on it a moment; nothing scrolls.
    await finger(page, await at(page, 1), await at(page, 7), { rest: 300 });
    await expect.poll(() => order(page)).toEqual(moved(cards, 1, 7));
    expect(await scrolled()).toBe(0);
    cards = await order(page);

    // Held at the bottom edge, the cards scroll under it, to the last row.
    const box = (await pane.boundingBox())!;
    const from = await at(page, 0);
    await finger(page, from, { x: from.x, y: box.y + box.height - 10 }, { rest: 300, stay: 1500 });
    await expect.poll(scrolled).toBeGreaterThanOrEqual(await pane.evaluate((e) => e.scrollHeight - e.clientHeight - 1));
    const place = (await order(page)).indexOf(cards[0]!);
    expect(place).toBeGreaterThanOrEqual(18);
    expect(await order(page)).toEqual(moved(cards, 0, place));

    // A slow tap on a card is still one: its own window (manual debugging) opens.
    const card = await at(page, 23);
    await finger(page, card, card, { rest: 260 });
    await expect(page.getByTestId("manual-dialog")).toBeVisible();
    expect(problems).toEqual([]);
  });
});
