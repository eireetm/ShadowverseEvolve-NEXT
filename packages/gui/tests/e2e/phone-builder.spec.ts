import { expect, test, type Page } from "@playwright/test";
import { useSettings } from "./helpers";

// The deck builder on a phone (src/decks/phone/), used with a finger. Held upright: the deck over the card pool, a tap on a
// card of the pool adds it, a tap on one of the deck takes a copy out. Held sideways: the deck as a list beside the pool,
// one copy more or fewer in both. A long press reads a card. The deck's leader has a button of its own, beside its menu and
// saving. (The wide layout: builder.spec.ts, tablet.spec.ts.)
const UPRIGHT = { width: 390, height: 844 };
const SIDEWAYS = { width: 740, height: 360 };
/** Half the width of what a finger touches (CSS pixels). */
const FINGER = 18;
const FILE = "e2e-phone-builder-test.json";

test.use({ viewport: UPRIGHT, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

/** A finger on the screen, as the browser gets it from a phone: as wide as one, so that it touches what is beside its middle too. */
class Finger {
  private constructor(
    private readonly page: Page,
    private readonly send: (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) => Promise<unknown>,
  ) {}

  static async on(page: Page): Promise<Finger> {
    const cdp = await page.context().newCDPSession(page);
    return new Finger(page, (type, x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: FINGER, radiusY: FINGER }] }));
  }

  /** A place on the element: its middle, or further `down` (a share of its height). */
  private async place(selector: string, down = 0.5): Promise<{ x: number; y: number }> {
    const target = this.page.locator(selector).first();
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height * down };
  }

  async tap(selector: string, down?: number, ms = 40): Promise<void> {
    const { x, y } = await this.place(selector, down);
    await this.send("touchStart", x, y);
    await this.page.waitForTimeout(ms);
    await this.send("touchEnd");
  }

  /** A long press (long-press.ts waits half a second). */
  hold(selector: string, down?: number): Promise<void> {
    return this.tap(selector, down, 800);
  }

  /** Down or up by `dy`; it rests before it is lifted (a flick would keep the browser from making a click of the next tap). */
  async drag(selector: string, dy: number): Promise<void> {
    const { x, y } = await this.place(selector);
    await this.send("touchStart", x, y);
    for (let i = 1; i <= 10; i++) {
      await this.send("touchMove", x, y + (dy * i) / 10);
      await this.page.waitForTimeout(16);
    }
    await this.page.waitForTimeout(250);
    await this.send("touchEnd");
  }
}

const id = (name: string) => `[data-testid="${name}"]`;
const POOL_CARD = `${id("builder-pool")} .sve-pb-tile`;

/** The builder with a deck (SD01: 40 cards and 8 to evolve into), a finger over it, and what went wrong on the page. */
async function openBuilder(page: Page, settings: Record<string, unknown> = {}): Promise<{ finger: Finger; problems: string[]; asked: string[] }> {
  const problems: string[] = [];
  const asked: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => {
    asked.push(d.message());
    void d.accept();
  });
  await useSettings(page, { uiLang: "en", cardLang: "en", builderDeck: "samples/sd01.json", ...settings });
  await page.goto("/");
  const decks = page.getByTestId("menu-decks");
  await expect(decks).toBeEnabled({ timeout: 120_000 });
  await decks.tap();
  await expect(page.locator(".sve-builder-phone:not([data-loading])")).toBeVisible();
  await expect(page.locator(POOL_CARD).first()).toBeVisible();
  await expect(page.getByTestId("builder-section-main")).toHaveText("Main deck 40");
  return { finger: await Finger.on(page), problems, asked };
}

const copiesIn = (page: Page, section: "main" | "evolve", n: number) => expect(page.getByTestId(`builder-section-${section}`)).toHaveText(`${section === "main" ? "Main deck" : "Evolve"} ${n}`);
const settled = (page: Page) => expect(page.getByTestId("builder-pool")).not.toHaveAttribute("data-stale");
const box = async (page: Page, name: string) => (await page.getByTestId(name).boundingBox())!;

