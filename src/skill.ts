/* 公開の SDK のエントリポイント skill: スキルの形（独立のスキルも、マニフェストの skills で配るスキルも同じ形）
   形: SkillContent（name、description、files。入口のファイルは SKILL_ENTRY、作業の手順は tasks と skillTaskPath のファイル）
   上限: SKILL_LIMITS、アプリが配るスキルの数は APP_SKILLS_MAX。型は本体が書き出す文書 openapi/app.json から生成する
   検査: 本体が公開と登録のときに行い、断る問題と直したほうがよい点を返す */

import type * as Gen from './gen/app/types.gen.ts';
import type { Immutable } from './internal/immutable.ts';

export type SkillContent = Immutable<Gen.SkillContent>;
type SkillPortRequirement = Immutable<Gen.SkillPortRequirement>;
type SkillRequires = Immutable<Gen.SkillRequires>;
type SkillTask = Immutable<Gen.SkillTask>;
type SkillWarning = Immutable<Gen.SkillWarning>;

/** スキルの本文のファイル */
const SKILL_ENTRY = 'SKILL.md';

/**
 * スキルの上限
 * - nameMax、descriptionMax: Claude のスキルの形式
 * - filesMax、fileMaxChars: 1つのスキルのファイルの数と1ファイルの文字数、skillMaxChars: 1つのスキルの本文の合計の文字数
 * - requiresMax: 要るもののポートと操作のそれぞれの数
 * - organizationSkillsMax: 組織が発行者のスキルの数、distributionTargetsMax: 1つのスキルの配布先の組織の数
 * - tasksMax: 1つのスキルの作業の数、taskDescriptionMax: 作業の説明の文字数、labelMax: スキルと作業の表示名の文字数
 * - entryWarnChars: SKILL.md の本文の文字数の目安（超えたら警告 skill_body_too_long）
 */
const SKILL_LIMITS = { nameMax: 64, descriptionMax: 1024, filesMax: 20, fileMaxChars: 50_000, skillMaxChars: 200_000, requiresMax: 50, organizationSkillsMax: 100, distributionTargetsMax: 100, tasksMax: 10, taskDescriptionMax: 200, labelMax: 40, entryWarnChars: 6_000 } as const satisfies Readonly<Record<string, number>>;

/** 作業の手順のファイルのパス */
const skillTaskPath = (task: string): string => `references/${task}.md`;

/** 1つのアプリが宣言できるスキルの数 */
const APP_SKILLS_MAX = 10;

const textOf = (skill: Pick<SkillContent, 'files'>, path: string): string | null => new Map(Object.entries(skill.files)).get(path) ?? null;

/** SKILL.md の末尾の作業の節（作業の名前、使うとき、手順のファイル。作業のないスキルは空） */
const skillTasksSection = (tasks: readonly Pick<SkillTask, 'name' | 'description'>[]): string =>
  tasks.length === 0 ? '' : ['## Tasks', '', '| Task | When to use | Steps |', '| --- | --- | --- |', ...tasks.map((t) => `| ${t.name} | ${t.description.replaceAll('|', '\\|')} | [${skillTaskPath(t.name)}](${skillTaskPath(t.name)}) |`)].join('\n');

/** 配るファイルの本文（SKILL.md は frontmatter の name と description を先頭に、作業の節を末尾に付ける。本体の契約の同じ名前の関数と同じ） */
export const skillFileText = (skill: Pick<SkillContent, 'name' | 'description' | 'files' | 'tasks'>, path: string): string | null => {
  if (path !== SKILL_ENTRY) return textOf(skill, path);
  const body = textOf(skill, SKILL_ENTRY) ?? '';
  const section = skillTasksSection(skill.tasks ?? []);
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n${section ? `${body.trimEnd()}\n\n${section}\n` : body}`;
};
