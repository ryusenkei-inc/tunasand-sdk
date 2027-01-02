import type { CodeInbound } from '../../gen/app/types.gen.ts';
import { AppInboundEventShape, AppInboundMailShape, AppInboundReceiptShape } from '../../gen/app/shapes.gen.ts';
import { isRecord } from '../../internal/guards.ts';
import type { Immutable } from '../../internal/immutable.ts';
import { shapedOf } from '../../internal/shape.ts';
import type { AppScope, AppServerParts } from './declarations.ts';

/* 受信の部品の呼び出し（コアの契約の appInboundCall.ts と同じ形）
   - コアはチャネルのプロジェクトのインストールのコードを種類 request の inbound で呼ぶ。scope はインストール
   - accept は受けた本文とヘッダーのまま、答えは AppInboundAccepted。process は本文が { event, receipt }、答えは { outcome }（なしは null）
   - mail は本文が AppInboundMail で inboundMail を呼び、答えは204
   - accept と process の中の書き込みの口は、コアが writes_refused で拒む */

const callUnexpected = (): Error => new Error('code_call_unexpected');

/** 受信の部品の呼び出しの応答（定義のない名前と部品は例外） */
export async function inboundCallResponse(parts: AppServerParts, call: Immutable<CodeInbound>, request: Request, scope: AppScope): Promise<Response> {
  if (call.step === 'mail') {
    if (!parts.inboundMail) throw new Error('code_route_unknown');
    await parts.inboundMail(scope, shapedOf(AppInboundMailShape, await request.json(), callUnexpected));
    return new Response(null, { status: 204 });
  }
  const handler = parts.inbound && Object.hasOwn(parts.inbound, call.name) ? parts.inbound[call.name] : undefined;
  if (!handler) throw new Error('code_route_unknown');
  if (call.step === 'accept') return Response.json(await handler.accept(scope, { channelId: call.channel_id, body: new Uint8Array(await request.arrayBuffer()), headers: request.headers }));
  const body = await request.json();
  if (!isRecord(body)) throw callUnexpected();
  const event = shapedOf(AppInboundEventShape, body.event, callUnexpected);
  const receipt = shapedOf(AppInboundReceiptShape, body.receipt, callUnexpected);
  return Response.json({ outcome: (await handler.process(scope, event, receipt)) ?? null });
}
