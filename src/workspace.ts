import { END_USERS_KEY_TARGET } from './api/values.ts';
import screens from '@tunasand/spec/definitions/screens.json' with { type: 'json' };
import { corePathOf } from './workspace/screens.ts';

export {
  CORE_SCREENS,
  type CoreScreen,
  DATA_OPERATIONS,
  HISTORY_PAGE_OPERATION,
  OPEN_AREA_OPERATIONS,
  type ScreenLabel,
  type ScreenOpen,
  type ScreenOpenArea,
  type ScreenTaskSource,
  screenNameOf,
  screenOpensWith,
  screenTasksOf,
  SETTINGS_SCREENS,
} from './workspace/screens.ts';
export { CONFIRM_WEIGHTS, type ConfirmWeight, type Invocation, type OperationEffect, weightOf } from './workspace/confirm.ts';
export { appScreenHostOf, hostedScreenIdOfUrl, isManageTarget, isSettingsTarget, manageTarget, noticeLinkOpened, settingsTarget } from './workspace/targets.ts';

/* 公開の SDK のエントリポイント workspace: 画面の目録と画面と作業の結び付き（workspace/screens.ts）と、ワークスペースの画面のパス（目録の経路と詳細の経路 detail_paths から作る。本体の同じ名前の関数と同じパス。照合は本体の試験）
   ワークスペースのリンクと、サーバーが作るリンク（通知、受信箱、カレンダー、制作の案内の edit_url）が同じパスを指す */

/** レコードを作成と詳細の画面として持つアプリのページ（app はアプリの短い名前、collection はコレクションの id） */
export type WorkspaceRecordPage = Readonly<{ app: string; page: string; collection: string }>;

/** 入れたアプリのうちオンのアプリの、レコードを持つページ（コレクションを結び付けたページ、apps の順） */
export const recordPagesOf = (apps: readonly Readonly<{ name: string; enabled: boolean; pages: readonly Readonly<{ key: string; collection?: string }>[] }>[]): WorkspaceRecordPage[] =>
  apps.flatMap((a) => (a.enabled ? a.pages.flatMap((p) => (p.collection === undefined || p.collection === END_USERS_KEY_TARGET ? [] : [{ app: a.name, page: p.key, collection: p.collection }])) : []));

/** 詳細の画面の経路（文書の definitions/screens.json の detail_paths。URI Template） */
const DETAIL_PATHS = screens.detail_paths;

/** 経路の URI Template（RFC 6570 の {名前} と {?名前,…}）に値を入れる（{名前} の値のない名前は例外、{?…} の値のない名前は省く） */
function expandPath(template: string, values: Readonly<Record<string, string>>): string {
  const valueOf = (name: string): string | undefined => (Object.hasOwn(values, name) ? values[name] : undefined);
  return template.replace(/\{(\??)([a-z_,]+)\}/g, (_, query: string, names: string) => {
    if (query) {
      const pairs = names.split(',').flatMap((name) => {
        const value = valueOf(name);
        return value === undefined ? [] : [`${name}=${encodeURIComponent(value)}`];
      });
      return pairs.length ? `?${pairs.join('&')}` : '';
    }
    const value = valueOf(names);
    if (value === undefined) throw new Error(`path_value_missing: ${names}`);
    return encodeURIComponent(value);
  });
}

/** 一覧、新規、詳細の経路から、recordId（省くと一覧、null は新規）の経路を選ぶ */
const recordPathOf = (paths: Readonly<{ list: string; new: string; detail: string }>, values: Readonly<Record<string, string>>, recordId: string | null | undefined): string =>
  recordId === undefined ? expandPath(paths.list, values) : recordId === null ? expandPath(paths.new, values) : expandPath(paths.detail, { ...values, record: recordId });

/** データのコレクションのパス（/collections/<スラッグ>/records、recordId は UUID、省くと一覧、null は新規） */
export const workspaceDataPath = (collection: Readonly<{ slug: string }>, recordId?: string | null): string =>
  recordPathOf({ list: corePathOf('workspace:collections'), new: DETAIL_PATHS.record_new, detail: DETAIL_PATHS.record }, { slug: collection.slug }, recordId);

/** レコードのパス（コレクションを持つアプリのページがあればその下、なければデータのパス。recordId は UUID、省くと一覧、null は新規） */
export const workspaceRecordPath = (collection: Readonly<{ id: string; slug: string }>, recordId?: string | null, pages: readonly WorkspaceRecordPage[] = []): string => {
  const page = pages.find((p) => p.collection === collection.id);
  return page
    ? recordPathOf({ list: DETAIL_PATHS.app_page, new: DETAIL_PATHS.app_record_new, detail: DETAIL_PATHS.app_record }, { app: page.app, page: page.page }, recordId)
    : workspaceDataPath(collection, recordId);
};

/** チャネルの詳細のパス（kind はチャネルの種類） */
export const workspaceChannelPath = (kind: string, channelId: string): string => expandPath(DETAIL_PATHS.channel, { kind, channel: channelId });

/** ファイルからのインポートのパス（インポートの ID は UUID） */
export const workspaceImportPath = (importId: string, collection: Readonly<{ slug: string }>): string => expandPath(DETAIL_PATHS.import, { import: importId, collection: collection.slug });

/** 申請のパス（設定の承認の一覧の行。申請の ID は UUID） */
export const workspaceApprovalPath = (approvalId: string): string => expandPath(DETAIL_PATHS.approval, { approval: approvalId });

/** アプリのページのパス（/<アプリの短い名前>/<ページ>/<続き>…） */
export const workspacePagePath = (app: string, page: string, ...rest: readonly string[]): string => `${expandPath(DETAIL_PATHS.app_page, { app, page })}${rest.map((s) => `/${encodeURIComponent(s)}`).join('')}`;
