/* 本文の型: 標準のブロック（HTML の要素で表せるもの）とカスタムコンポーネント
   M: 画像とファイルの参照の型（利用側が指定、例: 保存は実体の ID、表示は URL と寸法）
   表示の種類 variant: HTML の class に相当、見せ方はテーマが指定
   改行: 文字列の中の \n（HTML の br）
   色・背景・大きさ: 本文の設定で宣言した名前と、元の CSS の値の組（描画は名前をサイトの対応で、なければ元の値） */

/** インラインの装飾（strong・em・code・s・mark・sup・sub・u） */
export type Mark = 'strong' | 'em' | 'code' | 'strike' | 'mark' | 'sup' | 'sub' | 'underline';

/** リンク（HTML の a の href・title・rel、target は別のタブ） */
export type Link = Readonly<{ href: string; title?: string; rel?: string; target?: '_blank' }>;

/** 名前のついた値（name は本文の設定で宣言した名前、value は元の CSS の値、どちらか1つ以上） */
export type Named = Readonly<{ name?: string; value?: string }>;

/** 名前のついた値の見た目の種類（色・背景・大きさ） */
export const STYLE_KINDS = ['color', 'background', 'size'] as const;
export type StyleKind = (typeof STYLE_KINDS)[number];


/** 文字の見た目（styles は本文の設定で宣言した名前のついた装飾、例: microCMS のカスタム class） */
export type TextStyle = Readonly<{ color?: Named; background?: Named; size?: Named; styles?: readonly string[] }>;

/** 装飾・リンク・見た目つきの文字列 */
export type Text = Readonly<{ text: string; marks?: readonly Mark[]; link?: Link; style?: TextStyle }>;

/** インラインのコンポーネント（例: 注、属性は文字列だけ、text は中の文字） */
export type InlineComponent = Readonly<{ component: string; props?: Readonly<Record<string, string>>; text?: string }>;

/** インラインの断片（文字列は装飾なし） */
export type Inline = string | Text | InlineComponent;

/** インラインの断片の列（1つの段落・見出し・セルの内容） */
export type Rich = readonly Inline[];

/** 見出しの段階 */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** 揃えの値（段落・見出し・表のセル） */
export const ALIGNS = ['left', 'center', 'right', 'justify'] as const;

/** 揃え（段落・見出し・表のセル） */
export type Align = (typeof ALIGNS)[number];

/** 画像の横の位置の値 */
export const IMAGE_ALIGNS = ['left', 'center', 'right'] as const;

/** 画像の横の位置 */
export type ImageAlign = (typeof IMAGE_ALIGNS)[number];

/** 属性つきの表のセル（content はセルの中の段落、header は見出しのセル、colspan・rowspan は結合） */
export type TableCell = Readonly<{ content: readonly Rich[]; header?: boolean; colspan?: number; rowspan?: number; align?: Align }>;

/** 表のセル（断片の列だけのセルか、属性つきのセル） */
export type Cell = Rich | TableCell;

/** リストの1項目（children は入れ子のリスト） */
export type ListItem = Readonly<{ content: Rich; children?: List }>;

/** リスト */
export type List = Readonly<{ type: 'list'; ordered?: boolean; items: readonly ListItem[]; variant?: string }>;

/** 標準のブロック */
export type StandardBlock<M> =
  | Readonly<{ type: 'paragraph'; content: Rich; align?: Align; variant?: string }>
  | Readonly<{ type: 'heading'; level: HeadingLevel; content: Rich; id?: string; align?: Align; variant?: string }>
  | List
  | Readonly<{ type: 'quote'; content: readonly Rich[]; cite?: Readonly<{ label: string; href?: string }>; variant?: string }>
  | Readonly<{ type: 'code'; code: string; lang?: string; caption?: string; filename?: string; variant?: string }>
  | Readonly<{ type: 'image'; file: M; alt?: string; caption?: string; link?: Link; align?: ImageAlign; variant?: string }>
  | Readonly<{ type: 'table'; head?: readonly Rich[]; rows: readonly (readonly Cell[])[]; caption?: string; variant?: string }>
  | Readonly<{ type: 'file'; file: M; label?: string }>
  | Readonly<{ type: 'divider' }>
  | Readonly<{ type: 'html'; html: string }>;

/** カスタムコンポーネントのブロック（props は JSON で表せる値） */
export type ComponentBlock = Readonly<{ type: 'component'; name: string; props: unknown }>;

/** 本文のブロック */
export type Block<M> = StandardBlock<M> | ComponentBlock;

/** 本文 */
export type Body<M> = readonly Block<M>[];

/** 属性つきのセルか */
export const isTableCell = (cell: Cell): cell is TableCell => !Array.isArray(cell);

/** セルの中の段落（断片の列だけのセルは1段落） */
export const cellParagraphs = (cell: Cell): readonly Rich[] => (isTableCell(cell) ? cell.content : [cell as Rich]);
