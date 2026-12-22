import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, gunzipSync } from "node:zlib";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { clickCard, useSettings, WARD_DECK } from "./helpers";
import { expectSameInputs, playAtRandom, readyBoth, watchProblems } from "./online-helpers";

// Online play through the online server ("use the server"): the server's relay runs on this machine for the tests
// (playwright.config.ts, tests/e2e/relay.ini: plain ws://, three spectator seats a room, a test key). Each page is one
// program; its server configuration is what the settings' window keeps in the browser.

const SERVER = "[server]\nname = e2e\naddress = ws://127.0.0.1:5198\nkey = e2e-test-key-0001\n";
/** Another group's server (tests/e2e/relay2.ini: two spectator seats a room, its own key). */
const FRIENDS = "[server]\nname = friends\naddress = ws://127.0.0.1:5197\nkey = e2e-test-key-0002\n";

/** A program at its online screen, with this server configuration ("" : none). */
async function openOnline(browser: Browser, config: string, settings: Record<string, unknown> = {}, prepare?: (page: Page) => Promise<void>): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await useSettings(page, { uiLang: "en", botDelayMs: 0, ...settings });
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), ["sve-online-server", config] as const);
  await prepare?.(page);
  await page.goto("/");
  await expect(page.getByTestId("menu-online")).toBeEnabled({ timeout: 120_000 });
  await page.getByTestId("menu-online").click();
  await expect(page.getByTestId("online")).toHaveAttribute("data-phase", "idle");
  return page;
}

test("through the online server: a room made with its rules, joined by code, watched, played; a wrong code", async ({ browser }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  watchProblems([host, guest], problems);
  // The server's part comes first, named after the server.
  await expect(host.getByTestId("online-server").locator("h3")).toHaveText("Use the server (e2e)");

  // A code nobody made: said at once.
  await guest.getByTestId("online-server-code").fill("ZZZZZZ");
  await guest.getByTestId("online-server-join").click();
  await expect(guest.getByTestId("online-closed")).toHaveText("There is no room of that code: check the code, or the host has left.");
  await guest.getByTestId("online-again").click();

  // The host chooses the rules, then makes the room.
  await host.getByTestId("online-server-turn-order").selectOption("player1");
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  await guest.getByTestId("online-server-code").fill(code.toLowerCase());
  await guest.getByTestId("online-server-join").click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId("online-connected")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("online-via")).toHaveText("the online server (e2e)");
    await expect(page.locator(".sve-online-facts")).toContainText("Connection: through the server");
    await expect(page.getByTestId("online-rtt")).toHaveText(/\d+ ms/, { timeout: 15_000 });
  }
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 1 goes first");
  // The host can still change them in the room.
  await host.getByTestId("online-turn-order").selectOption("player2");
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 2 goes first");

  // A spectator: the server's seats (three here).
  const spectator = await openOnline(browser, SERVER);
  watchProblems([spectator], problems);
  await spectator.getByTestId("online-server-code").fill(code);
  await spectator.getByTestId("online-server-watch").click();
  await expect(spectator.getByTestId("online-watching")).toBeVisible({ timeout: 30_000 });
  for (const page of [host, guest, spectator]) await expect(page.getByTestId("online-watchers")).toHaveText("Spectators: 1 of 3");

  // The chat goes through the server too.
  await guest.getByTestId("online-chat-input").fill("hello through the server");
  await guest.getByTestId("online-send").click();
  await expect(host.getByTestId("online-chat")).toContainText("hello through the server");
  await expect(spectator.getByTestId("online-chat")).toContainText("hello through the server");

  await readyBoth(host, guest);
  await expect(spectator.locator(".sve-table")).toBeVisible({ timeout: 30_000 });
  await playAtRandom(host, guest, 40, problems, 11);
  await expectSameInputs(host, guest);
  await expect
    .poll(async () => {
      const counts = await Promise.all([host, guest, spectator].map((p) => p.locator(".sve-decision").getAttribute("data-inputs")));
      return counts[0] === counts[1] && counts[1] === counts[2];
    })
    .toBe(true);
  expect(problems).toEqual([]);
});

/**
 * The page's connections to the server, to cut them the way a network would (only the server's: the dev server's own
 * socket stays). A script as text: the tests are type-checked without the browser's types.
 */
async function recordServerSockets(page: Page): Promise<void> {
  await page.addInitScript({
    content: `(() => {
      window.sveSockets = [];
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(url, ...rest) {
          super(url, ...rest);
          if (String(url).includes(":5198")) window.sveSockets.push(this);
        }
      };
    })();`,
  });
}

