import { richTextProblemText as text } from './problems.ts';
import type { ComponentDef } from './components.ts';
import { type DeclaredComponent, declaredDefOf } from './declared.ts';
import { CORE_COMPONENTS } from './library.ts';
import { fromMarkdown, toMarkdown, type MarkdownOptions } from './markdown.ts';
import { checkRichText, describeMarkdown, type RichTextProfile } from './profile.ts';
import type { Body } from './types.ts';

/* 本文の設定と核のコンポーネント・導入先が宣言した部品での Markdown の変換（API のサーバーの API・書き手と AI への説明）
   解析できない構文（未知のコンポーネントの JSON でない内容など）: 設定に合わない内容と同じ問題として返却 */

/** 画像の参照と Markdown の文字列の変換（example は説明の例の参照） */
export type MediaSyntax<M> = MarkdownOptions<M>['media'] & Readonly<{ example: string }>;

/** Markdown の解析の結果（problems は設定に合わない箇所のすべて） */
export type MarkdownResult<M> = Readonly<{ body: Body<M> }> | Readonly<{ problems: readonly string[] }>;

/** 核のコンポーネントと宣言した部品の定義 */
const componentsOf = <M>(declared: readonly DeclaredComponent[]): readonly ComponentDef<M>[] => [...(CORE_COMPONENTS as readonly ComponentDef<never>[]), ...declared.map(declaredDefOf)] as readonly ComponentDef<M>[];

const optionsOf = <M>(media: MediaSyntax<M>, declared: readonly DeclaredComponent[]): MarkdownOptions<M> => ({ media, components: componentsOf<M>(declared) });

/** 本文を Markdown に（declared は導入先が宣言した部品） */
export const richTextToMarkdown = <M>(body: Body<M>, media: MediaSyntax<M>, declared: readonly DeclaredComponent[] = []): string => toMarkdown(body, optionsOf(media, declared));

/** Markdown を本文に（解析できない・設定に合わない内容は problems、declared は導入先が宣言した部品） */
export function richTextFromMarkdown<M>(markdown: string, profile: RichTextProfile, media: MediaSyntax<M>, declared: readonly DeclaredComponent[] = []): MarkdownResult<M> {
  let body: Body<M>;
  try {
    body = fromMarkdown(markdown, optionsOf(media, declared));
  } catch (e) {
    return { problems: [text('markdown_unparsable', { error: e instanceof Error ? e.message : String(e) })] };
  }
  const problems = checkRichText(body, profile);
  return problems.length ? { problems: problems.map((p) => text('block_problem', { index: p.index + 1, problem: p.message })) } : { body };
}

/** 書き手と AI へ最初に提示する Markdown の説明（設定と核のコンポーネント・宣言した部品から作成） */
export const markdownGuide = (profile: RichTextProfile, media: Pick<MediaSyntax<unknown>, 'example'>, declared: readonly DeclaredComponent[] = []): string =>
  describeMarkdown(profile, componentsOf(declared), media.example);
