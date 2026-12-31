import type { CodeOperations } from '../code.ts';
import type { ChannelMode } from '../ports.ts';
import type { AppPublisherSecrets, AppServer } from './declarations.ts';

/* アプリの単位の呼び出し（コアの契約の appCalls.ts と同じ形）
   - コアはプロジェクトの文脈の外で、アプリの今のバージョンのコードを種類 request の publisher で呼ぶ
   - dispatch は inboundDispatch（要求は受けた本文とヘッダー、答えは { dispatched }）、external_key は externalKeyCheck（本文は { external_key, mode }、答えは { verified }。確認のない種類は null）
   - 持ち主の秘密値の口は操作 publisher.verify_hmac（本文は base64）と publisher.egress（GET だけ）で組む */

/** 持ち主の秘密値の口の操作の名前 */
export const PUBLISHER_OPERATIONS = { verifyHmac: 'publisher.verify_hmac', egress: 'publisher.egress' } as const;

/** コアが呼ぶアプリの単位の呼び出し（kind は種類、name は inbound の名前かチャネルの種類） */
export type AppCall = Readonly<{ kind: 'dispatch' | 'external_key'; name: string }>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** バイト列の base64 */
function base64Of(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** 持ち主の秘密値の口（渡された操作で組む） */
export function publisherSecretsOf(operations: CodeOperations): AppPublisherSecrets {
  return {
    verifyHmac: async (key, { body, ...check }, mode) => {
      const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
      const answer = await operations.call(PUBLISHER_OPERATIONS.verifyHmac, { key, mode, check: { ...check, body: base64Of(bytes) } });
      return isRecord(answer) && answer.verified === true;
    },
    egress: async (mode, input, init) => {
      const request = new Request(input, init);
      if (request.method !== 'GET') throw new Error('publisher_egress_method');
      const headers: [string, string][] = [];
      request.headers.forEach((value, name) => headers.push([name, value]));
      return operations.open(PUBLISHER_OPERATIONS.egress, { mode, url: request.url, headers });
    },
  };
}

const isMode = (v: unknown): v is ChannelMode => v === 'live' || v === 'sandbox';

/** アプリの単位の呼び出しの応答（定義のない名前は例外） */
export async function appCallResponse(server: Pick<AppServer, 'inboundDispatch' | 'externalKeyCheck'>, call: AppCall, request: Request, operations: CodeOperations): Promise<Response> {
  const publisher = publisherSecretsOf(operations);
  if (call.kind === 'dispatch') {
    const dispatch = server.inboundDispatch && Object.hasOwn(server.inboundDispatch, call.name) ? server.inboundDispatch[call.name] : undefined;
    if (!dispatch) throw new Error('code_route_unknown');
    const dispatched = await dispatch({ body: new Uint8Array(await request.arrayBuffer()), headers: request.headers }, publisher);
    return Response.json({ dispatched });
  }
  const check = server.externalKeyCheck && Object.hasOwn(server.externalKeyCheck, call.name) ? server.externalKeyCheck[call.name] : undefined;
  if (!check) return Response.json({ verified: null });
  const input: unknown = await request.json();
  if (!isRecord(input) || typeof input.external_key !== 'string' || !isMode(input.mode)) throw new Error('app_call_body_invalid');
  return Response.json({ verified: await check(input.external_key, input.mode, publisher) });
}
