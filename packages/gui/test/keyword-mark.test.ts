import { IMPLEMENTED_KEYWORDS } from "@sve/core";
import { describe, expect, it } from "vitest";
import type { UiLang } from "../src/app/settings";
import { keywordMark } from "../src/game/card/keyword-mark";
import { translate } from "../src/i18n";

// The keyword marks on cards: names cut to two characters (five letters in English) and two dots, the same rule for every
// keyword, so two marks fit side by side on a phone's smallest card (the widths are checked in the browser, e2e).

const LANGS: UiLang[] = ["zh", "zh-Hant", "ja", "en"];

describe("keyword marks", () => {
  it("keep two characters of a longer name in Chinese and Japanese, and add two dots", () => {
    expect(keywordMark("守护", "zh")).toBe("守护");
    expect(keywordMark("指定攻击", "zh")).toBe("指定..");
    expect(keywordMark("最终上限解放可能", "zh")).toBe("最终..");
    expect(keywordMark(translate("zh-Hant", "keyword.assail"), "zh-Hant")).toBe("指定..");
    expect(keywordMark("シングルドライブ", "ja")).toBe("シン..");
    expect(keywordMark("必殺", "ja")).toBe("必殺");
  });

  it("keep English names of up to six letters, and five letters of a longer one (without a space before the dots)", () => {
    expect(keywordMark("Assail", "en")).toBe("Assail");
    expect(keywordMark("Intimidate", "en")).toBe("Intim..");
    expect(keywordMark("Twin Drive", "en")).toBe("Twin..");
    expect(keywordMark("Final Uncap", "en")).toBe("Final..");
  });

  it("are short for every keyword in every language", () => {
    for (const lang of LANGS)
      for (const keyword of IMPLEMENTED_KEYWORDS) {
        const mark = keywordMark(translate(lang, `keyword.${keyword}`), lang);
        const letters = Array.from(mark.replace(/\.\.$/, ""));
        expect(letters.length, `${lang} ${keyword}: ${mark}`).toBeLessThanOrEqual(lang === "en" ? 6 : 2);
      }
  });
});
