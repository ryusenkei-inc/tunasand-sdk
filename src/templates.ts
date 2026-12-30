import type { ProjectTemplate } from './gen/workspace/types.gen.ts';

/* 公開の SDK のエントリポイント templates: プロジェクトのテンプレート（パッケージ）の文書を読み、足りないアプリの引き当てと、当てる計画を組む純粋な関数（文書は GET /v0/templates が返す。値は本体と同じ。照合は本体の試験）
   - 文書は値だけで、処理と条件分岐を持たない。当てるのは1回の計画で、普通のインストール、ロールの作成、スキーマの保存で当てる
   - apps のキー: 参照の表記 <発行者のスラッグ>:<短い名前>（tunasand:articles）。並びが入れる順 */

/** テンプレートの文書（応答の項目から position を除く） */
export type ProjectTemplateDocument = Omit<ProjectTemplate, 'position'>;

/** テンプレートのロール（権限の対象は <apps のキー>:<アプリのコレクションの名前>） */
export type ProjectTemplateRole = NonNullable<ProjectTemplate['roles']>[number];

/** テンプレートのコレクション（アプリの雛形の外に足すコレクション。参照の to は <apps のキー>:<アプリのコレクションの名前>） */
export type ProjectTemplateCollection = NonNullable<ProjectTemplate['collections']>[number];

/** テンプレートのアプリを引く登録簿のアプリ（インストールできるアプリの一覧の行。publisher は発行者のスラッグ、previous_names は短い名前の前の名前） */
export type TemplateCatalogApp = Readonly<{ id: string; name: string | null; publisher: string | null; previous_names: readonly string[] }>;

/** apps のキーの指すアプリの表記（発行者のスラッグと短い名前） */
export type TemplateAppRef = Readonly<{ publisher: string; name: string }>;

/** apps のキーの表記（<発行者のスラッグ>:<短い名前>） */
export function templateAppRefOf(key: string): TemplateAppRef {
  const at = key.indexOf(':');
  return { publisher: key.slice(0, at), name: key.slice(at + 1) };
}

/** apps のキーの指すアプリ（発行者の今の短い名前、なければ前の名前で引く。apps はインストールできるアプリ。引けなければ null） */
export function templateAppOf<A extends TemplateCatalogApp>(key: string, apps: readonly A[]): A | null {
  const ref = templateAppRefOf(key);
  const ofPublisher = apps.filter((a) => a.publisher === ref.publisher);
  return ofPublisher.find((a) => a.name === ref.name) ?? ofPublisher.find((a) => a.previous_names.includes(ref.name)) ?? null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 項目の参照の to を写した項目の一覧（まとまりの中も） */
const mapTargets = (fields: readonly unknown[], to: (target: string) => string): unknown[] =>
  fields.map((f) => {
    if (!isRecord(f)) return f;
    if (f.type === 'reference' && typeof f.to === 'string') return { ...f, to: to(f.to) };
    return Array.isArray(f.fields) ? { ...f, fields: mapTargets(f.fields, to) } : f;
  });

/** コレクションの参照の対象（<apps のキー>:<アプリのコレクションの名前>。まとまりの中も、重ねない） */
function collectionTargets(entry: ProjectTemplateCollection): string[] {
  const targets = new Set<string>();
  mapTargets(entry.collection.fields, (target) => (targets.add(target), target));
  return [...targets];
}

/**
 * 作るコレクションの定義（参照の to を、resolve が返すプロジェクトのコレクションの id に解く）
 * - unresolved は resolve が null を返した対象（アプリが入っていないか、コレクションを作っていない）
 */
export function resolvedTemplateCollection(entry: ProjectTemplateCollection, resolve: (target: string) => string | null): Readonly<{ collection: Readonly<Record<string, unknown>>; unresolved: readonly string[] }> {
  const unresolved = collectionTargets(entry).filter((target) => resolve(target) === null);
  return { collection: { ...entry.collection, fields: mapTargets(entry.collection.fields, (target) => resolve(target) ?? target) }, unresolved };
}

/** 表示の suites の app:<apps のキー> を、入れたアプリの見出しの ID（app:<今の短い名前>）に解く（apps のキーでない値はそのまま） */
export function resolvedSuites(template: ProjectTemplateDocument, suites: readonly string[], apps: readonly TemplateCatalogApp[]): string[] {
  return suites.map((id) => {
    const key = id.startsWith('app:') ? id.slice('app:'.length) : null;
    if (key === null || !(key in template.apps)) return id;
    const name = templateAppOf(key, apps)?.name;
    return name ? `app:${name}` : id;
  });
}

/** ワークスペースのパッケージの確認の画面のパス（アプリの追加のタブで、パッケージを入れる前の確認を開く） */
export const packageConfirmPath = (id: string): string => `/settings/find-apps/${encodeURIComponent(id)}`;