test("through the online server, a lost connection: the game waits, the other player comes back to the room, it goes on", async ({ browser }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { setupDecks: ["samples/sd02.json", "samples/sd01.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd07.json", "samples/sd01.json"] }, recordServerSockets);
  watchProblems([host, guest], problems);
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await readyBoth(host, guest);
  await playAtRandom(host, guest, 16, problems, 21);

  // The guest's network drops: both are told (the server tells the host), and the game waits.
  await guest.evaluate("window.sveSockets.forEach((socket) => socket.close())");
  for (const page of [host, guest]) await expect(page.getByTestId("game-online")).toHaveAttribute("data-connected", "no");
  const meanwhile = await playAtRandom(host, guest, 3, problems, 22);
  const inputs = async (page: Page) => Number(await page.locator(".sve-decision").getAttribute("data-inputs"));
  const before = await inputs(host);

  // The guest connects again to the same room on the server (the host stayed in it): the game goes on.
  await guest.getByTestId("game-reconnect").click();
  await guest.getByTestId("online-reconnect").click();
  await expect(guest.getByTestId("online-game")).toBeVisible({ timeout: 30_000 });
  await guest.getByTestId("online-to-game").click();
  for (const page of [host, guest]) await expect(page.getByTestId("game-online")).toHaveAttribute("data-connected", "yes", { timeout: 30_000 });
  const after = await playAtRandom(host, guest, 30, problems, 23);
  await expectSameInputs(host, guest);
  if ((await host.locator(".sve-decision").getAttribute("data-decision")) !== "over") expect(after).toBe(30);
  expect(await inputs(host)).toBeGreaterThan(before);
  console.log(`answers while cut off: ${meanwhile}; after reconnecting: ${after}`);
  expect(problems).toEqual([]);
});

/** The games the test relay kept (tests/e2e/relay.ini: [records] dir), one JSON line each. */
function keptGames(): { key: string; record: { format: string; replay: { options: { seed: string }; inputs: unknown[] } } }[] {
  const dir = fileURLToPath(new URL("../../.e2e-relay-records", import.meta.url));
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl.gz"))
    .flatMap((f) => gunzipSync(readFileSync(join(dir, f)), { finishFlush: constants.Z_SYNC_FLUSH }).toString("utf8").split("\n"))
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
}

