import { CITE } from './library.ts';
import { type Body, cellParagraphs, type List, type Rich } from './types.ts';

/* 本文からの算出: 注・抜粋・リンク・読了時間（保存の時点でサーバーが算出、プレビューも同じ関数）
   抜粋: 最初の見出しより前にある段落の文字だけ（リンク・装飾は文字、注は除外） */

/** 読了時間の既定の分速（字/分） */
export const READING_SPEED = 500;

const listRich = (list: List): Rich[] => list.items.flatMap((i) => [i.content, ...(i.children ? listRich(i.children) : [])]);

/** 本文にある断片の列（段落・見出し・リスト・引用・表のセル） */
function richIn<M>(body: Body<M>): Rich[] {
  return body.flatMap((b): Rich[] => {
    switch (b.type) {
      case 'paragraph':
      case 'heading':
        return [b.content];
      case 'list':
        return listRich(b);
      case 'quote':
        return [...b.content];
      case 'table':
        return [...(b.head ?? []), ...b.rows.flat().flatMap(cellParagraphs)];
      default:
        return [];
    }
  });
}

/** 断片の列の文字（装飾・リンクは文字、インラインのコンポーネントは中の文字） */
export const plainOf = (rich: Rich): string => rich.map((i) => (typeof i === 'string' ? i : (i.text ?? ''))).join('');

/** 本文の注が参照する出典の ID（出現の順、重複あり） */
export function citesOf<M>(body: Body<M>): string[] {
  return richIn(body).flatMap((rich) => rich.flatMap((i) => (typeof i === 'object' && 'component' in i && i.component === CITE && i.props?.id ? [i.props.id] : [])));
}

/** 本文の導入の文字（最初の見出しまでの段落をつなげたもの、導入がなければ空） */
export function excerptOf<M>(body: Body<M>): string {
  const end = body.findIndex((b) => b.type === 'heading');
  return (end < 0 ? body : body.slice(0, end))
    .flatMap((b) => (b.type === 'paragraph' ? [plainOf(b.content).replaceAll('\n', '').trim()] : []))
    .filter(Boolean)
    .join('');
}

/** 本文の文字（段落、見出し、リスト、引用、表のセルの文字を改行でつなぐ。検索の文） */
export const bodyTextOf = <M>(body: Body<M>): string => richIn(body).map(plainOf).join('\n');

/** 字数に数えない項目（ブロック・コンポーネント・表示の種類・装飾の名前、保存の形に依存する文字） */
const UNREAD = new Set(['type', 'name', 'component', 'variant', 'marks', 'style', 'align', 'colspan', 'rowspan', 'header']);
const chars = (v: unknown): number =>
  typeof v === 'string' ? v.length : Array.isArray(v) ? v.reduce((n: number, x) => n + chars(x), 0) : v && typeof v === 'object' ? Object.entries(v).reduce((n, [k, x]) => n + (UNREAD.has(k) ? 0 : chars(x)), 0) : 0;

/** 読了時間（分、本文の文字列の字数を分速 speed で割った概算、1分以上） */
export const readMinOf = <M>(body: Body<M>, speed: number = READING_SPEED): number => Math.max(1, Math.round(chars(body) / speed));

const hrefs = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(hrefs) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'href' && typeof x === 'string' ? [x] : hrefs(x))) : [];

/** 本文にあるサイト内へのリンク先（`/` で始まる href、重複なし） */
export const linksOf = <M>(body: Body<M>): string[] => [...new Set(hrefs(body).filter((h) => h.startsWith('/')))];
