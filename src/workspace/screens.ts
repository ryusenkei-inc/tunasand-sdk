import ja from '@tunasand/openapi/catalog/ja.json' with { type: 'json' };

/* 画面の目録（キーは画面のキー）
   - コアの画面: キー、経路、名前（ワークスペースと設定はカタログの screens、コンソールはコンソールの辞書）、開ける権限、親（設定の区画の節のタブ）、結び付ける作業
   - 本体（検索のメニュー）とワークスペースとコンソールの画面が、この1つの表を読む
   - 設定の区画のページの並びと開ける領域は、この表の settings の行（ワークスペースの settingsPages.ts が読む）
   - アプリの画面は、マニフェストの ui の tasks（書かない画面は同梱のスキルの作業）
   - 画面と作業の結び付きは screenTasksOf だけで読む（AI の画面の「この画面」と検索のメニュー） */

/** 設定の領域と管理の権限を開く操作（設定画面のページ、保存のボタン、画面の検索は、この操作の可否で開く） */
export const OPEN_AREA_OPERATIONS = {
  general: 'generalSettings.update',
  content: 'screenSettings.update',
  apps: 'installation.list',
  integrations: 'webhook.list',
  data: 'config.get',
  end_users: 'endUser.settings',
  kpi: 'indicatorSettings.get',
  'manage:schema': 'schema.update',
  'manage:sandboxes': 'sandbox.create',
  'manage:request_production': 'approval.create',
  'manage:graphql_documents': 'graphqlDocument.list',
  'manage:api_keys': 'apiKey.list',
  'manage:secrets': 'installationSecret.update',
  'manage:memberships': 'account.list',
  'manage:deployments': 'site.list',
  'manage:activations': 'site.setVersionCode',
} as const satisfies Readonly<Record<string, string>>;

/** 開ける領域（設定の領域か管理の権限 manage:<チェック>。本体の契約の試験が設定の領域と管理の権限のチェックとの一致を確かめる） */
export type ScreenOpenArea = keyof typeof OPEN_AREA_OPERATIONS;

/** 作業の参照（`<スキルの ID>:<作業の名前>`） */
type SkillTaskRef = `${string}:${string}`;

/** 画面が結び付けるコアのスキルの ID（正は本体の contract の aiSkills.json。本体の契約の試験が一致を確かめる） */
const SKILL = { data: '2d49e986-f6ef-41cd-a5f6-7f8a170b756b', media: 'ea4aa31f-8946-4997-abaf-d847e8f7a776', organization: '91d6e759-e901-4394-9963-e54401a4be2c' } as const;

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

/** コアの画面（path の `:<名前>` は経路の値、label の null は名前が開いた対象の名前の画面） */
export type CoreScreen = Readonly<{ key: `${ScreenSurface}:${string}`; path: string; label: ScreenLabel | null; open: ScreenOpen; parent?: string; tasks?: readonly SkillTaskRef[] }>;

/** 操作の履歴を開く操作 */
export const HISTORY_PAGE_OPERATION = 'history.events';

/** 設定のデータのページで扱う操作（どれか1つで開く） */
export const DATA_OPERATIONS = { exports: 'export.list', imports: 'import.list', trash: 'trash.list' } as const satisfies Readonly<Record<string, string>>;

const settings = (key: string, open: ScreenOpen, extra: Readonly<{ parent?: string; tasks?: readonly SkillTaskRef[] }> = {}): CoreScreen => ({ key: `settings:${key}`, path: `/settings/${key}`, label: 'catalog', open, ...extra });

