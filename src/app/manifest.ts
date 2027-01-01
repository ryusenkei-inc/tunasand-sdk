/* 公開の SDK のエントリポイント app/manifest: アプリのマニフェストの文書（tunasand-app.json）の型と、登録の形への変換（Node の道具とビルド）
   型は本体が書き出す文書 openapi/app.json から生成する。文書の検査は本体が登録のときに行う */

import type * as gen from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';

/** 読む側のマニフェスト（表示の文字列を本体に置いた形） */
export type AppManifest = Immutable<gen.AppManifest>;
/** 登録と保存のマニフェスト（表示の文字列を言語ごとの塊 ja、en に置いた形） */
export type AppManifestDocument = Immutable<gen.AppManifestDocument>;
/** 言語ごとの表示の文字列の塊 */
type AppManifestText = Immutable<gen.AppManifestText>;

type Json = Readonly<Record<string, unknown>>;
type TextTable = Readonly<Record<string, string>>;

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const records = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isRecord) : []);
const without = (value: Json, keys: readonly string[]): Json => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));
const compact = (value: Json): Json => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
const labelOf = (value: Json): string | undefined => (typeof value.label === 'string' ? value.label : undefined);

/** 画面の文字列の key（`<slot>:<key>`。key のある画面だけ） */
const uiTextKey = (ui: Json): string | null => (typeof ui.key === 'string' && typeof ui.slot === 'string' ? `${ui.slot}:${ui.key}` : null);

const tableOf = (entries: readonly (readonly [string, string | undefined])[]): TextTable | undefined => {
  const kept = entries.filter((e): e is readonly [string, string] => e[1] !== undefined);
  return kept.length ? Object.fromEntries(kept) : undefined;
};

/** フィールドの label（まとまりの中は `<まとまり>.<key>`） */
const fieldLabels = (fields: readonly Json[], prefix = ''): (readonly [string, string | undefined])[] =>
  fields.flatMap((f) => [[`${prefix}${String(f.key)}`, labelOf(f)] as const, ...fieldLabels(records(f.fields), `${prefix}${String(f.key)}.`)]);

const unlabeledFields = (fields: readonly Json[]): Json[] => fields.map((f) => ({ ...without(f, ['label']), ...(Array.isArray(f.fields) && { fields: unlabeledFields(records(f.fields)) }) }));

/** 読む側の形から登録と保存の形（アプリのビルドが tunasand-app.json に書く） */
export function manifestDocumentOf(manifest: AppManifest): AppManifestDocument;
// 変換は Json の上で項目を移すだけで、文書の検査は本体が登録のときに行う
export function manifestDocumentOf(manifest: AppManifest): unknown {
  const { label, description, targets, audit_actions, problems, en, permissions, ui, end_user_ui, settings, collections, ...rest } = manifest;
  const ja = compact({
    label,
    description,
    targets,
    audit_actions,
    problems,
    permissions: tableOf(records(permissions).map((p) => [String(p.key), labelOf(p)] as const)),
    ui: tableOf(records(ui).flatMap((u) => (uiTextKey(u) ? [[uiTextKey(u)!, labelOf(u)] as const] : []))),
    end_user_ui: tableOf(records(end_user_ui).map((u) => [String(u.key), labelOf(u)] as const)),
    settings: settings?.length ? Object.fromEntries(records(settings).map((s) => [String(s.key), compact({ label: s.label, unit: s.unit })])) : undefined,
    collections: collections?.length ? Object.fromEntries(records(collections).map((c) => [String(c.name), compact({ label: c.label, fields: tableOf(fieldLabels(records(c.fields))) })])) : undefined,
  });
  return compact({
    ...rest,
    ...(permissions && { permissions: records(permissions).map((p) => ({ key: p.key, delegable: p.delegable })) }),
    ...(ui && { ui: records(ui).map((u) => without(u, ['label'])) }),
    ...(end_user_ui && { end_user_ui: records(end_user_ui).map((u) => without(u, ['label'])) }),
    ...(settings && { settings: records(settings).map((s) => without(s, ['label', 'unit'])) }),
    ...(collections && { collections: records(collections).map((c) => ({ ...without(c, ['label', 'fields']), fields: unlabeledFields(records(c.fields)) })) }),
    ja,
    ...(en && (en.targets || en.problems) && { en: compact({ targets: en.targets, problems: en.problems }) }),
  });
}
