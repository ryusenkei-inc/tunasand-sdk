/* 公開の SDK のエントリポイント app/ports: 口を提供するアプリと使うアプリの、口の中身の約束
   決済、メッセージ、メール、メディア（画像の生成、音声、文字起こし）、カレンダー、検索、ホスティング、チャネル、接続、表示名の要求と応答の型、上限、判定
   - 型は本体が書き出す文書 openapi/app.json から生成する。中身に Blob、Uint8Array、関数を持つ型と、定数と判定はこの入口のソースで書く
   - 手数料の率と額、本体の規則の計算は持たない（コアが要求と応答の値で渡す）
   口の ID は入口 app/server */

export type * from './ports/types.ts';
export * from './ports/calendar.ts';
export * from './ports/channels.ts';
export * from './ports/files.ts';
export * from './ports/hosting.ts';
export * from './ports/mail.ts';
export * from './ports/media.ts';
export * from './ports/messages.ts';
export * from './ports/payments.ts';
