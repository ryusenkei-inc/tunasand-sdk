/* 本文: 標準のブロック（HTML の要素で表せるもの）・カスタムコンポーネント・Markdown との変換
   核のコンポーネント: 定義・Markdown の記法・props の検査（library.ts）、導入先は本文の設定で選択
   境界: 利用側のコンテンツの型を持たない（画像の参照の型は利用側が指定） */
export { type DeclaredComponent, declaredComponentsSchema, declaredDefOf, type PropSchema } from './declared.ts';
export { bodyTextOf, citesOf, excerptOf, linksOf, plainOf, readMinOf } from './derive.ts';
export { DESCRIPTION_MAX, descriptionOf } from './description.ts';
export { CORE_COMPONENTS, type Chart, type ChartColor, type ComponentName, type ComponentProps } from './library.ts';
export { EMBED_FRAME_ORIGINS, embedOfUrl } from './embed.ts';
export { isSafeHref } from './href.ts';
export { sortMarks } from './inline.ts';
export { richTextToHtml } from './render.ts';
export { checkRichText, isSafeCssValue, resolveProfile, type RichTextProfile, type StoredRichTextProfile, type NamedStyle, type NamedValue } from './profile.ts';
export { blockSchemaOf } from './schema.ts';
export { mapBodyMedia } from './media.ts';
export { normalizeRich } from './normalize.ts';
export { withoutUnfurl } from './unfurl.ts';
export { richTextFromMarkdown, richTextToMarkdown, markdownGuide, type MarkdownResult, type MediaSyntax } from './standard.ts';
export { ALIGNS, cellParagraphs, IMAGE_ALIGNS, isTableCell, STYLE_KINDS, type Align, type Block, type Body, type Cell, type HeadingLevel, type ImageAlign, type Inline, type InlineComponent, type Link, type List, type ListItem, type Mark, type Rich, type StyleKind, type TableCell, type Text, type TextStyle } from './types.ts';
export { RICH_TEXT_PROBLEM_MESSAGES } from './labels/ja.ts';
export { RICH_TEXT_PROBLEM_MESSAGES_EN } from './labels/en.ts';
export { richTextProblemText } from './problems.ts';
