/* 公開の SDK のエントリポイント search-text: 検索の正規化（サーバーの検索、ブラウザーの絞り込みで同じ関数で値と語を揃える）
   - 書き込みの時と検索の時に同じ正規化を使うので、規則を変えると保存済みの検索のインデックスと一致しなくなる */

/** 人名でよく揺れる異体字（左の字を右の字に揃える。NFKC が分解しない統合漢字と旧字体） */
const VARIANTS: Readonly<Record<string, string>> = {
  髙: '高',
  﨑: '崎',
  嵜: '崎',
  德: '徳',
  邊: '辺',
  邉: '辺',
  齋: '斎',
  齊: '斎',
  濵: '浜',
  濱: '浜',
  澤: '沢',
  廣: '広',
  櫻: '桜',
  國: '国',
  眞: '真',
  瀨: '瀬',
  惠: '恵',
  桒: '桑',
  槗: '橋',
};

/** 小書きのかな（ひらがなにした後の字）と並字 */
const SMALL_KANA: Readonly<Record<string, string>> = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ', ゕ: 'か', ゖ: 'け' };

const KATAKANA = /[ァ-ヶ]/g;
const SMALL = /[ぁぃぅぇぉっゃゅょゎゕゖ]/g;
const VARIANT = new RegExp(`[${Object.keys(VARIANTS).join('')}]`, 'gu');
/** 長音の記号（文字の種類が Lm で、記号の除去に掛からない）と、空白と記号 */
const DROPPED = /[ー\p{White_Space}\p{P}\p{S}]/gu;

/**
 * 検索の正規化（NFKC、小文字、カタカナをひらがな、小書きを並字、長音と空白と記号の除去、異体字の表）
 * - 読み（漢字とかな）とローマ字は扱わない
 */
export const searchTextOf = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(KATAKANA, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(SMALL, (c) => SMALL_KANA[c]!)
    .replace(DROPPED, '')
    .replace(VARIANT, (c) => VARIANTS[c]!);

/** 検索の語の照合の関数（値のどれかが、正規化した語を含むか。空の語はすべての値に合う） */
export function searchMatcherOf(query: string): (...values: readonly (string | null | undefined)[]) => boolean {
  const term = searchTextOf(query);
  return (...values) => term === '' || values.some((v) => typeof v === 'string' && searchTextOf(v).includes(term));
}
