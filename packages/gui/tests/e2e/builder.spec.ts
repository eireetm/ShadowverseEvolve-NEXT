import { expect, test, type Page, type Route } from "@playwright/test";
import { hasCardTexts, useSettings } from "./helpers";

// The deck builder (stage 5): filters, adding by click and drag, removing by right-click and by dragging back to the pool,
// the leader window, save as / delete; the format (Cross Craft: two leaders) and what a deck doesn't meet, told on saving
// and leaving; leaving before the first deck has come, and a deck that can't be loaded.
const FILE = "e2e-builder-test.json";
const CROSS_FILE = "e2e-cross-test.json";
/** The host's deck files: their list (/api/decks) and each deck (/api/decks/<file>). */
const DECK_FILES = /\/api\/decks(\/|$)/;

async function openBuilder(page: Page): Promise<void> {
  await page.goto("/");
  const decks = page.getByTestId("menu-decks");
  await expect(decks).toBeEnabled({ timeout: 120_000 });
  await decks.click();
  await expect(page.locator(".sve-pool-tile").first()).toBeVisible();
}

/**
 * The requests for deck files, held from `hold` until `release` as by a very slow disk. (One route for the whole test:
 * removing a route lets the requests it holds go by itself, and their handler's own `continue` then fails.)
 */
async function slowDeckFiles(page: Page): Promise<{ hold: () => void; release: () => void }> {
  let held: Promise<void> | null = null;
  let open = () => {};
  await page.route(DECK_FILES, async (route: Route) => {
    if (held) await held;
    await route.continue();
  });
  return {
    hold: () => {
      held = new Promise<void>((resolve) => (open = resolve));
    },
    release: () => {
      held = null;
      open();
    },
  };
}

const count = (page: Page, section: "main" | "evolve") => page.locator(`[data-section=${section}] .sve-deck-tile`).count();

/** The pool applies new filters in the background: wait for it before clicking its cards. */
const settled = (page: Page) => expect(page.getByTestId("builder-pool")).not.toHaveAttribute("data-stale");

