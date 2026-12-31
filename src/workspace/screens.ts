import ja from '@tunasand/spec/catalog/ja.json' with { type: 'json' };
import screens from '@tunasand/spec/definitions/screens.json' with { type: 'json' };

/* 画面の目録（文書の definitions/screens.json。キーは画面のキー）
   - コアの画面: キー、経路、名前（ワークスペースと設定はカタログの screens、コンソールはコンソールの辞書）、開ける権限、親（設定の区画の節のタブ）、結び付ける作業
   - 本体（検索のメニュー）とワークスペースとコンソールの画面が、この1つの表を読む
   - 設定の区画のページの並びと開ける領域は、この表の settings の行（ワークスペースの settingsPages.ts が読む）
   - アプリの画面は、マニフェストの ui の tasks（書かない画面は同梱のスキルの作業）
   - 画面と作業の結び付きは screenTasksOf だけで読む（AI の画面の「この画面」と検索のメニュー） */

/** 設定の領域と管理の権限を開く操作（設定画面のページ、保存のボタン、画面の検索は、この操作の可否で開く） */
export const OPEN_AREA_OPERATIONS = screens.open_area_operations;

/** 開ける領域（設定の領域か管理の権限 manage:<チェック>） */
export type ScreenOpenArea = keyof typeof OPEN_AREA_OPERATIONS;

/** 操作の履歴を開く操作 */
export const HISTORY_PAGE_OPERATION = screens.history_page_operation;

/** 設定のデータのページで扱う操作（どれか1つで開く） */
export const DATA_OPERATIONS = screens.data_operations;

/**
 * 画面を開ける権限
 * - 領域（配列はどれか1つ）、operation は can で開く操作（配列はどれか1つ）
 * - member は場所（プロジェクト、組織、本人）を開ける人のすべて。対象ごとの判定は画面が行う
 * - null は節の名前だけを持つ見出し（子のどれかを開けるときに出す）
 */
export type ScreenOpen = ScreenOpenArea | readonly ScreenOpenArea[] | Readonly<{ operation: string | readonly string[] }> | 'member' | null;

/** 画面の持ち主の区画 */
type ScreenSurface = 'workspace' | 'settings' | 'console';

/** 画面の名前（catalog はカタログの screens の目録のキーの行、console はコンソールの辞書のキー） */
export type ScreenLabel = 'catalog' | Readonly<{ dictionary: 'console'; key: string }>;

/** コアの画面（path は URI Template（RFC 6570）、label の null は名前が開いた対象の名前の画面、tasks は `<スキルの ID>:<作業の名前>`） */
export type CoreScreen = Readonly<{ key: `${ScreenSurface}:${string}`; path: string; label: ScreenLabel | null; open: ScreenOpen; parent?: string; tasks?: readonly string[] }>;

type ScreenRow = (typeof screens.screens)[number];

const isScreenKey = (key: string): key is CoreScreen['key'] => /^(workspace|settings|console):./.test(key);
const isOpenArea = (area: string): area is ScreenOpenArea => Object.hasOwn(OPEN_AREA_OPERATIONS, area);

function openAreaOf(area: string): ScreenOpenArea {
  if (!isOpenArea(area)) throw new Error(`screen_open_area_unknown: ${area}`);
  return area;
}

function openOf(open: ScreenRow['open']): ScreenOpen {
  if (open === null || open === 'member') return open;
  if (typeof open === 'string') return openAreaOf(open);
  if (Array.isArray(open)) return open.map(openAreaOf);
  return { operation: open.operation };
}

function labelOf(label: ScreenRow['label']): ScreenLabel | null {
  if (label === null || label === 'catalog') return label;
  if (typeof label === 'object' && label.dictionary === 'console') return { dictionary: 'console', key: label.key };
  throw new Error(`screen_label_unknown: ${JSON.stringify(label)}`);
}

function screenOf(row: ScreenRow): CoreScreen {
  if (!isScreenKey(row.key)) throw new Error(`screen_key_unknown: ${row.key}`);
  return { key: row.key, path: row.path, label: labelOf(row.label), open: openOf(row.open), ...('parent' in row && { parent: row.parent }), ...('tasks' in row && { tasks: row.tasks }) };
}

/** コアの画面の目録（ワークスペースの業務の画面、設定の区画、コンソール） */
export const CORE_SCREENS: readonly CoreScreen[] = screens.screens.map(screenOf);

/** 設定の区画のページ（メニューの順。ワークスペースの起動の塊が読むので、ほかの区画の行と分ける） */
export const SETTINGS_SCREENS: readonly CoreScreen[] = CORE_SCREENS.filter((s) => s.key.startsWith('settings:'));

/** コアの画面の経路（キーが目録にない画面は例外） */
export function corePathOf(key: CoreScreen['key']): string {
  const screen = CORE_SCREENS.find((s) => s.key === key);
  if (!screen) throw new Error(`screen_unknown: ${key}`);
  return screen.path;
}

/** 画面に結び付ける作業の元（コアの画面はキー。アプリの画面はマニフェストの ui の tasks と、書かないときの同梱のスキルの作業） */
export type ScreenTaskSource = Readonly<{ screen: string }> | Readonly<{ app: Readonly<{ tasks?: readonly string[] }>; bundled: readonly string[] }>;

/**
 * 画面に結び付けた作業のうち、対象で使えるもの（結び付けの順）
 * usable は対象で使える作業（ref は `<スキルの表記>:<作業の名前>`。作業を持たないスキルは表記だけ）
 */
export function screenTasksOf<T extends Readonly<{ ref: string }>>(source: ScreenTaskSource, usable: readonly T[]): T[] {
  const refs = 'screen' in source ? (CORE_SCREENS.find((s) => s.key === source.screen)?.tasks ?? []) : (source.app.tasks ?? source.bundled);
  return refs.flatMap((ref) => usable.filter((u) => u.ref === ref));
}

/** 名前のカタログの区画 */
const named = (table: Readonly<Record<string, string>>, key: string): string | null => (Object.hasOwn(table, key) ? table[key]! : null);

/**
 * 画面の名前のカタログの名前（コンソールの画面と、名前が開いた対象の名前の画面は null）
 * tab は設定の節のタブの名前（ページの名前と違うタブだけ別の名前）を優先する
 */
export function screenNameOf(screen: CoreScreen, tab = false): string | null {
  if (screen.label !== 'catalog') return null;
  return (tab ? named(ja.screenTabs, screen.key) : null) ?? named(ja.screens, screen.key);
}

/** 画面を開けるか（can は操作の ID ごとの可否。節の名前だけの見出しは開けない） */
export function screenOpensWith(open: ScreenOpen, can: (operation: string) => boolean): boolean {
  if (open === null) return false;
  if (open === 'member') return true;
  if (typeof open === 'string') return can(OPEN_AREA_OPERATIONS[open]);
  if ('operation' in open) return [open.operation].flat().some(can);
  return open.some((area) => can(OPEN_AREA_OPERATIONS[area]));
}