/** 設定の区画のページ（メニューの順。ワークスペースの起動の塊が読むので、ほかの区画の行と分ける） */
export const SETTINGS_SCREENS: readonly CoreScreen[] = [
  settings('general', 'general'),
  settings('users', 'manage:memberships'),
  settings('sandboxes', ['manage:sandboxes', 'manage:request_production']),
  settings('approvals', { operation: 'approval.list' }),
  settings('apps', 'apps'),
  settings('find-apps', 'apps', { parent: 'apps' }),
  settings('skills', 'apps', { parent: 'apps' }),
  settings('api', null),
  settings('api-keys', ['integrations', 'manage:api_keys'], { parent: 'api' }),
  settings('delivery', 'integrations', { parent: 'api' }),
  settings('signing-keys', 'integrations', { parent: 'api' }),
  settings('mcp', ['integrations', 'manage:api_keys'], { parent: 'api' }),
  settings('integrations', 'integrations'),
  settings('webhooks', 'integrations', { parent: 'integrations' }),
  settings('custom-checks', 'integrations', { parent: 'integrations' }),
  settings('connections', 'integrations', { parent: 'integrations' }),
  settings('secrets', 'integrations', { parent: 'integrations' }),
  settings('menu', 'content'),
  settings('collections', ['content', 'manage:schema']),
  settings('views', 'content'),
  settings('labels', 'general'),
  settings('end-users', 'end_users'),
  settings('activities', 'end_users', { parent: 'end-users' }),
  settings('kpi', 'kpi'),
  settings('indicators', 'kpi', { parent: 'kpi' }),
  settings('data', { operation: Object.values(DATA_OPERATIONS) }, { tasks: [`${SKILL.data}:import-csv`] }),
  settings('history', { operation: HISTORY_PAGE_OPERATION }),
];

const workspace = (key: string, path: string, named: boolean, open: ScreenOpen, tasks?: readonly SkillTaskRef[]): CoreScreen => ({ key: `workspace:${key}`, path, label: named ? 'catalog' : null, open, ...(tasks && { tasks }) });

/** ワークスペースの業務の画面 */
const WORKSPACE_SCREENS: readonly CoreScreen[] = [
  workspace('dashboard', '/dashboard', true, 'member'),
  workspace('analysis', '/analysis/kpi', true, { operation: 'kpiReport.get' }),
  workspace('files', '/files', true, 'member', [`${SKILL.media}:transcribe-audio`]),
  workspace('collections', '/collections/:slug/records', false, 'member', [`${SKILL.data}:import-csv`, `${SKILL.media}:generate-image`]),
  workspace('views', '/views/:id', false, 'member'),
  workspace('singletons', '/singletons/:slug', false, 'member'),
  workspace('account', '/account', true, 'member'),
  workspace('requests', '/requests', true, 'member'),
  workspace('end-users', '/end-users', true, { operation: 'endUser.query' }, [`${SKILL.data}:find-people`]),
  workspace('segments', '/segments', true, { operation: 'segment.list' }, [`${SKILL.data}:find-people`]),
  workspace('embeds', '/embeds/:id', false, { operation: 'embed.adminList' }),
  workspace('history', '/history', true, { operation: HISTORY_PAGE_OPERATION }),
  workspace('imports', '/imports/new', false, { operation: 'import.create' }, [`${SKILL.data}:import-csv`]),
  workspace('channels', '/channels', true, { operation: 'channel.list' }),
];

const consoleScreen = (key: string, path: string, label: string, tasks?: readonly SkillTaskRef[]): CoreScreen => ({ key: `console:${key}`, path, label: { dictionary: 'console', key: label }, open: 'member', ...(tasks && { tasks }) });

/** コンソールの画面（開けるのは組織のメンバーか本人。オーナーだけの操作は画面の中で判定する） */
const CONSOLE_SCREENS: readonly CoreScreen[] = [
  consoleScreen('home', '/', 'console.homeTitle', [`${SKILL.organization}:list-projects`]),
  consoleScreen('organization', '/@:org', 'console.projects', [`${SKILL.organization}:list-projects`, `${SKILL.organization}:create-project`]),
  consoleScreen('members', '/@:org/members', 'console.members', [`${SKILL.organization}:invite-member`]),
  consoleScreen('extensions', '/@:org/extensions', 'console.extensions'),
  consoleScreen('develop', '/@:org/develop', 'console.develop'),
  consoleScreen('usage', '/@:org/usage', 'console.usage', [`${SKILL.organization}:usage-report`]),
  consoleScreen('audit', '/@:org/audit', 'console.audit'),
  consoleScreen('settings', '/@:org/settings', 'console.settings'),
  consoleScreen('billing', '/@:org/billing', 'console.billing'),
  consoleScreen('project', '/@:org/@:project', 'console.projectOverview'),
  consoleScreen('account', '/account', 'profile.title'),
];

/** コアの画面の目録（ワークスペースの業務の画面、設定の区画、コンソール） */
export const CORE_SCREENS: readonly CoreScreen[] = [...WORKSPACE_SCREENS, ...SETTINGS_SCREENS, ...CONSOLE_SCREENS];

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
