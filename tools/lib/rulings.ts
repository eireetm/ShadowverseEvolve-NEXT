// The official rulings: the Q&A of the card pages, in Japanese. They are only in this machine's card files (the scraped
// assets/<printing>/<printing>.json and a pre-release set's own file), not in the repository; without the files there are none.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CardDatabase } from "../../packages/core/src";
import type { CardDefinition } from "../../packages/core/src/model/card";
import { PREVIEW_SETS, previewRawCards, previewSetFile } from "../../packages/core/src/data/preview";
import type { RawCardJson, RawRuling } from "../../packages/core/src/data/raw";

/** The card files' folder: `--assets <dir>` (taken out of `args`), SVE_ASSETS, or the one beside the repository. */
export function assetsFolder(args: string[]): string {
  const at = args.indexOf("--assets");
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  return resolve(at >= 0 ? (args.splice(at, 2)[1] ?? "") : (process.env.SVE_ASSETS ?? join(repoRoot, "..", "assets")));
}

/** Reads a printing's card file, or finds it in a pre-release set's file (data/preview.ts), read when first needed. */
export function rawCardReader(assets: string): (printing: string) => RawCardJson | null {
  let previews: Map<string, RawCardJson> | null = null;
  const preview = (printing: string): RawCardJson | null => {
    if (!previews) {
      previews = new Map();
      for (const [set, { file: name }] of Object.entries(PREVIEW_SETS)) {
        const file = join(assets, "..", name);
        if (!existsSync(file)) continue;
        for (const r of previewRawCards(previewSetFile(set, JSON.parse(readFileSync(file, "utf8"))))) previews.set(r.card_no, r);
      }
    }
    return previews.get(printing) ?? null;
  };
  return (printing) => {
    const file = join(assets, printing, `${printing}.json`);
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as RawCardJson) : preview(printing);
  };
}

/** A card's rulings, numbered from 1 in this order ("BP08-003 Q1"): its printings' (CR 2.14: of both faces), each question once. */
export function rulingsOf(db: CardDatabase, raw: (printing: string) => RawCardJson | null, def: CardDefinition): RawRuling[] {
  const physical = def.frontFace ? db.get(def.frontFace) : def;
  const seen = new Set<string>();
  return physical.printings.flatMap((p) => (raw(p)?.rulings ?? []).filter((r) => !seen.has(r.q) && seen.add(r.q)));
}

/** A question with its answer, and every card it is given on, with its number there. */
export interface RulingEntry extends RawRuling {
  on: { def: CardDefinition; number: number }[];
}

/** Every ruling once, in the order of the cards: the same question with the same answer is one entry, however many cards give it. */
export function allRulings(db: CardDatabase, raw: (printing: string) => RawCardJson | null): RulingEntry[] {
  const entries = new Map<string, RulingEntry>();
  for (const def of db.all()) {
    if (def.frontFace) continue;
    rulingsOf(db, raw, def).forEach((r, i) => {
      const key = `${fold(r.q.replace(/^\s*Q?[0-9０-９]+[\s.．:：]*/, ""))}\n${fold(r.a)}`;
      const entry = entries.get(key) ?? { ...r, on: [] };
      entry.on.push({ def, number: i + 1 });
      entries.set(key, entry);
    });
  }
  return [...entries.values()];
}

/** Chinese forms of characters (simplified, and some traditional ones) by the Japanese form the rulings use. */
const FORMS = Object.entries({
  時: "时", 場: "场塲", 離: "离", 撃: "击擊", 進: "进", 誘: "诱", 発: "发發", 費: "费", 選: "选", 択: "择擇", 戦: "战戰", 護: "护", 応: "应應",
  処: "处處", 決: "决", 開: "开", 結: "结", 階: "阶", 区: "區", 順: "顺", 対: "对對", 変: "变變", 無: "无", 転: "转轉", 動: "动", 覚: "觉覺", 領: "领",
  滅: "灭", 壊: "坏壞", 規: "规", 則: "则", 当: "當", 達: "达", 張: "张", 類: "类", 計: "计", 給: "给", 終: "终", 続: "续續", 換: "换", 視: "视",
  認: "认", 数: "數", 効: "效", 従: "从從", 与: "與", 総: "总總", 満: "满滿", 条: "條", 値: "值", 宝: "寶", 実: "实實", 縦: "纵",
}).flatMap(([ja, others]) => [...others].map((c) => [c, ja] as const));
const FORM_OF = new Map(FORMS);

/** A text as it is compared: width, case, spaces and the characters' Chinese forms don't matter. */
export function fold(text: string): string {
  return [...text.normalize("NFKC").toLowerCase().replace(/\s+/g, "")].map((c) => FORM_OF.get(c) ?? c).join("");
}

/** Chinese words of rules questions that aren't game terms of the interface; "|" between the Japanese ones to look for. */
const WORDS: Readonly<Record<string, string>> = {
  随从: "フォロワー",
  墓地: "墓場",
  牌库: "デッキ",
  费用: "コスト",
  伤害: "ダメージ",
  目标: "目標",
  抽牌: "引く|引い|引き",
  离场: "場を離れ",
  离开: "離れ",
  出场: "場に出",
  登场: "場に出",
  上场: "場に出",
  召唤: "場に出",
  回手: "手札に戻",
  丢弃: "捨て",
  弃牌: "捨て",
  支付: "支払",
  交战: "交戦",
  战斗: "交戦",
  待机: "待機",
  每回合: "ターンに1回|ターンごと",
  顺序: "順",
  代替: "代わり",
  无效: "無効",
  装箱: "箱",
  EX区: "EXエリア",
  EX区域: "EXエリア",
  检查时点: "チェックタイミング",
  快速时点: "クイックタイミング",
  骰子: "サイコロ",
  负: "マイナス",
  负数: "マイナス",
};

export interface SearchWords {
  /** Japanese words (a "|" between two that do) by Chinese ones, e.g. the interface's game terms. */
  terms: ReadonlyMap<string, string>;
  /** Japanese card names by Chinese or English ones. */
  names: ReadonlyMap<string, string>;
}

/** The words one argument stands for, folded: itself ("a|b" is either), and in Japanese if it is a Chinese word. */
function alternatives(word: string, terms: ReadonlyMap<string, string>): string[] {
  const out = word.split("|").flatMap((w) => [w, ...(WORDS[w] ?? terms.get(w) ?? "").split("|")]);
  return [...new Set(out.map(fold).filter((w) => w.length > 0))];
}

/**
 * The rulings that have every word, in the question or the answer. A word that no ruling has is looked for as a card's name in
 * Chinese or English (part of one will do): the rulings give the Japanese names. Also says what each word was looked for as.
 */
export function searchRulings(entries: readonly RulingEntry[], words: readonly string[], known: SearchWords): { found: RulingEntry[]; searched: string[][] } {
  const texts = entries.map((e) => fold(`${e.q}\n${e.a}`));
  const searched = words.map((word) => {
    const own = alternatives(word, known.terms);
    if (texts.some((t) => own.some((w) => t.includes(w)))) return own;
    const part = fold(word);
    const names = [...known.names].filter(([name]) => fold(name).includes(part)).map(([, ja]) => fold(ja));
    return names.length > 0 ? [...new Set(names)] : own;
  });
  return { found: entries.filter((_, i) => searched.every((own) => own.some((w) => texts[i]!.includes(w)))), searched };
}
