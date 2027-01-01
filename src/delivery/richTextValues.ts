import type { Inline, InlineComponent, Link, Mark, _Schema0 as List } from '../gen/rich-text.ts';
import { type Block, type Body, isInlineComponent } from './richTextHtml.ts';

/* 本文の値から作る値（サーバーが保存のときに作る計算の項目と同じ規則。保存の前の値のプレビューにも使う）
   - 抜き出し（計算の項目 excerpt）: 最初の見出しより前の段落の文字だけ（リンクと装飾は文字、インラインのコンポーネントは中の文字、注は文字を持たない）
   - サイト内へのリンク先（計算の項目 links）: `/` で始まる href（文字のリンク、画像のリンク、引用の出典）
   - 注の出典: インラインのコンポーネント cite の props.id */

/** 断片の列（段落、見出し、リストの項目、引用の段落、表のセルの文字） */
export type RichText = Extract<Block, { type: 'paragraph' }>['content'];

/** 断片（文字、装飾とリンクつきの文字 Text、インラインのコンポーネント）、装飾、リンク、リスト（入れ子のリストは項目の children） */
export type { Inline, InlineComponent, Link, List, Mark };
export type ListItem = List['items'][number];

/** 表のセル（断片の列だけのセルと、段落の列と属性を持つセル TableCell） */
export type Cell = Extract<Block, { type: 'table' }>['rows'][number][number];
export type TableCell = Exclude<Cell, RichText>;

/** セルが段落の列と属性を持つセルか */
export const isTableCell = (cell: Cell): cell is TableCell => !Array.isArray(cell);

/** セルの中の段落（断片の列だけのセルは1段落） */
export const cellParagraphs = (cell: Cell): readonly RichText[] => (isTableCell(cell) ? cell.content : [cell]);

/** 注のインラインのコンポーネントの名前 */
const CITE = 'cite';

const listRich = (list: List): RichText[] => list.items.flatMap((i) => [i.content, ...(i.children ? listRich(i.children) : [])]);

/** 本文にある断片の列（段落、見出し、リスト、引用、表のセル） */
function richIn(body: Body): RichText[] {
  return body.flatMap((b): RichText[] => {
    switch (b.type) {
      case 'paragraph':
      case 'heading':
        return [b.content];
      case 'list':
        return listRich(b);
      case 'quote':
        return [...b.content];
      case 'table':
        return [...(b.head ?? []).flatMap(cellParagraphs), ...b.rows.flat().flatMap(cellParagraphs)];
      default:
        return [];
    }
  });
}

/** 断片の列の文字（装飾とリンクは文字、インラインのコンポーネントは中の文字） */
export const plainOf = (rich: RichText): string => rich.map((i) => (typeof i === 'string' ? i : (i.text ?? ''))).join('');

/** 本文の注が参照する出典の ID（出現の順、重複あり） */
export const citesOf = (body: Body): string[] =>
  richIn(body).flatMap((rich) => rich.flatMap((i) => (isInlineComponent(i) && i.component === CITE && i.props?.id ? [i.props.id] : [])));

/** 本文の導入の文字（最初の見出しまでの段落をつなげたもの。導入がなければ空） */
export function excerptOf(body: Body): string {
  const end = body.findIndex((b) => b.type === 'heading');
  return (end < 0 ? body : body.slice(0, end))
    .flatMap((b) => (b.type === 'paragraph' ? [plainOf(b.content).replaceAll('\n', '').trim()] : []))
    .filter(Boolean)
    .join('');
}

const hrefs = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(hrefs) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'href' && typeof x === 'string' ? [x] : hrefs(x))) : [];

/** 本文にあるサイト内へのリンク先（`/` で始まる href、出現の順で重複なし） */
export const linksOf = (body: Body): string[] => [...new Set(hrefs(body).filter((h) => h.startsWith('/')))];

/** リンク先に許可する URL の種類 */
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** リンク先に許可する形か（http・https・mailto の URL と、サイトの中の URL。相対の値は origin（サイトのオリジン）から解決し、別のオリジンになる値（//…、/\…）はサイトの中としない。javascript: などは不許可） */
export function isSafeHref(href: string, origin: string): boolean {
  const url = URL.parse(href, origin);
  return url !== null && LINK_PROTOCOLS.has(url.protocol) && (URL.canParse(href) || url.origin === new URL(origin).origin);
}
