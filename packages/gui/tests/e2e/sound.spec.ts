import { expect, test } from "@playwright/test";
import { clickCard, playedSounds, recordSounds, startGame, toMainPhase, useSettings } from "./helpers";

// The phone apps in the background (src/resources/sound.ts setInBackground, called on Capacitor's appStateChange): their
// web view would go on playing, so the music pauses where it is and goes on when the app is back, and no sound effect
// plays meanwhile. Played here with stand-in audio elements that only record what is asked of them.

test("in the background the music pauses and nothing plays; back in front, the same music goes on", async ({ page }) => {
  await useSettings(page, { uiLang: "en" });
  await page.goto("/");
  await expect(page.getByTestId("menu-settings")).toBeVisible({ timeout: 120_000 });
  const events = await page.evaluate(`(async () => {
    const events = [];
    const file = (url) => url.split("/").pop();
    window.Audio = class {
      constructor(url) { this.src = url; this.paused = true; this.volume = 1; this.loop = false; events.push("new " + file(url)); }
      play() { this.paused = false; events.push("play " + file(this.src)); return Promise.resolve(); }
      pause() { this.paused = true; events.push("pause " + file(this.src)); }
      addEventListener() {}
    };
    const lookup = await import("/src/resources/lookup.ts");
    const sound = await import("/src/resources/sound.ts");
    lookup.setResourceLists(["audio/bgm/battle.mp3", "audio/bgm/deck.mp3", "audio/sfx/click.mp3"], []);
    const step = (name) => { events.push("-- " + name); };
    step("battle");
    sound.playBgm("battle");
    step("away");
    sound.setInBackground(true);
    sound.playSfx("click");
    sound.playBgm("deck");
    step("back");
    sound.setInBackground(false);
    sound.playSfx("click");
    await new Promise((done) => setTimeout(done, 50));
    return events;
  })()`);
  expect(events).toEqual([
    "-- battle",
    "new battle.mp3",
    "play battle.mp3",
    "-- away",
    "pause battle.mp3",
    // A change of screen in the background: the old music is already paused, the new one waits.
    "new deck.mp3",
    "-- back",
    "play deck.mp3",
    "new click.mp3",
    "play click.mp3",
  ]);
});

// What sounds in a game (src/resources/sound-plan.ts), with the engine's own log: a follower put on the field by hand (manual
// debugging) attacks the other leader.
test("an attack: a light sound as it is declared, another as it strikes; what is said takes the place of both, and of the damage", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "en", cardLang: "en", botDelayMs: 0, manualDebug: true, setupControllers: ["human", "greedy"], setupDecks: ["samples/sd01.json", "samples/sd02.json"] });
  await startGame(page, "sound-attack");
  await toMainPhase(page);
  const manual = page.getByTestId("manual-dialog");
  await page.getByTestId("deck-0").click();
  await manual.getByTestId("manual-search").filter({ hasText: "Water Fairy" }).first().click();
  await page.keyboard.press("Escape");
  await clickCard(page.locator('.sve-hand-own .sve-card[title="Water Fairy"]').first());
  await manual.getByTestId("manual-move-field").click();
  await page.keyboard.press("Escape");
  const fairy = page.locator('.sve-mat-own .sve-field-slot .sve-card[title="Water Fairy"]').first();
  const attack = async () => {
    await fairy.click();
    await manual.getByTestId("manual-attack").first().click();
  };

  // Without "attack-select" and "leader-damage", the more general ones.
  await recordSounds(page, ["audio/sfx/target.wav", "audio/sfx/attack.wav", "audio/sfx/damage.wav"]);
  await attack();
  await expect.poll(() => playedSounds(page)).toEqual(["target.wav", "attack.wav", "damage.wav"]);

  const lines = ["SD01-011-a", "SD02-LD01-hurt-s1", "SD02-LD01-hurt-s2"].map((name) => `audio/cards/${name}.mp3`);
  await recordSounds(page, [...lines, "audio/sfx/attack-select.wav", "audio/sfx/attack.wav", "audio/sfx/leader-damage.wav"]);
  await attack();
  await expect.poll(() => playedSounds(page)).toEqual(["SD01-011-a.mp3", expect.stringMatching(/^SD02-LD01-hurt-s[12]\.mp3$/)]);
  // Its other line, the next time.
  await attack();
  await expect.poll(async () => new Set(await playedSounds(page)).size).toBe(3);
  expect(await playedSounds(page)).toHaveLength(4);
  expect(problems).toEqual([]);
});

test("a sound file the browser can't play gives way to the more general one", async ({ page }) => {
  await useSettings(page, { uiLang: "en" });
  // A quarter of a second of silence.
  const silence = Buffer.alloc(44 + 4000);
  silence.write("RIFF", 0);
  silence.writeUInt32LE(36 + 4000, 4);
  silence.write("WAVEfmt ", 8);
  for (const [value, at, bytes] of [[16, 16, 4], [1, 20, 2], [1, 22, 2], [8000, 24, 4], [16000, 28, 4], [2, 32, 2], [16, 34, 2]] as const) silence.writeUIntLE(value, at, bytes);
  silence.write("data", 36);
  silence.writeUInt32LE(4000, 40);
  const asked: string[] = [];
  await page.route("**/audio/sfx/*", (route) => {
    const file = route.request().url().split("/").pop()!;
    if (asked.at(-1) !== file) asked.push(file);
    return route.fulfill({ contentType: "audio/wav", body: file === "heal-3.wav" ? "not a sound" : silence });
  });
  // The player's files, as the host lists them.
  await page.route("**/api/resources", (route) => route.fulfill({ json: { files: ["audio/sfx/heal-3.wav", "audio/sfx/heal.wav"] } }));
  await page.goto("/");
  const files = () => page.evaluate(`import("/src/resources/lookup.ts").then((lookup) => lookup.sfxUrls("heal-3").length)`);
  await expect.poll(files, { timeout: 120_000 }).toBe(2);
  const heal = () => page.evaluate(`import("/src/resources/sound.ts").then((sound) => sound.playSfx("heal-3"))`);
  await heal();
  await expect.poll(() => asked).toEqual(["heal-3.wav", "heal.wav"]);
  // It isn't tried again.
  await heal();
  await page.waitForTimeout(300);
  expect(asked).toEqual(["heal-3.wav", "heal.wav"]);
});
