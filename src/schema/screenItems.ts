import { type Collection, type CollectionSchema, fieldByRef } from './collection.ts';
import type { EditorLayout, ScreenSettings } from './screens.ts';

/* 画面の設定の編集画面の項目と一覧の列の値（形は screens.ts）
   - コレクションの項目: 項目の内部の id（入力は key も受ける）
   - 項目でない値: 固定の列とパネル（下の定数）、アプリの列 app:<列の ID>、アプリのパネル <アプリ>:<key>、外の画面のパネル embed:<ID>、
     被参照のパネル refs:<参照するコレクションの id>:<参照の項目の内部の id>（持ち主のパネルは末尾に :owners）
   - どれにも当たらない値は見つからない参照（保存は拒否し、一度だけの移行は外す） */

/** 一覧の列のうち、項目でない固定の列（ワークスペースが描く） */
export const SCREEN_COLUMNS = { status: 'status', assignee: 'assignee', publishedAt: 'published_at', updatedAt: 'updated_at', site: 'site', uses: 'uses' } as const satisfies Readonly<Record<string, string>>;

/** 編集画面の項目のうち、項目でない固定のパネル（抜粋と公開日） */
export const SCREEN_PANELS = { excerpt: 'excerpt', publishedAt: 'published_at' } as const satisfies Readonly<Record<string, string>>;

const APP_COLUMN_PREFIX = 'app:';
const REF_PANEL_PREFIX = 'refs:';
const OWNERS_SUFFIX = ':owners';

/** 一覧の列のアプリの列の値（id はアプリの `<アプリ>:<key>` か外の画面の列の ID） */
export const appColumnKey = (id: string): string => `${APP_COLUMN_PREFIX}${id}`;

/** 被参照のパネルの値（from は参照するコレクションの id、field はその参照の項目の内部の id） */
export const refPanelKey = (from: string, field: string): string => `${REF_PANEL_PREFIX}${from}:${field}`;

/** 被参照のパネルの、持ち主のパネルの値 */
export const ownersPanelKey = (panel: string): string => `${panel}${OWNERS_SUFFIX}`;

/** 値の置き場所（編集画面の項目か一覧の列） */
export type ScreenItemPlace = 'editor' | 'column';

const FIXED: Readonly<Record<ScreenItemPlace, readonly string[]>> = { column: Object.values(SCREEN_COLUMNS), editor: Object.values(SCREEN_PANELS) };

/** アプリのパネルと外の画面のパネル（`<アプリ>:<key>`、embed:<ID>） */
const PART_PANEL = /^[a-z][a-z0-9_-]*:[^:\s]+$/;

/** 被参照のパネルの保存の値（参照するコレクションに collection を指す参照の項目がなければ null） */
function storedRefPanel(schema: CollectionSchema, collection: string, value: string): string | null {
  const owners = value.endsWith(OWNERS_SUFFIX);
  const [from, field, ...rest] = value.slice(REF_PANEL_PREFIX.length, owners ? -OWNERS_SUFFIX.length : undefined).split(':');
  const source = schema.collections.find((c) => c.id === from);
  const ref = source && field && !rest.length ? fieldByRef(source, field) : undefined;
  if (ref?.type !== 'reference' || ref.to !== collection) return null;
  const panel = refPanelKey(source!.id, ref.id ?? ref.key);
  return owners ? ownersPanelKey(panel) : panel;
}

/** 保存する値（項目は内部の id、項目でない値はそのまま。見つからない参照は null） */
export function storedScreenItem(schema: CollectionSchema, collection: Collection, place: ScreenItemPlace, value: string): string | null {
  const field = fieldByRef(collection, value);
  if (field) return field.id ?? field.key;
  if (FIXED[place].includes(value)) return value;
  if (place === 'column') return value.startsWith(APP_COLUMN_PREFIX) && value.length > APP_COLUMN_PREFIX.length ? value : null;
  if (value.startsWith(REF_PANEL_PREFIX)) return storedRefPanel(schema, collection.id, value);
  return PART_PANEL.test(value) ? value : null;
}

/** 見つからない参照（collection はキーのコレクションの id） */
export type MissingScreenItem = Readonly<{ collection: string; place: ScreenItemPlace; value: string }>;

/**
 * 保存する画面の設定（項目を内部の id に）と、外した見つからない参照
 * - 今のスキーマにないコレクションの配置と列は、キーごと外す（値のすべてが見つからない参照）
 */
export function storedScreenItems(schema: CollectionSchema, screens: ScreenSettings): Readonly<{ screens: ScreenSettings; missing: readonly MissingScreenItem[] }> {
  const missing: MissingScreenItem[] = [];
  const storedOf = (id: string, place: ScreenItemPlace) => {
    const collection = schema.collections.find((c) => c.id === id);
    return (values: readonly string[]) =>
      values.flatMap((value) => {
        const stored = collection ? storedScreenItem(schema, collection, place, value) : null;
        if (stored === null) missing.push({ collection: id, place, value });
        return stored === null ? [] : [stored];
      });
  };
  const known = ([id]: readonly [string, unknown]) => schema.collections.some((c) => c.id === id);
  const layoutOf = (id: string, { sections, hidden }: EditorLayout): EditorLayout => {
    const items = storedOf(id, 'editor');
    return { sections: sections.map((s) => ({ ...s, items: items(s.items) })), ...(hidden && { hidden: items(hidden) }) };
  };
  const editors = Object.entries(screens.editors).map(([id, layout]) => [id, layoutOf(id, layout)] as const);
  const columns = Object.entries(screens.columns).map(([id, values]) => [id, storedOf(id, 'column')(values)] as const);
  return { screens: { ...screens, editors: Object.fromEntries(editors.filter(known)), columns: Object.fromEntries(columns.filter(known)) }, missing };
}