test("names, the lobby, and a game the server keeps: a public room joined from the lobby, played, conceded", async ({ browser }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { playerName: "小明", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  watchProblems([host, guest], problems);
  // The guest gives a name here (the online screen keeps it in the settings).
  await guest.getByTestId("online-name").fill("小红");
  await expect(host.getByTestId("online-name")).toHaveValue("小明");
  await expect(host.getByTestId("online-server-public")).toBeChecked();
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();

  // The lobby lists the host's room: its name, the rules, waiting; one click joins it.
  const listed = guest.locator(`[data-testid="online-lobby-room"][data-code="${code}"]`);
  await expect(listed).toContainText("小明's room", { timeout: 15_000 });
  await expect(listed).toContainText("waiting for a player");
  await listed.getByTestId("online-lobby-join").click();
  for (const page of [host, guest]) await expect(page.getByTestId("online-connected")).toBeVisible({ timeout: 30_000 });
  await expect(host.getByTestId("online-peer-name")).toHaveText("Opponent: 小红");
  await expect(guest.getByTestId("online-peer-name")).toHaveText("Opponent: 小明");
  // Both allow the server to keep their games (the setting's default): said so.
  for (const page of [host, guest]) await expect(page.getByTestId("online-share")).toHaveAttribute("data-kept", "yes");

  // In the game, the players' boxes show the names.
  await readyBoth(host, guest);
  await expect(host.getByTestId("player-panel-0").locator(".sve-player-name")).toHaveText("小明 · You");
  await expect(host.getByTestId("player-panel-1").locator(".sve-player-name")).toHaveText("小红");
  await expect(guest.getByTestId("player-panel-1").locator(".sve-player-name")).toHaveText("小红 · You");
  const before = keptGames().length;
  await playAtRandom(host, guest, 12, problems, 31);
  if ((await host.locator(".sve-decision").getAttribute("data-decision")) !== "over") {
    host.once("dialog", (dialog) => void dialog.accept());
    await host.getByTestId("game-concede").click();
  }
  for (const page of [host, guest]) await expect(page.getByTestId("result-new-game")).toBeVisible({ timeout: 30_000 });
  // The server kept the game once (both programs sent it): the replay of it, with every answer.
  await expect.poll(() => keptGames().length, { timeout: 15_000 }).toBe(before + 1);
  const kept = keptGames().at(-1)!;
  expect(kept.key).toBe("e2e");
  expect(kept.record.format).toBe("sve-online-record");
  expect(kept.record.replay.inputs.length).toBeGreaterThan(12);
  expect(problems).toEqual([]);
});

test("a room that allows taking answers back: the debug tab's undo, on both sides; the seed and the bug report file after the game", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { allowUndo: true, setupTurnOrder: "player1", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  watchProblems([host, guest], problems);
  await expect(host.getByTestId("online-server-undo")).toBeChecked();
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 1 goes first · taking back allowed", { timeout: 30_000 });
  await readyBoth(host, guest);
  const inputs = (page: Page) => page.locator(".sve-decision").getAttribute("data-inputs");

  // Player 1 keeps its hand; player 2 hasn't answered yet: player 1 takes it back (the debug tab's undo), on both sides.
  await expect(host.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan", { timeout: 30_000 });
  await host.getByTestId("table-keep").click();
  for (const page of [host, guest]) await expect(page.locator(".sve-decision")).toHaveAttribute("data-inputs", "1");
  await host.getByTestId("sidebar-show").click();
  await host.getByTestId("tab-debug").click();
  // Online, no seed and no bug report file while the game goes on.
  await expect(host.getByTestId("debug-seed")).toHaveCount(0);
  await expect(host.getByTestId("debug-export")).toHaveCount(0);
  await host.getByTestId("debug-undo").click();
  for (const page of [host, guest]) await expect(page.locator(".sve-decision")).toHaveAttribute("data-inputs", "0");
  await expect(host.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan");
  // (The sidebar covers the right of the table, where the decision's buttons are.)
  await host.getByTestId("sidebar-hide").click();
  // Answered again, and player 2 answers: nothing to take back for player 1 any more.
  await host.getByTestId("table-keep").click();
  await expect(guest.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan");
  await guest.getByTestId("table-keep").click();
  for (const page of [host, guest]) await expect(page.locator(".sve-decision")).toHaveAttribute("data-inputs", "2");
  await host.getByTestId("sidebar-show").click();
  await host.getByTestId("tab-debug").click();
  await expect(host.getByTestId("debug-undo")).toBeDisabled();
  expect(await inputs(host)).toBe(await inputs(guest));

  // The game over (a concession), the seed and the bug report file are there.
  host.once("dialog", (dialog) => void dialog.accept());
  await host.getByTestId("game-concede").click();
  await expect(host.getByTestId("result-new-game")).toBeVisible({ timeout: 30_000 });
  await host.getByTestId("tab-debug").click();
  await expect(host.getByTestId("debug-seed")).toHaveText(/\S/);
  await expect(host.getByTestId("debug-export")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a follower with Ward played without the question (the debug tab's option): the same game on both sides, and both answers taken back at once", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const host = await openOnline(
    browser,
    SERVER,
    { allowUndo: true, skipWardEntry: true, format: "unlimited", setupTurnOrder: "player1", setupDecks: ["samples/sd06.json", "samples/sd02.json"] },
    async (page) => {
      await page.route("**/api/decks/samples/sd06.json", (route) => route.fulfill({ json: WARD_DECK }));
    },
  );
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  watchProblems([host, guest], problems);
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await readyBoth(host, guest);
  const bar = (page: Page) => page.locator(".sve-decision");
  const both = async (inputs: number, followers: number) => {
    for (const page of [host, guest]) await expect(bar(page)).toHaveAttribute("data-inputs", String(inputs));
    await expect(bar(host)).toHaveAttribute("data-decision", "mainPhase");
    await expect(host.locator(".sve-mat-own .sve-field-slot .sve-card[data-def='BP01-146']")).toHaveCount(followers);
    await expect(guest.locator(".sve-mat-opponent .sve-field-slot .sve-card[data-def='BP01-146']:not(.sve-card-engaged)")).toHaveCount(followers);
  };
  for (const page of [host, guest]) {
    await expect(bar(page)).toHaveAttribute("data-decision", "mulligan", { timeout: 30_000 });
    await page.getByTestId("table-keep").click();
  }
  await both(2, 0);
  await clickCard(host.locator(".sve-hand-own .sve-card-action").first());
  await host.getByTestId("card-menu").getByRole("menuitem").first().click();
  await both(4, 1);
  await host.getByTestId("sidebar-show").click();
  await host.getByTestId("tab-debug").click();
  await host.getByTestId("debug-undo").click();
  await both(2, 0);
  for (const page of [host, guest]) await expect(page.getByTestId("game-desync")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the Chinese online screen has the three boxes at its bottom, the sponsor's opens its window; the other languages don't", async ({ browser }) => {
  const zh = await openOnline(browser, SERVER, { uiLang: "zh" });
  await expect(zh.getByTestId("online-thanks").locator("div")).toHaveText(["感谢赞助者", "感谢赞助者"]);
  await expect(zh.getByTestId("online-thanks-sponsor")).toHaveText("感谢熊爸卡牌");
  await zh.getByTestId("online-thanks-sponsor").click();
  await expect(zh.getByTestId("online-sponsor")).toContainText("感谢熊爸卡牌倾情赞助");
  await zh.getByTestId("online-sponsor-close").click();
  await expect(zh.getByTestId("online-sponsor")).toHaveCount(0);
  const en = await openOnline(browser, SERVER);
  await expect(en.getByTestId("online-thanks")).toHaveCount(0);
});

/** The cards of a seat's hand on a page, and how many of them show their face. */
async function handFaces(page: Page, seat: 0 | 1): Promise<{ cards: number; faces: number }> {
  const cards = await page.locator(`[data-zone="${seat}:hand"] [data-card]`).count();
  // A card put into the hand in public is shown face up a moment (public): it is a back here.
  const backs = await page.locator(`[data-zone="${seat}:hand"] :is([data-card][data-hidden="true"], [data-card].sve-card-revealed)`).count();
  return { cards, faces: cards - backs };
}

test("a room with a password, whose spectators may chat and see the hands; the other player's deck stays unnamed", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, {
    playerName: "Host",
    roomPassword: true,
    allowWatchHands: true,
    allowWatchChat: true,
    setupTurnOrder: "player1",
    setupDecks: ["samples/sd01.json", "samples/sd02.json"],
  });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  const spectator = await openOnline(browser, SERVER, { playerName: "Red" });
  watchProblems([host, guest, spectator], problems);
  for (const id of ["online-server-password", "online-server-watch-hands", "online-server-watch-chat"]) await expect(host.getByTestId(id)).toBeChecked();
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  const password = (await host.getByTestId("online-room-password").innerText()).trim();
  expect(password).toMatch(/^[0-9]{6}$/);

  // The lobby lists it as locked: its password is asked there.
  const row = spectator.locator(`[data-testid="online-lobby-room"][data-code="${code}"]`);
  await expect(row).toHaveAttribute("data-locked", "yes", { timeout: 30_000 });
  await expect(row.getByTestId("online-lobby-watch")).toBeDisabled();

  // Without the password, no way in; with it, in.
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await expect(guest.getByTestId("online-closed")).toHaveText("Wrong password: this room needs its password (ask its host).", { timeout: 30_000 });
  await guest.getByTestId("online-again").click();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-room-password").fill(password);
  await guest.getByTestId("online-server-join").click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId("online-connected")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("online-password")).toHaveText(password);
  }
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 1 goes first · spectators see the hands · spectators chat");

  // The spectator comes from the lobby with the password, and may write: both players read its line, with its name.
  await row.getByTestId("online-lobby-password").fill(password);
  await row.getByTestId("online-lobby-watch").click();
  await expect(spectator.getByTestId("online-watching")).toBeVisible({ timeout: 30_000 });
  await spectator.getByTestId("online-chat-input").fill("good luck");
  await spectator.getByTestId("online-send").click();
  for (const page of [host, guest]) await expect(page.getByTestId("online-chat")).toContainText("Spectator Red: good luck");
  await expect(spectator.getByTestId("online-chat")).toContainText("Me: good luck");
  await guest.getByTestId("online-chat-input").fill("thanks");
  await guest.getByTestId("online-send").click();
  await expect(spectator.getByTestId("online-chat")).toContainText("Player 2: thanks");

  // Before the game, the other player's deck is said ready, not named.
  await expect(guest.getByTestId("online-ready")).toBeEnabled({ timeout: 30_000 });
  await guest.getByTestId("online-ready").click();
  await expect(host.getByTestId("online-opponent")).toHaveAttribute("data-ready", "yes");
  await expect(host.getByTestId("online-opponent")).toHaveText("Ready");
  await host.getByTestId("online-ready").click();
  for (const page of [host, guest, spectator]) await expect(page.locator(".sve-table")).toBeVisible({ timeout: 30_000 });

  // A player's quick chat line: all three see who said it (by name); a spectator has no quick chat.
  await expect(spectator.getByTestId("quick-chat")).toHaveCount(0);
  await host.getByTestId("quick-chat").click();
  await host.getByTestId("quick-chat-greet").click();
  await Promise.all([host, guest, spectator].map((page) => expect(page.getByTestId("chat-notice")).toHaveText("Host sent: Hello.")));

  // The spectator sees no hand until it turns "reveal all" on (its debug tab has it: the host allows it); then both.
  await expect.poll(async () => (await handFaces(spectator, 0)).cards, { timeout: 30_000 }).toBeGreaterThan(0);
  for (const seat of [0, 1] as const) expect((await handFaces(spectator, seat)).faces).toBe(0);
  await spectator.getByTestId("sidebar-show").click();
  await spectator.getByTestId("tab-debug").click();
  // How a player's program answers their quick windows: a player's choice, not a spectator's (who may block the quick chat
  // for themself).
  await expect(spectator.getByTestId("debug-fake-quick")).toHaveCount(0);
  await expect(spectator.getByTestId("debug-block-quick-chat")).toBeVisible();
  // (Checked once the engine worker's update says so.)
  await spectator.getByTestId("debug-reveal-all").click();
  await expect(spectator.getByTestId("debug-reveal-all")).toBeChecked();
  for (const seat of [0, 1] as const) {
    await expect.poll(async () => {
      const hand = await handFaces(spectator, seat);
      return hand.cards > 0 && hand.faces === hand.cards;
    }).toBe(true);
  }
  // A player never has it; the quick windows' options are theirs.
  await guest.getByTestId("sidebar-show").click();
  await guest.getByTestId("tab-debug").click();
  await expect(guest.getByTestId("debug-reveal-all")).toHaveCount(0);
  await expect(guest.getByTestId("debug-quick")).toBeVisible();
  expect((await handFaces(guest, 0)).faces).toBe(0);
  expect(problems).toEqual([]);
});

test("the server's configuration: none, pasted in the settings' window, tested; a wrong key is said", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openOnline(browser, "");
  // No server: what it is, and the window to set one.
  const part = page.getByTestId("online-server");
  await expect(part.locator("h3")).toHaveText("Use the server");
  await expect(page.getByTestId("online-server-host")).toHaveCount(0);
  await page.getByTestId("online-server-configure").click();
  await expect(page.getByTestId("server-config-status")).toHaveText("No server configured.");
  await page.getByTestId("server-config-text").fill("address = example.com\nkey = x");
  await expect(page.getByTestId("server-config-status")).toHaveText(/must start with wss:\/\/.*The key is missing/);
  await expect(page.getByTestId("server-config-save")).toBeDisabled();
  // A wrong key: the test says so.
  await page.getByTestId("server-config-text").fill(SERVER.replace("e2e-test-key-0001", "not-the-key-0001"));
  await page.getByTestId("server-config-test").click();
  await expect(page.getByTestId("server-config-check")).toHaveText(/^Not connected: The server refused this program: its key is wrong/);
  // The right one: connected, then saved; the online screen offers the server.
  await page.getByTestId("server-config-text").fill(SERVER);
  await expect(page.getByTestId("server-config-status")).toHaveText("Server: e2e (ws://127.0.0.1:5198)");
  await page.getByTestId("server-config-test").click();
  await expect(page.getByTestId("server-config-check")).toHaveText(/^Connected: the server takes this key \(\d+ ms; 3 spectator seats a room\)\.$/);
  await page.getByTestId("server-config-save").click();
  await expect(page.getByTestId("server-config-save")).toBeDisabled();
  await page.getByTestId("server-config-close").click();
  await expect(part.locator("h3")).toHaveText("Use the server (e2e)");
  await expect(page.getByTestId("online-server-host")).toBeVisible();
  // Kept: the settings say which server.
  await page.getByTestId("online-back").click();
  await page.getByTestId("menu-settings").click();
  await expect(page.getByTestId("settings-server")).toHaveText("e2e");
});

test("two servers: one lobby lists the rooms of both; a room made on the second one is found by its code, and watched", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const both = `${SERVER}\n${FRIENDS}`;
  const host = await openOnline(browser, both, { playerName: "Aki", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, both, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  // A spectator of the other group: its own server first.
  const spectator = await openOnline(browser, `${FRIENDS}\n${SERVER}`);
  watchProblems([host, guest, spectator], problems);
  await expect(host.getByTestId("online-server").locator("h3")).toHaveText("Use the server (e2e, friends)");
  await expect(spectator.getByTestId("online-server-host-on")).toHaveValue("ws://127.0.0.1:5197");

  // A code on neither server: said so.
  await spectator.getByTestId("online-server-code").fill("ZZZZZZ");
  await spectator.getByTestId("online-server-join").click();
  await expect(spectator.getByTestId("online-closed")).toHaveText("There is no room of that code: check the code, or the host has left.");
  await spectator.getByTestId("online-again").click();

  // The host makes the room on the second server of its configuration; every lobby lists it, said to be there.
  await host.getByTestId("online-server-host-on").selectOption({ label: "friends" });
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  for (const page of [guest, spectator]) {
    const row = page.locator(`[data-testid="online-lobby-room"][data-code="${code}"]`);
    await expect(row).toHaveAttribute("data-server", "friends", { timeout: 15_000 });
    await expect(row).toContainText("Aki's room");
    await expect(row.locator(".sve-hint")).toHaveText(/^friends · /);
  }

  // The guest types the code: looked for on both servers, found on the second.
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  for (const page of [host, guest]) {
    await expect(page.getByTestId("online-connected")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("online-via")).toHaveText("the online server (friends)");
  }
  // The spectator watches from its lobby: the second server's seats (two).
  await spectator.locator(`[data-testid="online-lobby-room"][data-code="${code}"]`).getByTestId("online-lobby-watch").click();
  await expect(spectator.getByTestId("online-watching")).toBeVisible({ timeout: 30_000 });
  for (const page of [host, guest, spectator]) await expect(page.getByTestId("online-watchers")).toHaveText("Spectators: 1 of 2");
  await readyBoth(host, guest);
  await playAtRandom(host, guest, 12, problems, 41);
  await expectSameInputs(host, guest);
  expect(problems).toEqual([]);
});

test("two servers in the configuration: each said and tested, a wrong part said by its place; one that can't be reached", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openOnline(browser, "");
  await page.getByTestId("online-server-configure").click();
  // The same server twice.
  await page.getByTestId("server-config-text").fill(`${SERVER}\n${FRIENDS}\n[server]\naddress = WS://127.0.0.1:5198/\nkey = e2e-test-key-0001\n`);
  await expect(page.getByTestId("server-config-status")).toHaveText("Server 3: This server is there twice (the same address).");
  await expect(page.getByTestId("server-config-save")).toBeDisabled();
  // Each server tested: the second one's key is wrong.
  await page.getByTestId("server-config-text").fill(`${SERVER}\n${FRIENDS.replace("e2e-test-key-0002", "not-the-key-0002")}`);
  await expect(page.getByTestId("server-config-status").locator("p")).toHaveText(["Server: e2e (ws://127.0.0.1:5198)", "Server: friends (ws://127.0.0.1:5197)"]);
  await page.getByTestId("server-config-test").click();
  await expect(page.getByTestId("server-config-check")).toHaveText([
    /^e2e: Connected: the server takes this key \(\d+ ms; 3 spectator seats a room\)\.$/,
    /^friends: Not connected: The server refused this program: its key is wrong/,
  ]);
  // A server nobody runs: its part of the lobby says so, the other's rooms are listed.
  await page.getByTestId("server-config-text").fill(`${SERVER}\n[server]\nname = down\naddress = ws://127.0.0.1:9\nkey = e2e-key-nobody-takes\n`);
  await page.getByTestId("server-config-save").click();
  await page.getByTestId("server-config-close").click();
  await expect(page.getByTestId("online-lobby-problem")).toHaveText(/^down: The lobby can't be shown: Couldn't reach the server/);
  await expect(page.getByTestId("online-lobby")).not.toHaveAttribute("data-rooms", "-1");
  // Both right: saved; the online screen and the settings name both.
  await page.getByTestId("online-server-configure").click();
  await page.getByTestId("server-config-text").fill(`${SERVER}\n${FRIENDS}`);
  await page.getByTestId("server-config-save").click();
  await expect(page.getByTestId("server-config-save")).toBeDisabled();
  await page.getByTestId("server-config-close").click();
  await expect(page.getByTestId("online-server").locator("h3")).toHaveText("Use the server (e2e, friends)");
  await expect(page.getByTestId("online-lobby-problem")).toHaveCount(0);
  await page.getByTestId("online-back").click();
  await page.getByTestId("menu-settings").click();
  await expect(page.getByTestId("settings-server")).toHaveText("e2e, friends");
});

test("a turn time limit: the host's rule, the clock on the table, the turn ending by itself; the quick windows' options", async ({ browser }) => {
  test.setTimeout(180_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { setupTurnOrder: "player1", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  watchProblems([host, guest], problems);
  // Off at first; on, 900 seconds are offered; the host takes 10 (within 10–3600: 5 becomes 10).
  await expect(host.getByTestId("online-server-turn-limit")).not.toBeChecked();
  await expect(host.getByTestId("online-server-turn-limit-seconds")).toHaveCount(0);
  await host.getByTestId("online-server-turn-limit").check();
  await expect(host.getByTestId("online-server-turn-limit-seconds")).toHaveValue("900");
  await host.getByTestId("online-server-turn-limit-seconds").fill("5");
  await host.getByTestId("online-server-turn-limit-seconds").press("Enter");
  await expect(host.getByTestId("online-server-turn-limit-seconds")).toHaveValue("10");
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 1 goes first · turn limit 10 s", { timeout: 30_000 });
  // In the room the host still has it (and could change it).
  await expect(host.getByTestId("online-turn-limit")).toBeChecked();
  await expect(host.getByTestId("online-turn-limit-seconds")).toHaveValue("10");
  await readyBoth(host, guest);

  // The setup isn't timed: no clock while the hands are kept.
  await expect(host.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan", { timeout: 30_000 });
  await expect(host.getByTestId("center-clock")).toHaveCount(0);
  await host.getByTestId("table-keep").click();
  await expect(guest.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan");
  await guest.getByTestId("table-keep").click();
  // Player 1's turn: their time runs, on both tables.
  for (const page of [host, guest]) {
    await expect(page.getByTestId("center-clock")).toHaveAttribute("data-player", "0", { timeout: 30_000 });
    await expect(page.getByTestId("center-clock")).toHaveText(/^Player 1.*: 0:(0\d|10) left$/);
  }
  await expect(host.locator(".sve-center-turn")).toContainText("Turn 1");
  // The last 30 seconds stand out (here, all of them).
  await expect(host.getByTestId("center-clock")).toHaveClass(/sve-center-clock-low/);
  // Nobody answers: out of time, player 1's program ends the turn; player 2's turn and time begin.
  for (const page of [host, guest]) {
    await expect(page.locator(".sve-center-turn")).toContainText("Turn 2", { timeout: 30_000 });
    await expect(page.getByTestId("center-clock")).toHaveAttribute("data-player", "1");
  }
  expect(await host.locator(".sve-decision").getAttribute("data-inputs")).toBe(await guest.locator(".sve-decision").getAttribute("data-inputs"));

  // A player's quick windows: their own options in the debug tab, off at first, kept in their settings.
  await host.getByTestId("sidebar-show").click();
  await host.getByTestId("tab-debug").click();
  await expect(host.getByTestId("debug-fake-quick")).not.toBeChecked();
  await expect(host.getByTestId("debug-skip-quick")).not.toBeChecked();
  await host.getByTestId("debug-skip-quick").check();
  await expect(host.getByTestId("debug-skip-quick")).toBeChecked();
  expect(await host.evaluate(() => (JSON.parse(localStorage.getItem("sve-gui-settings") ?? "{}") as { skipQuick?: boolean }).skipQuick)).toBe(true);
  expect(problems).toEqual([]);
});

test("a total time limit: the host's rule, both players' time on their panels, a spectator's too; out of time, the game is lost", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { setupTurnOrder: "player1", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  const spectator = await openOnline(browser, SERVER);
  watchProblems([host, guest, spectator], problems);
  // Off at first; on, 30 minutes are offered; the host takes 1 (within 1–600: 0 becomes 1).
  await expect(host.getByTestId("online-server-total-limit")).not.toBeChecked();
  await expect(host.getByTestId("online-server-total-limit-minutes")).toHaveCount(0);
  await host.getByTestId("online-server-total-limit").check();
  await expect(host.getByTestId("online-server-total-limit-minutes")).toHaveValue("30");
  await host.getByTestId("online-server-total-limit-minutes").fill("0");
  await host.getByTestId("online-server-total-limit-minutes").press("Enter");
  await expect(host.getByTestId("online-server-total-limit-minutes")).toHaveValue("1");
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await expect(guest.getByTestId("online-rules")).toHaveText("Standard · restriction list: None · first player: Player 1 goes first · total time 1 min", { timeout: 30_000 });
  // In the room the host still has it (and could change it).
  await expect(host.getByTestId("online-total-limit")).toBeChecked();
  await expect(host.getByTestId("online-total-limit-minutes")).toHaveValue("1");
  await readyBoth(host, guest);

  // The setup counts: the host is asked first, its time runs on both tables; no turn clock without a turn limit.
  await expect(host.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan", { timeout: 30_000 });
  for (const page of [host, guest]) {
    await expect(page.getByTestId("player-total-0")).toHaveAttribute("data-running", "true", { timeout: 30_000 });
    await expect(page.getByTestId("player-total-0")).toHaveText(/^Total time 0:\d\d$/);
    await expect(page.getByTestId("player-total-1")).toHaveAttribute("data-running", "false");
    await expect(page.getByTestId("player-total-1")).toHaveText("Total time 1:00");
    await expect(page.getByTestId("center-clock")).toHaveCount(0);
  }
  // The last minute stands out (here, all of it).
  await expect(host.getByTestId("player-total-0")).toHaveClass(/sve-player-time-low/);

  // A spectator who comes later sees the time left as the host counts it, not the whole of it.
  await expect(host.getByTestId("player-total-0")).toHaveAttribute("data-seconds", /^[0-4]?\d$/, { timeout: 30_000 });
  await spectator.getByTestId("online-server-code").fill(code);
  await spectator.getByTestId("online-server-watch").click();
  await expect(spectator.getByTestId("player-total-0")).toHaveAttribute("data-seconds", /^[0-4]?\d$/, { timeout: 30_000 });
  await expect(spectator.getByTestId("player-total-1")).toHaveText("Total time 1:00");

  // Nobody answers: out of time, player 1's program concedes for them; said so on every table.
  await expect(host.getByTestId("result-overlay")).toContainText("Defeat", { timeout: 60_000 });
  await expect(host.getByTestId("result-overlay")).toContainText("out of time");
  await expect(guest.getByTestId("result-overlay")).toContainText("Victory", { timeout: 30_000 });
  await expect(guest.getByTestId("result-overlay")).toContainText("out of time");
  await expect(spectator.getByTestId("result-overlay")).toContainText("out of time", { timeout: 30_000 });
  await expect(host.getByTestId("player-total-0")).toHaveText("Total time 0:00");
  expect(problems).toEqual([]);
});

test("the hand's button: the other programs only draw that hand's backs in another order; no input, the same game", async ({ browser }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const host = await openOnline(browser, SERVER, { setupTurnOrder: "player1", setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  const guest = await openOnline(browser, SERVER, { setupDecks: ["samples/sd03.json", "samples/sd02.json"] });
  const spectator = await openOnline(browser, SERVER);
  watchProblems([host, guest, spectator], problems);
  await host.getByTestId("online-server-host").click();
  const code = (await host.getByTestId("online-room-code").innerText({ timeout: 30_000 })).trim();
  await guest.getByTestId("online-server-code").fill(code);
  await guest.getByTestId("online-server-join").click();
  await spectator.getByTestId("online-server-code").fill(code);
  await spectator.getByTestId("online-server-watch").click();
  await expect(spectator.getByTestId("online-watching")).toBeVisible({ timeout: 30_000 });
  await readyBoth(host, guest);
  await expect(host.locator(".sve-decision")).toHaveAttribute("data-decision", "mulligan", { timeout: 30_000 });
  await expect(spectator.locator(".sve-table")).toBeVisible({ timeout: 30_000 });
  // A spectator has no such button.
  await expect(spectator.getByTestId("hand-order")).toHaveCount(0);

  /** A player's hand as a program draws it: the cards' ids, left to right. */
  const hand = (page: Page, seat: 0 | 1) => page.locator(`[data-zone="${seat}:hand"] .sve-hand-card`).evaluateAll((cards) => cards.map((c) => (c as HTMLElement).dataset.card!));
  const inputs = () => Promise.all([host, guest].map((p) => p.locator(".sve-decision").getAttribute("data-inputs")));
  for (const page of [host, guest, spectator]) await expect.poll(async () => (await hand(page, 0)).length).toBe(4);
  for (const page of [host, guest, spectator]) await expect.poll(async () => (await hand(page, 1)).length).toBe(4);
  const before = await inputs();

  // The host presses: its backs move on the other two screens (each in an order of its own), the other hand stays.
  const [guestSees, watcherSees, guestOwn] = await Promise.all([hand(guest, 0), hand(spectator, 0), hand(guest, 1)]);
  await host.getByTestId("hand-order").click();
  await expect.poll(() => hand(guest, 0)).not.toEqual(guestSees);
  await expect.poll(() => hand(spectator, 0)).not.toEqual(watcherSees);
  expect([...(await hand(guest, 0))].sort()).toEqual([...guestSees].sort());
  expect(await hand(guest, 1)).toEqual(guestOwn);

  // The guest presses: the same the other way (passed on to the spectator by the host).
  const [hostSees, watcherSees2, hostOwn] = await Promise.all([hand(host, 1), hand(spectator, 1), hand(host, 0)]);
  await guest.getByTestId("hand-order").click();
  await expect.poll(() => hand(host, 1)).not.toEqual(hostSees);
  await expect.poll(() => hand(spectator, 1)).not.toEqual(watcherSees2);
  expect(await hand(host, 0)).toEqual(hostOwn);

  // No answer was given, and the game goes on the same on both sides.
  expect(await inputs()).toEqual(before);
  await playAtRandom(host, guest, 20, problems);
  await expectSameInputs(host, guest);
  expect(problems).toEqual([]);
});
