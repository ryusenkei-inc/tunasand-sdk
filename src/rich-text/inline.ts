import type { Mark, TextStyle } from './types.ts';

/* インラインの装飾と見た目の共通の表: 正規化・Markdown・HTML の取り込みと描画が同じ対応を使う */

/** 装飾の順序（外側から内側、Markdown と HTML の入れ子の順） */
export const MARK_ORDER = ['strong', 'em', 'strike', 'underline', 'mark', 'sup', 'sub', 'code'] as const satisfies readonly Mark[];

/** 装飾を MARK_ORDER の順に並べる（重複は1つ） */
export const sortMarks = (marks: readonly Mark[] | undefined): Mark[] => MARK_ORDER.filter((m) => marks?.includes(m));

/** 装飾の描画の HTML の要素 */
export const MARK_HTML_TAGS = { strong: 'strong', em: 'em', code: 'code', strike: 's', mark: 'mark', sup: 'sup', sub: 'sub', underline: 'u' } as const satisfies Record<Mark, string>;

/** 内側の見た目に外側の見た目を重ねる（内側を優先、名前のついた装飾は合わせる） */
export const mergeStyle = (outer: TextStyle | undefined, inner: TextStyle | undefined): TextStyle | undefined =>
  outer || inner ? { ...outer, ...inner, ...(outer?.styles || inner?.styles ? { styles: [...new Set([...(outer?.styles ?? []), ...(inner?.styles ?? [])])] } : {}) } : undefined;
