// Shared pieces of CP05 card scripts (not a card: the file name has no set prefix).
//
// CP05 (Granblue Fantasy) was a pre-release set from 2026-11-24 (data/preview.ts): its cards are implemented from the
// Japanese text (the Chinese text checked against it). Since 2026-12-10 it is built from the scraped data, whose English
// names (a community translation) are the card names. Every script names CP05 cards through these constants. Its rules
// (uncapping, treasures, 全属性) are in the Japanese rules v1.29.0 only: they are cited "CR JP <number>".
import type { CardId, PlayerId } from "../../model/ids";
import type { GameReader } from "../../engine/query";
import { hasTrait, isFollower, isQuickActivatedFollower, traitOf } from "../targets";

// Treasures (CR JP 14.6.1) and the other tokens.
export const FIRE_ELEMENT = "Fire Quartz"; // CP05-T09 火晶のエレメント
export const WATER_ELEMENT = "Water Quartz"; // CP05-T10 水晶のエレメント
export const EARTH_ELEMENT = "Earth Quartz"; // CP05-T11 土晶のエレメント
export const WIND_ELEMENT = "Wind Quartz"; // CP05-T12 風晶のエレメント
export const LIGHT_ELEMENT = "Light Quartz"; // CP05-T13 光晶のエレメント
export const DARK_ELEMENT = "Dark Quartz"; // CP05-T14 闇晶のエレメント
export const HIHIIROKANE = "Gold Brick"; // CP05-T15 ヒヒイロカネ
export const KUMUYU = "Camieux, Gunpowder Gal"; // CP05-T01 ガンパウダーミキサー・クムユ
export const FIL = "Fil"; // CP05-T02 フィル (a spell token)
export const LANCELOT = "Lancelot, Twinfang Prodigy"; // CP05-T03 俊英の双剣士・ランスロット
export const VANE = "Vane, Indomitable Knight"; // CP05-T04 不撓不屈の騎士・ヴェイン
export const SIEGFRIED = "Siegfried, Dragonslayer"; // CP05-T05 竜殺しの騎士・ジークフリート
export const PERCIVAL = "Percival, Lord of Flames"; // CP05-T06 炎帝・パーシヴァル
export const HAKUTAKU = "Bai Ze"; // CP05-T07 ハクタク
export const ARS_MAGNA = "Ars Magna"; // CP05-T08 アルス・マグナ (a spell token)

// Cards other cards name.
export const ZETA = "Zeta, Crimson Lancer"; // CP05-025 真紅の穿光・ゼタ
export const ARTHUR = "Arthur, Slumbering Dragon"; // CP05-033 眠れる輝竜・アーサー
export const MORDRED = "Mordred, Slumbering Lion"; // CP05-034 眠れる獅子・モルドレッド
export const ZOOEY = "Zooey, Arbiter of the Skies"; // CP05-055 大いなる調停者・ゾーイ
export const MEG = "Meg, Girl Next Door"; // CP05-059 どこにでもいるフツーの女の子・メグ
export const SEOX = "Seox, Heavenly Howl"; // CP05-072 神狼・シス
export const VIRA = "Vira, Knight Fanatic"; // CP05-094 狂恋の華鎧・ヴィーラ
export const GRAN_AND_DJEETA = "Gran & Djeeta"; // CP05-107 グラン＆ジータ

/** The element of each attribute (CP05-T09 … T14), by the trait its ability selects. */
export const ELEMENT_OF: Readonly<Record<string, string>> = {
  火属性: FIRE_ELEMENT,
  水属性: WATER_ELEMENT,
  土属性: EARTH_ELEMENT,
  風属性: WIND_ELEMENT,
  光属性: LIGHT_ELEMENT,
  闇属性: DARK_ELEMENT,
};

/**
 * An earth (or 全属性, CR JP 14.6.2.2) evolved follower card (エボルヴフォロワー: not an evolved amulet nor an advanced card),
 * read from its definition and typeAndTraits, not `info`: so it is safe where a card's keywords are being worked out
 * (selfKeywords of CP05-015, 086), where asking `info` would compute them again.
 */
export function earthEvolvedFollower(g: GameReader, id: CardId): boolean {
  const card = g.card(id);
  return card !== undefined && g.db.get(card.def).evolved && g.typeAndTraits(id).type === "follower" && traitOf("土属性")(g, id);
}

/**
 * "自分のエボルヴデッキの表向きの土属性・エボルヴフォロワー" (CP05-015, 020, 031 …): the faceup earth (or 全属性,
 * CR JP 14.6.2.2) evolved followers in the player's evolve deck area (CR 4.6.3: faceup cards there are public).
 */
export function faceUpEarthEvolved(g: GameReader, player: PlayerId): number {
  return g.faceUpEvolveDeck(player).filter((id) => earthEvolvedFollower(g, id)).length;
}

/** "自分の墓場のQ起動能力を持つフォロワー" (CP05-008, 009, 030, 043, 047): printed quick activated abilities (CR 12.3.3). */
export function quickFollowersInCemetery(g: GameReader, player: PlayerId): number {
  return g.cards(player, "cemetery").filter((id) => isQuickActivatedFollower(g, id)).length;
}

/**
 * "元のコスト5のグラブル・フォロワー" (CP05-001, 095, 106 …): a Granblue follower whose original cost is 5 — an evolved
 * follower's is its base card's (CR 5.24.1, 5.16.1.2; BP07-091 rulings), which `info().cost` gives on the field.
 */
export function granblueCost5(g: GameReader, id: CardId): boolean {
  return isFollower(g, id) && hasTrait("グラブル")(g, id) && g.info(id).cost === 5;
}