test("held upright: the deck over the pool; a tap adds a card or takes one out, which can be undone; the grip gives the deck more room", async ({ page }) => {
  const { finger, problems } = await openBuilder(page);
  // Both in sight, the deck above; every card of it once, with its copies.
  const deck = await box(page, "builder-deck");
  const pool = await box(page, "builder-pool");
  expect(deck.y + deck.height).toBeLessThanOrEqual(pool.y);
  expect(pool.y + pool.height).toBeLessThanOrEqual(UPRIGHT.height + 1);
  const tiles = page.locator(`${id("builder-deck")} .sve-pb-tile`);
  const printings = () => tiles.evaluateAll((all) => all.map((tile) => (tile as HTMLElement).dataset.printing));
  const before = await printings();
  expect(new Set(before).size).toBe(before.length);

  // A tap on the deck takes a copy out; undone, it is back in its place.
  const copies = tiles.first().locator(".sve-pb-copies");
  const had = await copies.innerText();
  await finger.tap(`${id("builder-deck")} .sve-pb-tile`);
  await copiesIn(page, "main", 39);
  await expect(page.getByTestId("builder-save")).toHaveAttribute("data-unsaved");
  await expect(page.getByTestId("builder-note")).toContainText("Undo");
  await finger.tap(id("builder-undo"));
  await copiesIn(page, "main", 40);
  expect(await printings()).toEqual(before);
  await expect(copies).toHaveText(had);

  // A tap on the pool adds the card: its section shows, and the card in it.
  await finger.tap(id("builder-class"));
  await finger.tap(`${id("builder-filter-type")} [data-option=evolve]`);
  await finger.tap(id("builder-filters-show"));
  await settled(page);
  const added = await page.locator(POOL_CARD).first().getAttribute("data-printing");
  await finger.tap(POOL_CARD);
  await copiesIn(page, "evolve", 9);
  await expect(page.getByTestId("builder-deck")).toHaveAttribute("data-section", "evolve");
  await expect(page.locator(`${id("builder-deck")} [data-printing="${added}"]`).first()).toBeInViewport({ ratio: 0.9 });
  await finger.tap(id("builder-section-main"));
  await expect(page.getByTestId("builder-deck")).toHaveAttribute("data-section", "main");

  // The grip: more room for the deck, kept for the next time; one row of cards stays, and enough of the pool.
  await finger.drag(id("builder-grip"), 80);
  expect(Math.abs((await box(page, "builder-deck")).height - deck.height - 80)).toBeLessThanOrEqual(4);
  await finger.drag(id("builder-grip"), 600);
  expect((await box(page, "builder-pool")).height).toBeGreaterThan(120);
  await finger.drag(id("builder-grip"), -700);
  expect(Math.round((await box(page, "builder-deck")).height)).toBe(76);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem("sve-gui-settings")!) as { builderDeckHeight: number }).builderDeckHeight)).toBeCloseTo(76 / UPRIGHT.height, 2);
  expect(problems).toEqual([]);
});

test("held upright: a long press reads a card under the pool, with one copy more or fewer; a tap then reads another", async ({ page }) => {
  const { finger, problems } = await openBuilder(page);
  const details = page.getByTestId("builder-details");
  const copies = page.getByTestId("builder-copies");
  await finger.hold(`${POOL_CARD} >> nth=1`);
  await expect(details).toBeVisible();
  await copiesIn(page, "main", 40);
  await expect(copies).toHaveAttribute("data-count", "0");
  // The pool stays in sight over it, with the card pressed.
  const pool = await box(page, "builder-pool");
  expect(pool.y + pool.height).toBeLessThanOrEqual((await details.boundingBox())!.y + 1);
  await expect(page.locator(`${POOL_CARD}[data-open]`)).toBeInViewport({ ratio: 0.9 });

  // An evolved card or not: its copies go to its own section.
  await finger.tap(id("builder-plus"));
  await expect(copies).toHaveAttribute("data-count", "1");
  await finger.tap(id("builder-minus"));
  await expect(copies).toHaveAttribute("data-count", "0");
  await expect(page.getByTestId("builder-minus")).toBeDisabled();

  // A tap on another card, of the pool or of the deck, reads it: the deck stays as it is.
  const first = await details.getAttribute("data-def");
  await finger.tap(`${POOL_CARD} >> nth=3`);
  await expect(details).not.toHaveAttribute("data-def", first!);
  await finger.tap(`${id("builder-deck")} .sve-pb-tile`);
  await expect(copies).not.toHaveAttribute("data-count", "0");
  await copiesIn(page, "main", 40);

  // Pulled down by its edge, it goes; the cross does the same.
  await finger.drag(".sve-pb-details-grip", 140);
  await expect(details).toHaveCount(0);
  await finger.hold(`${id("builder-deck")} .sve-pb-tile`);
  await expect(details).toBeVisible();
  await copiesIn(page, "main", 40);
  await finger.tap(id("builder-details-close"));
  await expect(details).toHaveCount(0);
  expect(problems).toEqual([]);
});

