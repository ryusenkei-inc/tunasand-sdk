/* 公開の SDK のエントリポイント skill: スキルの形（独立のスキルも、マニフェストの skills で配るスキルも同じ形）
   形: SkillContent（name、description、files。入口のファイルは SKILL_ENTRY、作業の手順は tasks と skillTaskPath のファイル）
   型は本体が書き出す文書 openapi/app.json から生成する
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

/** 作業の手順のファイルのパス */
const skillTaskPath = (task: string): string => `references/${task}.md`;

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