test("builds a deck: filters, click and drag to add, right-click and drag back to remove, leader, save and delete", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await useSettings(page, { uiLang: "en", builderDeck: null });
  await openBuilder(page);
  await page.getByRole("button", { name: /^New$/ }).click();

  // Forestcraft followers: three clicks add three cards to the main deck.
  await page.getByLabel("Class").selectOption("Forestcraft");
  await page.getByTestId("builder-type").selectOption("follower");
  await settled(page);
  const tiles = page.locator(".sve-pool-tile");
  for (let i = 0; i < 3; i++) await tiles.nth(i).click();
  expect(await count(page, "main")).toBe(3);
  await expect(tiles.first().locator(".sve-pool-count")).toHaveText("×1");

  // Evolve deck cards go to the evolve deck.
  await page.getByTestId("builder-type").selectOption("evolve");
  await settled(page);
  await tiles.first().click();
  expect(await count(page, "evolve")).toBe(1);

  // The card panel: one copy more or fewer of the card it shows (beside "Back"), where a click in the pool puts it.
  await tiles.first().hover();
  await expect(page.getByTestId("builder-copies")).toHaveAttribute("data-count", "1");
  await page.getByTestId("builder-plus").click();
  expect(await count(page, "evolve")).toBe(2);
  await page.getByTestId("builder-minus").click();
  await page.getByTestId("builder-minus").click();
  expect(await count(page, "evolve")).toBe(0);
  await expect(page.getByTestId("builder-minus")).toBeDisabled();
  await page.getByTestId("builder-plus").click();
  expect(await count(page, "evolve")).toBe(1);

  // Drag a card in; right-click one out; drag one back onto the pool.
  await page.getByTestId("builder-type").selectOption("follower");
  await settled(page);
  await tiles.nth(5).dragTo(page.getByTestId("builder-deck"));
  expect(await count(page, "main")).toBe(4);
  await page.locator("[data-section=main] .sve-deck-tile").first().click({ button: "right" });
  expect(await count(page, "main")).toBe(3);
  await page.locator("[data-section=main] .sve-deck-tile").first().dragTo(page.getByTestId("builder-pool"));
  expect(await count(page, "main")).toBe(2);
  // Dropped anywhere else, a deck card stays.
  await page.locator("[data-section=main] .sve-deck-tile").first().dragTo(page.locator(".sve-builder-top"));
  expect(await count(page, "main")).toBe(2);

  // Sorted by cost; the ability filter keeps cards whose text names the ability.
  await page.getByTestId("builder-sort-cost").click();
  await page.getByTestId("builder-ability").selectOption("ward");
  await expect(page.locator(".sve-builder-pool-header strong")).not.toHaveText("0 cards");
  await page.getByTestId("builder-ability").selectOption("any");

  // The search needs every word; "-word" excludes.
  await page.getByRole("button", { name: /^Clear filters$/ }).click();
  await page.getByTestId("builder-search").fill("fairy -fanfare");
  await expect(page.locator(".sve-builder-pool-header strong")).not.toHaveText("0 cards");

  // The leader window.
  await page.getByTestId("builder-leader").click();
  const option = page.locator(".sve-leader-option[data-leader]").first();
  const leader = (await option.locator(".sve-leader-name").innerText()).trim();
  await option.click();
  await expect(page.getByTestId("builder-leader")).toHaveText(`Leader: ${leader}`);

  // Save as a new file; it is listed; delete it.
  await page.getByTestId("builder-name").fill("E2E builder test");
  await page.getByTestId("builder-save").click();
  await page.getByTestId("builder-saveas-name").fill(FILE);
  await page.getByTestId("builder-saveas-ok").click();
  // Two cards are no standard deck: saved all the same, and told why it can't be played.
  await expect(page.getByTestId("format-problems")).toContainText("The main deck has 2 cards");
  await page.getByTestId("format-problems-ok").click();
  await expect(page.getByTestId("builder-file")).toHaveValue(FILE);
  await expect(page.locator(".sve-unsaved")).toHaveCount(0);
  await page.getByTestId("builder-delete").click();
  await expect(page.getByTestId("builder-file").locator(`option[value="${FILE}"]`)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("lists alternate printings, keeps the card panel on the last card, shows a large picture", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", builderDeck: null, builderAllPrintings: false });
  await openBuilder(page);
  await page.getByRole("button", { name: /^New$/ }).click();

  // All versions: Rose Queen's three printings side by side; the Ultimate one goes into the deck as itself.
  await page.getByTestId("builder-all-printings").check();
  await page.getByTestId("builder-search").fill("rose queen");
  const ultimate = page.locator('.sve-pool-tile[data-printing="BP01-U01"]');
  await expect(page.locator('.sve-pool-tile[data-printing="BP01-SL01"]')).toBeVisible();
  await ultimate.click();
  await expect(page.locator('[data-section=main] .sve-deck-tile[data-printing="BP01-U01"]')).toHaveCount(1);
  await expect(page.locator('.sve-pool-tile[data-printing="BP01-001"] .sve-pool-count')).toHaveText("(1)");

  // The card panel keeps the card the pointer left, and names its base card.
  await ultimate.hover();
  await page.mouse.move(5, 5);
  await expect(page.locator(".sve-details-meta")).toContainText("a printing of BP01-001");
  await expect(page.getByTestId("details-printings")).toContainText("BP01-SL01");

  // Its picture, large; Escape closes it.
  await page.getByTestId("details-art").click();
  await expect(page.getByTestId("art-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("art-viewer")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("Cross Craft: two leaders; saving and leaving tell what the deck doesn't meet, and don't stop", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await useSettings(page, { uiLang: "en", builderDeck: null, format: "crossCraft", restrictionLists: { crossCraft: "11_26_EN_CROSS" } });
  await openBuilder(page);
  await page.getByRole("button", { name: /^New$/ }).click();
  await expect(page.getByTestId("format-select")).toHaveValue("crossCraft");
  await expect(page.getByTestId("format-list")).toHaveValue("11_26_EN_CROSS");

  // A Forestcraft and a Swordcraft leader.
  await page.getByTestId("builder-leader").click();
  await page.locator('.sve-leader-option[data-leader="SD01-LD01"]').click();
  await page.getByTestId("builder-leader2").click();
  await page.locator('.sve-leader-option[data-leader="SD02-LD01"]').click();
  await expect(page.getByTestId("builder-leader")).toContainText("Leader 1:");
  await expect(page.getByTestId("builder-leader2")).toContainText("Leader 2:");

  // A Runecraft card goes in: nothing stops it.
  await page.getByTestId("builder-search").fill("SD03-001");
  await settled(page);
  await page.locator(".sve-pool-tile").first().click();
  expect(await count(page, "main")).toBe(1);

  // Saving saves, then tells: the Runecraft card, and 9 cards of each class (the English site's Cross Craft rule).
  await page.getByTestId("builder-name").fill("E2E cross test");
  await page.getByTestId("builder-save").click();
  await page.getByTestId("builder-saveas-name").fill(CROSS_FILE);
  await page.getByTestId("builder-saveas-ok").click();
  const told = page.getByTestId("format-problems");
  await expect(told).toContainText("(Runecraft) is not of the leaders' classes (Forestcraft / Swordcraft)");
  await expect(told).toContainText("at least 9 Forestcraft");
  await page.getByTestId("format-problems-ok").click();
  await expect(page.getByTestId("builder-file")).toHaveValue(CROSS_FILE);

  // Leaving tells too: keep editing, or leave anyway.
  await page.getByTestId("builder-back").click();
  await expect(told).toBeVisible();
  await page.getByTestId("format-problems-stay").click();
  await expect(told).toHaveCount(0);
  await page.getByTestId("builder-delete").click();
  await expect(page.getByTestId("builder-file").locator(`option[value="${CROSS_FILE}"]`)).toHaveCount(0);
  await page.getByTestId("builder-back").click();
  await expect(told).toContainText("Cross Craft needs two leader cards");
  await page.getByTestId("format-problems-leave").click();
  await expect(page.getByTestId("menu-decks")).toBeVisible();
  expect(problems).toEqual([]);
});

test("deck codes: a deck's code, imported back as a new deck; a code copied wrong is refused", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await useSettings(page, { uiLang: "en", builderDeck: "samples/sd02.json" });
  await openBuilder(page);
  await expect(page.getByTestId("builder-name")).toHaveValue(/SD02/);
  const main = await count(page, "main");
  const evolve = await count(page, "evolve");

  await page.getByTestId("builder-deck-code").click();
  const code = await page.getByTestId("deck-code-text").inputValue();
  expect(code).toMatch(/^SVE1-[A-Za-z0-9_-]+$/);
  await page.getByTestId("deck-code-close").click();

  // A new, empty deck; the code brings the cards, the leader and the name back.
  await page.getByRole("button", { name: /^New$/ }).click();
  expect(await count(page, "main")).toBe(0);
  await page.getByTestId("builder-deck-code").click();
  await page.getByTestId("deck-code-input").fill(code.slice(0, code.length - 6));
  await expect(page.getByTestId("deck-code")).toContainText("cut short or was copied wrong");
  await expect(page.getByTestId("deck-code-import")).toBeDisabled();
  await page.getByTestId("deck-code-input").fill(`${code.slice(0, 30)}\n${code.slice(30)}`);
  await expect(page.getByTestId("deck-code-preview")).toContainText("SD02");
  await page.getByTestId("deck-code-import").click();
  await expect(page.getByTestId("deck-code")).toHaveCount(0);
  await expect(page.getByTestId("builder-name")).toHaveValue(/SD02/);
  expect(await count(page, "main")).toBe(main);
  expect(await count(page, "evolve")).toBe(evolve);
  await expect(page.getByTestId("builder-leader")).not.toHaveText(/none/);
  expect(problems).toEqual([]);
});

test("leaving before the first deck has come goes at once, unchecked; edit as text gets the deck being loaded", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", builderDeck: "samples/sd01.json" });
  await page.goto("/");
  const decks = page.getByTestId("menu-decks");
  await expect(decks).toBeEnabled({ timeout: 120_000 });

  // The builder opens on SD01, which doesn't come yet: it shows the empty placeholder.
  const deckFiles = await slowDeckFiles(page);
  deckFiles.hold();
  await decks.click();
  const builder = page.locator(".sve-builder");
  await expect(builder).toHaveAttribute("data-loading", "");
  await expect(page.getByTestId("builder-file")).toHaveValue("");
  // "Edit as text" goes to the text editor at once, with nothing told about the placeholder; it opens SD01.
  await page.getByRole("button", { name: /^Edit as text$/ }).click();
  const text = page.locator(".sve-deck-text");
  await expect(text).toBeVisible();
  deckFiles.release();
  await expect(text).toHaveValue(/leader: SD01-LD01 {2}; \S/);

  // Back in the builder, SD01 held again: "Back" goes to the menu at once.
  deckFiles.hold();
  await page.getByRole("button", { name: /^Back$/ }).click();
  await expect(builder).toHaveAttribute("data-loading", "");
  await page.getByTestId("builder-back").click();
  await expect(decks).toBeVisible();
  deckFiles.release();
  // The requests let go finish before the page closes.
  await page.unrouteAll({ behavior: "wait" });
  expect(problems).toEqual([]);
});

test("a deck that comes late is not put over what was asked for since", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", builderDeck: "samples/sd02.json" });
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "GET" && request.url().includes("/api/decks/")) asked.push(decodeURIComponent(new URL(request.url()).pathname).replace("/api/decks/", ""));
  });
  await openBuilder(page);
  const file = page.getByTestId("builder-file");
  await expect(file).toHaveValue("samples/sd02.json");
  // The deck it opens on is asked for once (also by the dev server's React, which runs everything at the start twice).
  expect(asked).toEqual(["samples/sd02.json"]);

  // SD01 is chosen and doesn't come; then SD03, which does; a card is taken out of it before SD01 comes at last.
  const release: (() => void)[] = [];
  await page.route("**/api/decks/samples/sd01.json", async (route: Route) => {
    await new Promise<void>((resolve) => release.push(resolve));
    await route.continue();
  });
  const late = async () => {
    const came = page.waitForResponse((response) => response.url().endsWith("sd01.json"));
    release.pop()!();
    await (await came).finished();
    await page.waitForTimeout(200);
  };
  await file.selectOption("samples/sd01.json");
  await expect.poll(() => release.length).toBe(1);
  await file.selectOption("samples/sd03.json");
  await expect(file).toHaveValue("samples/sd03.json");
  const main = page.locator('.sve-deck-section[data-section="main"] h3');
  await expect(main).toContainText("40");
  await page.locator('.sve-deck-section[data-section="main"] .sve-deck-tile').first().click({ button: "right" });
  await expect(main).toContainText("39");
  await late();
  await expect(file).toHaveValue("samples/sd03.json");
  await expect(main).toContainText("39");

  // The same with a new deck.
  page.on("dialog", (dialog) => void dialog.accept());
  await file.selectOption("samples/sd01.json");
  await expect.poll(() => release.length).toBe(1);
  await page.getByRole("button", { name: /^New$/ }).click();
  await expect(main).toContainText("0");
  await late();
  await expect(file).toHaveValue("");
  await expect(main).not.toContainText("40");
  expect(problems).toEqual([]);
});