for (const [name, viewport] of [
  ["upright", UPRIGHT],
  ["sideways", SIDEWAYS],
] as const) {
  test(`held ${name}: the leader has a button of its own beside the menu and saving, two in Cross Craft`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { finger, problems } = await openBuilder(page);
    // From the left: the deck's name, the leader, the menu, saving; all on the screen.
    const inOrder = async (names: string[]) => {
      const boxes = [];
      for (const n of names) boxes.push(await box(page, n));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x, `${names[i]} right of ${names[i - 1]}`).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width - 1);
      expect(boxes.at(-1)!.x + boxes.at(-1)!.width).toBeLessThanOrEqual(viewport.width);
    };
    await inOrder(["builder-deck-name", "builder-leader", "builder-menu", "builder-save"]);
    const leader = page.getByTestId("builder-leader");
    await expect(leader).toHaveText("Leader");
    await expect(leader.locator("img")).toBeVisible();

    // The leaders open at the deck's own, among its class; a long press reads one over them, a tap takes it.
    await finger.tap(id("builder-leader"));
    const picker = page.getByTestId("leader-picker");
    await expect(picker.locator(".sve-leader-current")).toBeInViewport();
    await expect(picker.locator('.sve-pb-chip[aria-pressed="true"]')).toHaveText("Forestcraft");
    const others = ".sve-leader-option[data-leader]:not(.sve-leader-current)";
    await finger.hold(others);
    await expect(page.getByTestId("builder-details")).toBeVisible();
    await expect(page.getByTestId("builder-copies")).toHaveCount(0);
    await finger.tap(id("builder-details-close"));
    await expect(page.getByTestId("builder-details")).toHaveCount(0);
    await expect(picker).toBeVisible();
    const taken = (await page.locator(`${others} .sve-leader-name`).first().innerText()).trim();
    await finger.tap(others);
    await expect(picker).toHaveCount(0);
    await expect(leader).toHaveAttribute("aria-label", `Leader: ${taken}`);

    // Cross Craft (CR Appendix B-2 6.1.1.1): a second button, a figure until a leader is chosen.
    await finger.tap(id("builder-menu"));
    await finger.tap(`${id("format-select")} [data-option=crossCraft]`);
    await finger.tap(id("builder-deck-menu-close"));
    await inOrder(["builder-deck-name", "builder-leader", "builder-leader2", "builder-menu", "builder-save"]);
    await expect(leader).toHaveText("Leader 1");
    const second = page.getByTestId("builder-leader2");
    await expect(second).toHaveAttribute("data-none");
    await finger.tap(id("builder-leader2"));
    await finger.tap(".sve-leader-classes [data-class=Swordcraft]");
    await finger.tap(".sve-leader-option[data-leader]");
    await expect(second.locator("img")).toBeVisible();
    await expect(page.getByTestId("builder-deck-name")).toContainText("Forestcraft / Swordcraft");
    expect(problems).toEqual([]);
  });
}

