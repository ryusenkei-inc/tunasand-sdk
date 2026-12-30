/* 公開の SDK のエントリポイント catalog: Tunasand の人に見せる名前と文言のカタログ（本体が書き出す。言語ごとに1つの JSON、値は ICU MessageFormat）
   - operations: 操作の ID（文書の operationId と、誤りの params の operation）の名前
   - audit: 操作の履歴の文言（target に対象の表示名を差し込む。差し込みは i18n の formatMessage）
   - skills と tasks: Tunasand のスキルと作業の名前（キーはスキルの ID と作業の参照）
   - operatorRoutes: 運営者の API の経路の名前
   - settingsAreas、manageChecks: 権限の対象の設定の領域と管理の権限
   - events、activityEvents: イベントの種類（activityEvents は label にアクティビティの表示名を差し込む）。webhookEvents、webhookActions: Webhook の購読と送信の記録
   - surfaces、screens、screenTabs: 画面の区画、画面（キーは画面の目録のキー）、設定の節のタブ（ページの名前と違うものだけ）
   - noticeKinds: 通知の種類。approvalKinds、approvalStates、revokeTargets: 申請と一括の取り消し。functionHooks: 外部関数の時点
   - errors: API のエラーの文（対象の表示名 targets、コードの文 codes、状態の理由の文 states、対象ごとの文 own と no_link、見出し titles）。problems: 検査の問題の文（キーは問題のコード）。audiences: 項目の公開の範囲
   エラーと問題の画面の文: errorLabel、errorTitle、issueLabel、problemLabel（本体と同じ文） */
import ja from '@tunasand/openapi/catalog/ja.json' with { type: 'json' };

export { type ErrorCode, errorLabel, errorTitle, issueLabel, mergeMessages, problemLabel, RETRYABLE_ERRORS, type TargetMessages } from './catalog/errors.ts';

/** 言語ごとのカタログ（ja が基準） */
export const CATALOGS = { ja } as const;

/** 名前空間 tasks のキー（スキルの ID と作業の名前。本体の契約の同じ名前の関数と同じ） */
export const skillTaskRefOf = (skillId: string, task: string): `${string}:${string}` => `${skillId}:${task}`;

export type TunasandCatalog = (typeof CATALOGS)['ja'];

/** ID で文を引く名前空間（errors は形のある表で、errorLabel と errorTitle が読む） */
export type CatalogNamespace = Exclude<keyof TunasandCatalog, 'errors'>;

/** カタログの名前空間の ID の文（なければ null） */
export function catalogText(catalog: TunasandCatalog, namespace: CatalogNamespace, id: string): string | null {
  const table: Readonly<Record<string, string>> = catalog[namespace];
  return Object.hasOwn(table, id) ? table[id]! : null;
}
