import type { UiLang } from "../../app/settings";

/**
 * A keyword's name as a mark on a card shows it. Chinese and Japanese keep two characters, English six letters; a longer
 * name keeps its first two characters (five letters) and two dots: "指定攻击" → "指定..", "最終上限解放可能" → "最終..",
 * "Intimidate" → "Intim..". Each mark then takes about the width of two Chinese characters and two dots, so two of them
 * fit side by side on a phone's smallest card (styles/app.css .sve-card-keywords), new keywords included. The card panel
 * and the log keep the full names.
 */
export function keywordMark(name: string, lang: UiLang): string {
  const chars = Array.from(name);
  const [most, kept] = lang === "en" ? [6, 5] : [2, 2];
  return chars.length <= most ? name : chars.slice(0, kept).join("").trimEnd() + "..";
}
