import { sortMarks } from './inline.ts';
import { type Block, type Body, type Cell, type Inline, isTableCell, type List, type Rich, type Text } from './types.ts';

/* 正規化: 同じ内容の表し方を1つに（往復の比較・保存の前）
   - 隣り合う同じ装飾・リンク・見た目の断片を結合、空の断片を削除
   - 装飾の順序は MARK_ORDER（inline.ts、外側から内側） */

const keyOf = (inline: Exclude<Inline, string>): string | null =>
  'component' in inline ? null : JSON.stringify([sortMarks(inline.marks), inline.link ?? null, inline.style ?? null]);

/** 装飾・リンク・見た目のない文字か */
const isBare = (t: Text) => !t.marks?.length && !t.link && !t.style;

/** インラインの断片の列を正規化 */
export function normalizeRich(rich: Rich): Rich {
  const out: Inline[] = [];
  for (const inline of rich) {
    if (typeof inline !== 'string' && 'component' in inline) {
      out.push(inline);
      continue;
    }
    const piece: Inline =
      typeof inline === 'string' ? inline : isBare(inline) ? inline.text : { text: inline.text, ...(inline.marks?.length ? { marks: sortMarks(inline.marks) } : {}), ...(inline.link ? { link: inline.link } : {}), ...(inline.style ? { style: inline.style } : {}) };
    const text = typeof piece === 'string' ? piece : piece.text;
    if (!text) continue;
    const last = out.at(-1);
    if (typeof piece === 'string' && typeof last === 'string') out[out.length - 1] = last + piece;
    else if (typeof piece !== 'string' && last !== undefined && typeof last !== 'string' && keyOf(last) !== null && keyOf(last) === keyOf(piece)) out[out.length - 1] = { ...last, text: (last as { text: string }).text + piece.text };
    else out.push(piece);
  }
  return out;
}

const normalizeList = (list: List): List => ({ ...list, items: list.items.map((i) => ({ ...i, content: normalizeRich(i.content), ...(i.children ? { children: normalizeList(i.children) } : {}) })) });

const normalizeCell = (cell: Cell): Cell => (isTableCell(cell) ? { ...cell, content: cell.content.map(normalizeRich) } : normalizeRich(cell));

/** 本文を正規化 */
export function normalizeRichText<M>(body: Body<M>): Body<M> {
  return body.map((block): Block<M> => {
    switch (block.type) {
      case 'paragraph':
      case 'heading':
        return { ...block, content: normalizeRich(block.content) };
      case 'list':
        return normalizeList(block);
      case 'quote':
        return { ...block, content: block.content.map(normalizeRich) };
      case 'table':
        return { ...block, ...(block.head ? { head: block.head.map(normalizeRich) } : {}), rows: block.rows.map((r) => r.map(normalizeCell)) };
      default:
        return block;
    }
  });
}
