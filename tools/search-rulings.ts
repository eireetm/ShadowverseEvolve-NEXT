/**
 * Search the official rulings (the card pages' Q&A, in Japanese, from this machine's card files): the ones with every word, in
 * the question or the answer, each once with all the cards it is given on. `npm run card` numbers a card's rulings the same way.
 *
 *   npm run qa -- 同時 誘発              # both words
 *   npm run qa -- 同时 离场 每回合       # Chinese game words are looked for in Japanese
 *   npm run qa -- オーキス "破壊|消滅"    # either of two words; Chinese and English card names work too
 *   npm run qa -- --all 守护             # all of them (without it the first 20)
 *   npm run qa -- --assets <dir> 同時    # the card files' folder (default ../assets)
 */
import { createEngine } from "../packages/core/src";
import { ALL_CARDS, ALL_SCRIPTS } from "../packages/core/src/sets";
import { ja } from "../packages/gui/src/i18n/ja";
import { zh } from "../packages/gui/src/i18n/zh";
import { allRulings, assetsFolder, rawCardReader, searchRulings, type RulingEntry } from "./lib/rulings";

const FIRST = 20;
/** The interface's texts that are game terms. */
const TERM_KEYS = /^(abilityTag|timing|keyword|type|class|universe|ability|manual|card|log|decision)\./;

const args = process.argv.slice(2);
const assets = assetsFolder(args);
const all = args.includes("--all");
const words = args.filter((a) => a !== "--all");
if (words.length === 0) {
  console.error('usage: npm run qa -- <word> [...]   (every word; "a|b" is either; --all shows more than 20)');
  process.exit(1);
}

const { db } = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const entries = allRulings(db, rawCardReader(assets));
if (entries.length === 0) {
  console.error(`no rulings in ${assets}: they are in the scraped card files, which aren't part of the repository`);
  process.exit(1);
}

const terms = new Map<string, string>();
for (const key of Object.keys(zh) as (keyof typeof zh)[]) {
  const [from, to] = [zh[key], ja[key]];
  if (!TERM_KEYS.test(key) || from === to || from.length > 8 || /[{}]/.test(from + to)) continue;
  terms.set(from, [terms.get(from), to].filter(Boolean).join("|"));
}
const names = new Map<string, string>();
for (const def of db.all()) for (const name of [def.names.cn, def.name]) if (name && def.names.ja) names.set(name, def.names.ja);

/** "BP08-003 Q1 决意的人偶・奥契丝": a card as the results name it. */
const cardOf = ({ def, number }: RulingEntry["on"][number]): string => `${def.id} Q${number} ${def.names.cn || def.names.ja || def.name}`;

const { found, searched } = searchRulings(entries, words, { terms, names });
const shown = all ? found : found.slice(0, FIRST);
for (const e of shown) {
  const cards = all ? e.on : e.on.slice(0, 6);
  console.log(`\n${cards.map(cardOf).join(", ")}${cards.length < e.on.length ? ` and ${e.on.length - cards.length} more cards` : ""}`);
  console.log(`  Q. ${e.q}\n  A. ${e.a}`);
}
console.log(`\n${found.length} of ${entries.length} rulings have ${searched.map((own) => own.slice(0, 6).join(" | ") + (own.length > 6 ? " | …" : "")).join("  +  ")}`);
if (shown.length < found.length) console.log(`the first ${shown.length} are shown; --all shows all of them`);
