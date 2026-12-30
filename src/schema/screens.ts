import { z } from 'zod';
import { schemaProblemText as text } from './problems.ts';

/* 画面の設定: コンテンツスキーマ（データの形）から分離した、運用画面の配置
   置き場所 places: 導入先のコレクションと外の画面を置くサイドバーの群（キーは collectionItem か embedItem、値は群のキーか HIDDEN_PLACE）
   - 保存は導入先が既定から変えたものだけ。既定はワークスペースが規則で導く（ワークスペースの menu/groups.tsx の projectPlaceOf）
   - アプリのコレクションと page は置かない（アプリの画面に出る）。知らない群のキーはワークスペースが既定として扱う
   編集画面: コレクションごとに設定パネルのセクションと順序、配置しない項目は hidden
   - どちらにもない項目（後から追加したフィールドなど）: 最後のセクションの末尾
   - 項目の id: フィールド（内部の id か key か FieldRef。保存は内部の id）か、編集画面が持つパネルの id
   一覧の列: コレクションごとに表示する列の id の順（先頭の名前の列は固定で含めない。フィールドは編集画面の項目と同じ形）
   ダッシュボードと分析: 部品（`<アプリ>:<部品の key>`）の並べ替え（order）と非表示（hidden）、部品の設定（config）。並びにない部品は末尾
   ロールごとの表示: キーはロールの ID。suites は表示する目的の群の key かアプリの見出しの `app:<アプリ>`（省略はすべて）、home は既定のホームのメニュー項目の id
   （前に開いた画面がないときに開く、省略はサイドバーの先頭）。表示の設定だけで、権限は変えない
   コレクションごとの指定がないコレクション: ワークスペースの既定 */

/** サイドバーに出さない置き場所（places の値） */
export const HIDDEN_PLACE = 'hidden';

/** 編集画面のセクション（label が空は見出しなし、collapsed は既定で折りたたむ。I は項目の値の形） */
export type EditorSection<I = string> = Readonly<{ id: string; label: string; collapsed?: boolean; items: readonly I[] }>;

/** コレクションの編集画面の配置（hidden は配置しない項目） */
export type EditorLayout<I = string> = Readonly<{ sections: readonly EditorSection<I>[]; hidden?: readonly I[] }>;

/**
 * ロールごとの表示。suites は目的の群の key か `app:<アプリ>` で省略はすべて、home はメニュー項目の id か HOME_DASHBOARD
 * analysis は分析の区切りを表示するかで、省略は表示
 * dashboardTabs は割り当てたダッシュボードのタブの ID（`<アプリ>:<key>`）。管理者のロールは保存せず、すべてのタブを割り当てる。省略はなし
 */
export type RoleScreen = Readonly<{ suites?: readonly string[]; home?: string; analysis?: boolean; dashboardTabs?: readonly string[] }>;

/** 既定のホームにダッシュボードを指す値 */
export const HOME_DASHBOARD = 'dashboard';

/**
 * 画面の設定（places のキーは置き場所の項目の id、editors・columns のキーはコレクションの id、roles のキーはロールの ID）
 * - I は編集画面の項目と一覧の列の値の形。保存は項目の内部の id（項目でない値はその id）、API の応答は項目を FieldRef にする
 */
export type ScreenSettings<I = string> = Readonly<{
  places?: Readonly<Record<string, string>>;
  editors: Readonly<Record<string, EditorLayout<I>>>;
  columns: Readonly<Record<string, readonly I[]>>;
  roles?: Readonly<Record<string, RoleScreen>>;
}>;

/** 編集画面の項目と一覧の列の値を写した設定（item はキーのコレクションの id と値） */
export function mapScreenItems<A, B>(screens: ScreenSettings<A>, item: (collection: string, value: A) => B): ScreenSettings<B> {
  const layoutOf = (c: string, { sections, hidden }: EditorLayout<A>): EditorLayout<B> => ({ sections: sections.map((s) => ({ ...s, items: s.items.map((v) => item(c, v)) })), ...(hidden && { hidden: hidden.map((v) => item(c, v)) }) });
  const editors = Object.fromEntries(Object.entries(screens.editors).map(([c, l]) => [c, layoutOf(c, l)]));
  const columns = Object.fromEntries(Object.entries(screens.columns).map(([c, cols]) => [c, cols.map((v) => item(c, v))]));
  return { ...screens, editors, columns };
}

