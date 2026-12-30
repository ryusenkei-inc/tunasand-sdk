/* 公開の SDK のエントリポイント i18n: アプリが自分の文言の表を持ち、キーで取り出す関数
   文言の表: labels/<言語>.ts に as const の入れ子のオブジェクト、値は ICU MessageFormat の文字列
   - ja が基準、ほかの言語は `Catalog<typeof ja>`
   取り出し: `createTranslator({ ja })` の戻り値をキーと差し込みの値で呼ぶ（無いキーと差し込みの不足は型の誤り）。表を持たない1つの文言（カタログの文）は `formatMessage(文言, 差し込み)`
   言語: chooseLocale（今は ja だけ）
   API のエラーと検査の問題: 応答の detail と issues の message は英語の文（サーバーが付ける）。画面の文はアプリがコードをキーにした自分の表で引く */
export { createTranslator, formatMessage, LOCALES } from './i18n/index.ts';
export type { MessageKey, ParamValue } from './i18n/index.ts';
export { type Problem } from './i18n/problems.ts';