test("held sideways: the deck as a list beside the pool, copies more or fewer in both; a card is read in the list's place", async ({ page }) => {
  await page.setViewportSize(SIDEWAYS);
  const { finger, problems } = await openBuilder(page);
  const pool = await box(page, "builder-pool");
  const deck = await box(page, "builder-deck");
  expect(pool.x + pool.width).toBeLessThanOrEqual(deck.x + 1);
  const row = `${id("builder-deck")} .sve-pb-row`;
  const copies = page.locator(row).first().locator(".sve-pb-steps b");
  const had = Number(await copies.innerText());
  expect(had).toBeGreaterThan(1);
  await finger.tap(`${row} >> nth=0 >> ${id("step-less")}`);
  await expect(copies).toHaveText(String(had - 1));
  await copiesIn(page, "main", 39);
  await finger.tap(`${row} >> nth=0 >> ${id("step-more")}`);
  await copiesIn(page, "main", 40);
  await expect(page.getByTestId("builder-note")).toHaveCount(0);

  // The row's last copy goes with a note that brings it back.
  const rows = await page.locator(row).count();
  for (let i = 0; i < had; i++) await finger.tap(`${row} >> nth=0 >> ${id("step-less")}`);
  await expect(page.locator(row)).toHaveCount(rows - 1);
  await finger.tap(id("builder-undo"));
  await expect(page.locator(row)).toHaveCount(rows);
  await expect(copies).toHaveText("1");
  const now = 40 - had + 1;
  await copiesIn(page, "main", now);

  // The pool: a card in the deck has the two small buttons too, along its bottom. A finger on the picture over them is wide
  // enough to touch them as well: it still adds the card, and a long press there reads it.
  await finger.tap(id("builder-filters-open"));
  await page.getByTestId("builder-filter-set").selectOption("SD01");
  await finger.tap(`${id("builder-filter-type")} [data-option=follower]`);
  await finger.tap(id("builder-filters-show"));
  await settled(page);
  const inDeck = `${POOL_CARD}:has(.sve-pb-steps)`;
  await finger.tap(`${inDeck} >> nth=1 >> .sve-pb-card`, 0.6);
  await copiesIn(page, "main", now + 1);
  await finger.tap(`${inDeck} >> nth=1 >> ${id("step-less")}`);
  await copiesIn(page, "main", now);
  await finger.tap(`${inDeck} >> nth=1 >> ${id("step-more")}`);
  await copiesIn(page, "main", now + 1);
  await finger.hold(`${inDeck} >> nth=1 >> .sve-pb-card`, 0.6);
  const details = page.getByTestId("builder-details");
  await expect(details).toBeVisible();
  await copiesIn(page, "main", now + 1);
  const shown = (await details.boundingBox())!;
  expect(shown.x).toBeGreaterThanOrEqual(pool.x + pool.width - 1);
  expect(shown.height).toBe(SIDEWAYS.height);
  await finger.tap(id("builder-details-close"));

  // A name of the list opens its card.
  const name = (await page.locator(`${row} .sve-pb-row-name`).first().innerText()).trim();
  await finger.tap(`${row} .sve-pb-row-name`);
  await expect(details.locator(".sve-details-name")).toHaveText(name);
  expect(problems).toEqual([]);
});