test("a deck that can't be loaded is told, and the builder goes on with a new deck, checked on leaving", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", builderDeck: "samples/sd01.json" });
  await page.route("**/api/decks/samples/sd01.json", (route) => route.fulfill({ status: 500, body: "unreadable" }));
  await openBuilder(page);
  await expect(page.locator(".sve-toast")).toContainText("samples/sd01.json");
  await expect(page.locator(".sve-builder")).not.toHaveAttribute("data-loading");
  await expect(page.getByTestId("builder-file")).toHaveValue("");
  // The first load is over: the new deck is the one the person is building, and leaving tells what it doesn't meet.
  await page.getByTestId("builder-back").click();
  await expect(page.getByTestId("format-problems")).toContainText("The main deck has 0 cards");
  await page.getByTestId("format-problems-leave").click();
  await expect(page.getByTestId("menu-decks")).toBeVisible();
  expect(problems).toEqual([]);
});

test("the card panel: a token a card's text names opens that token there (click or keyboard); the name wraps with the text", async ({ page }) => {
  test.skip(!hasCardTexts, "no card text files on this machine (npm run build:cards writes them)");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", cardLang: "en", builderDeck: null });
  await openBuilder(page);
  // BP01-020 summons Fairies (BP01-T03).
  await page.getByTestId("builder-search").fill("BP01-020");
  await settled(page);
  const card = page.locator(".sve-pool-tile").first();
  await card.hover();
  const link = page.getByTestId("card-text-link").first();
  await expect(link).toHaveAttribute("data-def", "BP01-T03");
  await expect(link).toHaveText("Fairy");
  // Inline text, not a box: a long name breaks across lines like the words around it.
  expect(await link.evaluate((e) => getComputedStyle(e).display)).toBe("inline");
  await link.click();
  await expect(page.locator(".sve-details-name")).toHaveText("Fairy");
  await expect(page.getByTestId("card-text-link")).toHaveCount(0);
  // With its picture: the token's own first printing (no token art chosen).
  await expect(page.getByTestId("details-art").locator("[data-printing]")).toHaveAttribute("data-printing", "BP01-T03");
  // From the keyboard too.
  await card.hover();
  await page.getByTestId("card-text-link").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sve-details-name")).toHaveText("Fairy");
  expect(problems).toEqual([]);
});

test("the card panel: another card a card's text names by its whole name opens there, with its first printing", async ({ page }) => {
  test.skip(!hasCardTexts, "no card text files on this machine (npm run build:cards writes them)");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "zh", cardLang: "cn", builderDeck: null });
  await openBuilder(page);
  // BP16-022: 「如果自己的场上有『天下大盗贼·治右卫门』的话」 (BP14-022).
  await page.getByTestId("builder-search").fill("BP16-022");
  await settled(page);
  await page.locator(".sve-pool-tile").first().hover();
  const link = page.getByTestId("card-text-link").filter({ hasText: "天下大盗贼·治右卫门" });
  await expect(link).toHaveAttribute("data-def", "BP14-022");
  await link.click();
  await expect(page.locator(".sve-details-name")).toHaveText("天下大盗贼·治右卫门");
  await expect(page.getByTestId("details-art").locator("[data-printing]")).toHaveAttribute("data-printing", "BP14-022");
  expect(problems).toEqual([]);
});
