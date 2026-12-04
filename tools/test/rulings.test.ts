import { describe, expect, it } from "vitest";
import { createEngine } from "../../packages/core/src";
import type { RawCardJson, RawRuling } from "../../packages/core/src/data/raw";
import type { CardDefinition } from "../../packages/core/src/model/card";
import { ALL_CARDS, ALL_SCRIPTS } from "../../packages/core/src/sets";
import { allRulings, fold, rulingsOf, searchRulings } from "../lib/rulings";

// The rulings here are made up: the official ones aren't in the repository.
const { db } = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const [card, other] = db.all().filter((d) => !d.frontFace && d.printings.length > 1) as [CardDefinition, CardDefinition];
const [first, second] = card.printings as [string, string];
const MADE: Record<string, RawRuling[]> = {
  [first]: [
    { q: "同時に場を離れた場合、誘発しますか？", a: "はい。" },
    { q: "『テストの森』とは何ですか？", a: "カード名です。" },
  ],
  [second]: [
    { q: "同時に場を離れた場合、誘発しますか？", a: "はい。" },
    { q: "相手のターンに　プレイ できますか？", a: "いいえ。" },
  ],
  [other.printings[0]!]: [
    { q: "攻撃できますか？", a: "守護を攻撃できます。" },
    { q: "同時に場を離れた場合、誘発しますか？", a: "はい。" },
  ],
};
const raw = (printing: string) => ({ rulings: MADE[printing] ?? null }) as RawCardJson;
const known = { terms: new Map([["守护", "守護"], ["诱发", "誘発"]]), names: new Map([["测试之森", "テストの森"], ["Test Wood", "テストの森"]]) };

describe("the search of the official rulings", () => {
  const entries = allRulings(db, raw);
  const find = (...words: string[]) => searchRulings(entries, words, known).found.map((e) => e.q);

  it("numbers a card's rulings over its printings, each question once, and gives every card of the same ruling", () => {
    expect(rulingsOf(db, raw, card).map((r) => r.q)).toEqual(["同時に場を離れた場合、誘発しますか？", "『テストの森』とは何ですか？", "相手のターンに　プレイ できますか？"]);
    expect(entries.length).toBe(4);
    expect(entries[0]!.on.map((o) => `${o.def.id} Q${o.number}`)).toEqual([`${card.id} Q1`, `${other.id} Q2`]);
  });

  it("finds the rulings with every word, in the question or the answer, whatever the width and the spaces", () => {
    expect(find("同時", "誘発")).toEqual(["同時に場を離れた場合、誘発しますか？"]);
    expect(find("攻撃", "守護を")).toEqual(["攻撃できますか？"]);
    expect(find("ﾌﾟﾚｲできますか?")).toEqual(["相手のターンに　プレイ できますか？"]);
    expect(find("同時", "攻撃")).toEqual([]);
    expect(find("カード名|守護")).toEqual(["『テストの森』とは何ですか？", "攻撃できますか？"]);
  });

  it("takes Chinese game words, and card names in Chinese or English", () => {
    expect(fold("同时 发动")).toBe("同時発動");
    expect(find("同时", "离场", "诱发")).toEqual(["同時に場を離れた場合、誘発しますか？"]);
    expect(find("守护")).toEqual(["攻撃できますか？"]);
    expect(find("测试之森")).toEqual(["『テストの森』とは何ですか？"]);
    expect(find("test wood")).toEqual(["『テストの森』とは何ですか？"]);
    expect(find("没有这个词")).toEqual([]);
  });
});