test("a phone's filters: the words, the costs and the class over the pool, all of them in a panel", async ({ page }) => {
  const { finger, problems } = await openBuilder(page);
  const results = page.getByTestId("builder-results");
  const all = await results.innerText();
  // The search takes the row while words are typed; then they are a chip that a tap takes off.
  await finger.tap(id("builder-search-open"));
  await expect(page.getByTestId("builder-search")).toBeFocused();
  await page.keyboard.type("SD01-001");
  await expect(results).toHaveText("1 cards");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("builder-search")).toHaveCount(0);
  await expect(page.getByTestId("builder-words")).toHaveText("SD01-001");
  await finger.tap(id("builder-words-clear"));
  await expect(results).toHaveText(all);

  // A cost is one tap, on or off.
  await finger.tap(id("builder-cost-1"));
  await expect(page.getByTestId("builder-cost-1")).toHaveAttribute("aria-pressed", "true");
  await expect(results).not.toHaveText(all);
  await finger.tap(id("builder-cost-1"));
  await expect(results).toHaveText(all);

  // The panel: its button tells how many cards there are; outside it, the filters on are counted and taken off one by one.
  await finger.tap(id("builder-filters-open"));
  await finger.tap(`${id("builder-filter-class")} [data-option=Runecraft]`);
  await finger.tap(`${id("builder-filter-type")} [data-option=spell]`);
  await page.getByTestId("builder-filter-set").selectOption("BP01");
  await settled(page);
  const n = (await results.innerText()).replace(/\D/g, "");
  await expect(page.getByTestId("builder-filters-show")).toHaveText(`Show ${n} cards`);
  await finger.tap(id("builder-filters-show"));
  await expect(page.getByTestId("builder-filters")).toHaveCount(0);
  await expect(page.locator(".sve-pb-on")).toHaveText("3");
  await expect(page.getByTestId("builder-class")).toHaveText("Runecraft");
  await finger.tap(id("builder-on-type"));
  await expect(page.locator(".sve-pb-on")).toHaveText("2");
  await finger.tap(id("builder-filters-open"));
  await finger.tap(id("builder-filters-clear"));
  await finger.tap(id("builder-filters-close"));
  await expect(results).toHaveText(all);
  await expect(page.locator(".sve-pb-on")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("held upright, the pool searched with the on-screen keyboard up: the deck gives it its room until the keyboard is gone", async ({ page }) => {
  const { finger, problems } = await openBuilder(page);
  // The keyboard takes its room from the window, as in the Android app.
  const low = { ...UPRIGHT, height: UPRIGHT.height - 310 };
  const [deck, field] = [page.getByTestId("builder-deck"), page.getByTestId("builder-search")];
  const { height } = await box(page, "builder-pool");
  await finger.tap(id("builder-search-open"));
  await expect(field).toBeFocused();
  await page.setViewportSize(low);
  await expect(deck).toBeHidden();
  await expect(field).toBeFocused();
  expect((await box(page, "builder-pool")).height).toBeGreaterThan(0.9 * height);
  await page.keyboard.type("SD01-011");
  await expect(page.getByTestId("builder-results")).toHaveText("1 cards");
  // A tap on a card adds it and leaves the field; the deck comes back once the window has its height again.
  await finger.tap(POOL_CARD);
  await copiesIn(page, "main", 41);
  await expect(field).toHaveCount(0);
  await expect(deck).toBeHidden();
  await page.setViewportSize(UPRIGHT);
  await expect(deck).toBeVisible();

  // A window that is low without a keyboard (a split screen) has its deck, typed in or not.
  await page.setViewportSize(low);
  await expect(page.locator(".sve-builder-phone")).toHaveCSS("height", `${low.height}px`);
  await expect(deck).toBeVisible();
  await page.setViewportSize(UPRIGHT);
  await finger.tap(id("builder-words"));
  await expect(field).toBeFocused();
  await page.setViewportSize(low);
  await expect(deck).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(deck).toBeVisible();
  expect(problems).toEqual([]);
});

test("a phone's deck menu: a new deck named, saved in a file of its own, told what it lacks, and deleted", async ({ page }) => {
  const { finger, problems, asked } = await openBuilder(page);
  const inMenu = async (item: string) => {
    await finger.tap(id("builder-menu"));
    await finger.tap(id(item));
  };
  await inMenu("builder-new");
  await expect(page.getByTestId("builder-deck-menu")).toHaveCount(0);
  await copiesIn(page, "main", 0);
  await expect(page.getByTestId("builder-leader")).toHaveAttribute("data-none");
  // Cards go to their place by cost while the deck is in that order.
  await finger.tap(id("builder-class"));
  await finger.tap(`${id("builder-filter-type")} [data-option=follower]`);
  await finger.tap(id("builder-filters-show"));
  for (const cost of ["3", "1", "2"]) {
    await finger.tap(id(`builder-cost-${cost}`));
    await expect(page.getByTestId(`builder-cost-${cost}`)).toHaveAttribute("aria-pressed", "true");
    await settled(page);
    await finger.tap(POOL_CARD);
  }
  await expect(page.locator(`${id("builder-deck")} .sve-stat-cost`)).toHaveText(["1", "2", "3"]);
  // Its name, and saving: the first time a file name is asked for.
  await finger.tap(id("builder-deck-name"));
  await page.getByTestId("builder-name").fill("E2E phone test");
  await finger.tap(id("builder-deck-menu-close"));
  await finger.tap(id("builder-save"));
  await page.getByTestId("builder-saveas-name").fill(FILE);
  await finger.tap(id("builder-saveas-ok"));
  const told = page.getByTestId("format-problems");
  await expect(told).toContainText("The main deck has");
  await finger.tap(id("format-problems-ok"));
  await expect(page.getByTestId("builder-save")).not.toHaveAttribute("data-unsaved");
  await expect(page.getByTestId("builder-deck-name")).toContainText("E2E phone test");

  // Leaving tells it again; staying stays.
  await finger.tap(id("builder-back"));
  await finger.tap(id("format-problems-stay"));
  await expect(told).toHaveCount(0);
  // A card just taken out can't be put back into another deck: that offer goes once the menu is open.
  await finger.tap(`${id("builder-deck")} .sve-pb-card`);
  await expect(page.getByTestId("builder-undo")).toBeVisible();
  // The file is in the list to open; another one opens from it; this one is deleted.
  await finger.tap(id("builder-menu"));
  await expect(page.getByTestId("builder-undo")).toHaveCount(0);
  await expect(page.getByTestId("builder-file")).toHaveValue(FILE);
  await page.getByTestId("builder-file").selectOption("samples/sd02.json");
  await expect(page.getByTestId("builder-deck-menu")).toHaveCount(0);
  await copiesIn(page, "main", 40);
  await finger.tap(id("builder-menu"));
  await page.getByTestId("builder-file").selectOption(FILE);
  await expect(page.getByTestId("builder-deck-name")).toContainText("E2E phone test");
  const questions = asked.length;
  await inMenu("builder-delete");
  await expect.poll(() => asked.length).toBe(questions + 1);
  await finger.tap(id("builder-menu"));
  await expect(page.getByTestId("builder-file").locator(`option[value="${FILE}"]`)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the phone turned: the deck, the card being read and the pool's place stay", async ({ page }) => {
  const { finger, problems } = await openBuilder(page);
  await finger.tap(`${id("builder-deck")} .sve-pb-tile`);
  await copiesIn(page, "main", 39);
  await page.getByTestId("builder-pool").evaluate((pool) => (pool.scrollTop = 1500));
  await page.waitForTimeout(400);
  const topCard = () =>
    page.getByTestId("builder-pool").evaluate((pool) => {
      const top = pool.getBoundingClientRect().top;
      return [...pool.querySelectorAll<HTMLElement>(".sve-pb-tile")].find((tile) => tile.getBoundingClientRect().bottom > top + 4)!.dataset.printing;
    });
  const seen = await topCard();
  await page.setViewportSize(SIDEWAYS);
  await expect(page.locator('.sve-builder-phone[data-phone="landscape"]')).toBeVisible();
  await copiesIn(page, "main", 39);
  await expect(page.locator(`${POOL_CARD}[data-printing="${seen}"]`)).toBeInViewport();
  // A busy phone tells the page long after the turn that the pool was scrolled: that wasn't the person.
  await page.waitForTimeout(600);
  await page.getByTestId("builder-pool").dispatchEvent("scroll");
  await finger.tap(`${id("builder-deck")} .sve-pb-row-name`);
  const read = await page.getByTestId("builder-details").getAttribute("data-def");
  await page.setViewportSize(UPRIGHT);
  await expect(page.locator('.sve-builder-phone[data-phone="portrait"]')).toBeVisible();
  await expect(page.getByTestId("builder-details")).toHaveAttribute("data-def", read!);
  await finger.tap(id("builder-details-close"));
  await expect.poll(topCard).toBe(seen);
  expect(problems).toEqual([]);
});