const COLLECTION_PREFIX = 'collection:';
const VIEW_PREFIX = 'view:';
const EMBED_PREFIX = 'embed:';

/** 項目の id（コレクション。置き場所とピン留め） */
export const collectionItem = (collection: string): string => `${COLLECTION_PREFIX}${collection}`;

/** 項目の id（保存したビュー。ピン留め） */
export const viewItem = (id: string): string => `${VIEW_PREFIX}${id}`;

/** 置き場所を選べる項目の id か（コレクションと、メニューのページの外の画面） */
export const isPlaceItem = (item: string): boolean => [COLLECTION_PREFIX, EMBED_PREFIX].some((p) => item.startsWith(p) && item.length > p.length);

/** 項目の id（メニューのページの外の画面。置き場所） */
export const embedItem = (id: string): string => `${EMBED_PREFIX}${id}`;

/** 項目が指すビュー（ビューの項目でなければ null） */
export const viewOfItem = (item: string): string | null => (item.startsWith(VIEW_PREFIX) ? item.slice(VIEW_PREFIX.length) : null);

/** 項目が指すコレクション（コレクションの項目でなければ null） */
export const collectionOfItem = (item: string): string | null => (item.startsWith(COLLECTION_PREFIX) ? item.slice(COLLECTION_PREFIX.length) : null);

/** 編集画面に配置した項目の id（セクションの順） */
export const placedItemsOf = (layout: EditorLayout): string[] => layout.sections.flatMap((s) => s.items);

/**
 * 編集画面の配置を項目の一覧で解決
 * - catalog: 編集画面が描画できる項目の id（フィールドの順）
 * - 指定なし: 見出しなしの1つのセクションにすべて
 * - 一覧にない項目: 除外、どこにもない項目: 最後のセクションの末尾
 */
export function resolveLayout(layout: EditorLayout | undefined, catalog: readonly string[]): { sections: EditorSection[]; hidden: string[] } {
  if (!layout) return { sections: [{ id: 'main', label: '', items: [...catalog] }], hidden: [] };
  const known = new Set(catalog);
  const sections = layout.sections.map((s) => ({ ...s, items: s.items.filter((i) => known.has(i)) }));
  const hidden = (layout.hidden ?? []).filter((i) => known.has(i));
  const seen = new Set([...sections.flatMap((s) => s.items), ...hidden]);
  const added = catalog.filter((i) => !seen.has(i));
  if (added.length) {
    const last = sections.at(-1);
    if (last) sections[sections.length - 1] = { ...last, items: [...last.items, ...added] };
    else sections.push({ id: 'main', label: '', items: added });
  }
  return { sections, hidden };
}

const id = z.string().regex(/^[a-z][a-z0-9_:-]*$/, text('invalid_screen_id'));
const item = z.string().min(1);
/** 編集画面の項目と一覧の列（応答の FieldRef の形も受け、内部の id にする） */
const fieldItem = z.union([item, z.object({ id: z.string().min(1), key: z.string() }).transform((r) => r.id)]);
const unique = (values: readonly string[]) => new Set(values).size === values.length;

const placeItem = item.refine(isPlaceItem, { message: text('invalid_place_item') });
const section = z.object({ id, label: z.string().trim(), collapsed: z.boolean().optional(), items: z.array(fieldItem) });
const layout = z
  .object({ sections: z.array(section), hidden: z.array(fieldItem).optional() })
  .refine((l) => unique(l.sections.map((s) => s.id)), { message: text('duplicate_section_id') })
  .refine((l) => unique([...placedItemsOf(l), ...(l.hidden ?? [])]), { message: text('duplicate_placement') });

const screensSchema = z.object({
  places: z.record(placeItem, id).optional(),
  editors: z.record(z.string(), layout).default({}),
  columns: z.record(z.string(), z.array(fieldItem).refine(unique, { message: text('duplicate_column') })).default({}),
  roles: z.record(z.string().min(1), z.strictObject({ suites: z.array(id).refine(unique, { message: text('duplicate_placement') }).optional(), home: item.optional(), analysis: z.boolean().optional(), dashboardTabs: z.array(item).refine(unique, { message: text('duplicate_placement') }).optional() })).optional(),
});

/** 画面の設定の JSON を検査（形の誤りは ZodError） */
export const parseScreens = (json: unknown): ScreenSettings => screensSchema.parse(json);
