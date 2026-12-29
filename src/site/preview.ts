import { SECRET_TOKEN_PREFIXES } from '../internal/wire.ts';

/* 公開の SDK のエントリポイント site/preview: サーバーからのプレビューの転送の受け口
  サーバーは転送ごとに読む版の選択のチケット（tns_pt_、期限は短い）を Authorization: Bearer に付ける
   サイトはチケットを配信 API の Bearer にして perspective=latest で読み、配信 API が受け付けたときだけ届いた書きかけの値を描く
   （チケットの署名はサイトでは照合できない。配信 API の401は偽の転送） */

/** サーバーの転送のチケット（Authorization: Bearer がチケットの形でなければ null。照合は配信 API） */
export function perspectiveTicketOf(request: Request): string | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  return bearer?.startsWith(SECRET_TOKEN_PREFIXES.perspectiveTicket) ? bearer : null;
}
