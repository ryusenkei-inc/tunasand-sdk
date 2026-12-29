import type { AppInboundMail } from '../ports.ts';
import type { AppScope, AppServerParts } from './declarations.ts';
import type { AppInboundEvent, AppInboundReceipt } from './types.ts';

/* 受信の部品の呼び出し（コアの契約の appInboundCall.ts と同じ形）
   - コアはチャネルのプロジェクトのインストールのコードを種類 request の inbound で呼ぶ。scope はインストール
   - accept は受けた本文とヘッダーのまま、答えは AppInboundAccepted。process は本文が { event, receipt }、答えは { outcome }（なしは null）
   - mail は本文が AppInboundMail で inboundMail を呼び、答えは204
   - accept と process の中の書き込みの口は、コアが writes_refused で拒む */

/** コアが呼ぶ受信の部品（name は inbound の名前、step は段、channelId は受けたチャネル） */
export type AppInboundCall = Readonly<{ name: string; step: 'accept' | 'process' | 'mail'; channelId: string }>;

/** 受信の部品の呼び出しの応答（定義のない名前と部品は例外） */
export async function inboundCallResponse(parts: AppServerParts, call: AppInboundCall, request: Request, scope: AppScope): Promise<Response> {
  if (call.step === 'mail') {
    if (!parts.inboundMail) throw new Error('code_route_unknown');
    await parts.inboundMail(scope, (await request.json()) as AppInboundMail);
    return new Response(null, { status: 204 });
  }
  const handler = parts.inbound && Object.hasOwn(parts.inbound, call.name) ? parts.inbound[call.name] : undefined;
  if (!handler) throw new Error('code_route_unknown');
  if (call.step === 'accept') return Response.json(await handler.accept(scope, { channelId: call.channelId, body: new Uint8Array(await request.arrayBuffer()), headers: request.headers }));
  const { event, receipt } = (await request.json()) as Readonly<{ event: AppInboundEvent; receipt: AppInboundReceipt }>;
  return Response.json({ outcome: (await handler.process(scope, event, receipt)) ?? null });
}
