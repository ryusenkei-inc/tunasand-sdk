import type { ManageCheck, SettingsArea } from '../gen/workspace/types.gen.ts';

/* 権限の対象の ID の形と、ワークスペースが読む URL の形（本体の同じ名前の値と同じ。照合は本体の試験。領域とチェックは文書の SettingsArea と ManageCheck） */

/** 権限の表での設定の領域の id */
export const settingsTarget = <A extends SettingsArea>(area: A): `settings:${A}` => `settings:${area}`;

/** 権限の表の対象が設定の領域か */
export const isSettingsTarget = (id: string): boolean => id.startsWith('settings:');

/** 権限の表での管理の権限の id */
export const manageTarget = <C extends ManageCheck>(check: C): `manage:${C}` => `manage:${check}`;

/** 権限の表の対象が管理の権限か */
export const isManageTarget = (id: string): boolean => id.startsWith('manage:');

/** アプリの画面のホスト名の先頭のラベルのインストール済みアプリ（形が違えば null。ID の形は呼ぶ側が確かめる） */
export function appScreenHostOf(label: string): Readonly<{ installation: string }> | null {
  if (!label.endsWith('--ui')) return null;
  const installation = label.slice(0, -'--ui'.length);
  return /^[a-z0-9]+$/.test(installation) ? { installation } : null;
}

/** ホスティングする画面の行の URL の、画面のコードの中の画面の名前（`<スロット>:<key>`。行の URL でなければ null） */
export function hostedScreenIdOfUrl(url: string): string | null {
  const [, slot, key] = new URL(url).pathname.split('/');
  return slot && key ? `${decodeURIComponent(slot)}:${decodeURIComponent(key)}` : null;
}

/** 通知のメールのリンクに付ける目印のクエリ（目印つきで開かれたら、通知を開いた扱いにして目印を消す） */
const NOTICE_LINK_QUERY = { name: 'from', value: 'notice' } as const;

/** 目印のクエリつきで開かれたか、と目印を除いた URL（目印がなければ null） */
export function noticeLinkOpened(url: string): string | null {
  const link = new URL(url);
  if (link.searchParams.get(NOTICE_LINK_QUERY.name) !== NOTICE_LINK_QUERY.value) return null;
  link.searchParams.delete(NOTICE_LINK_QUERY.name);
  return link.toString();
}
