import { expect, test } from "@playwright/test";
import { showSidebar, startGame, toMainPhase, useSettings } from "./helpers";

// Ending the main phase asked first (game/board/EndMainConfirm.tsx), the debug tab's option against mis-taps: off at first (the
// button ends it at once); on, a small window asks, "No" or Esc go back to the main phase, "Yes" ends it.

test("ending the main phase asked first: off at first; on, a window asks, No and Esc go back, Yes ends it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await useSettings(page, { uiLang: "zh", botDelayMs: 0, setupControllers: ["human", "greedy"], setupDecks: ["samples/sd01.json", "samples/sd02.json"], setupTurnOrder: "player1" });
  await startGame(page, "end-main-e2e");
  await toMainPhase(page);
  const bar = page.locator(".sve-decision");
  const ask = page.getByTestId("end-main-confirm");

  // Off: the button ends the main phase at once.
  let inputs = (await bar.getAttribute("data-inputs"))!;
  await page.getByTestId("table-end").click();
  await expect(bar).not.toHaveAttribute("data-inputs", inputs);
  await expect(ask).toHaveCount(0);
  await toMainPhase(page);

  // The debug tab's option (its words only), off at first; turned on.
  await showSidebar(page);
  await page.getByTestId("tab-debug").click();
  const option = page.getByTestId("debug-confirm-end-main");
  await expect(option.locator("..")).toHaveText("主要阶段结束时确认");
  await expect(option).not.toBeChecked();
  await option.check();
  await page.getByTestId("sidebar-hide").click();

  // The button asks first: "No" goes back to the main phase, nothing answered.
  inputs = (await bar.getAttribute("data-inputs"))!;
  await page.getByTestId("table-end").click();
  await expect(ask).toContainText("是否结束主要阶段");
  await expect(ask.getByTestId("end-main-yes")).toHaveText("是");
  await ask.getByTestId("end-main-no").click();
  await expect(ask).toHaveCount(0);
  await expect(bar).toHaveAttribute("data-decision", "mainPhase");
  await expect(bar).toHaveAttribute("data-inputs", inputs);
  // Esc too.
  await page.getByTestId("table-end").click();
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  await expect(bar).toHaveAttribute("data-inputs", inputs);
  // "Yes" ends it.
  await page.getByTestId("table-end").click();
  await ask.getByTestId("end-main-yes").click();
  await expect(ask).toHaveCount(0);
  await expect(bar).not.toHaveAttribute("data-inputs", inputs);
  expect(problems).toEqual([]);
});
