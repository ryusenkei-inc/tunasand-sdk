/* 公開の SDK のエントリポイント site/forms: 配信 API のフォームの受付（/forms/<コレクション>）の定義の取得と送信
   定義: GET の本文（web/form の fields、項目の名前 labels、選択肢 choices、ボット対策 bot_challenge）
   送信: 項目の値と、ボット対策のトークン bot_token（検証が要るフォーム）、本人の ID トークン id_token（送信者が end_user のフォーム）
   - 業務の失敗（4xx）は線の上のコードのまま値で返し、5xx は DeliveryError
   ボット対策: 匿名の送信を受けるフォームは既定で検証が必須。サイトはページにウィジェットを置き、出たトークンを送信に付ける
   - ウィジェットの種類とサイトの鍵は定義の bot_challenge から読む（サイトに鍵を持たない）。シークレットの鍵は Tunasand が持つ
   - サイトのサーバーが中継する場合: formSubmissionHandler（web/form の submissionHandler に Tunasand の届け先を付けた受け取りの処理）
     Tunasand の業務の失敗（bot_challenge_failed など）は、Tunasand の応答と同じ状態とコードで返す
     （submissionHandler だけでは一律に502の unavailable）
   - 届け先を組み合わせる場合: botTokenOf で受け取った本文からトークンを読み、formDestination（web/form の届け先）に渡す */
import type { Form } from '@ryusenkei/web/form';
import { type Destination, submissionHandler, type SubmissionHandlerOptions } from '@ryusenkei/web/form/server';
import { FORM_BOT_TOKEN_FIELD, type FormBotChallenge } from '../internal/wire.ts';
import type { Issue } from '../app/server/types.ts';
import { type Delivery, DeliveryError } from '../delivery/client.ts';
import { hostedDelivery } from '../delivery/hosted.ts';

export { FORM_BOT_TOKEN_FIELD, type FormBotChallenge } from '../internal/wire.ts';
export type { Issue } from '../app/server/types.ts';

/** 配信 API の GET /forms/<コレクション> の本文 */
export type FormDocument = Readonly<{
  form: string;
  label: string;
  fields: Form['fields'];
  labels: Readonly<Record<string, string>>;
  choices: Readonly<Record<string, Readonly<Record<string, string>>>>;
  bot_challenge: FormBotChallenge | null;
}>;

/**
 * ボット対策のウィジェットの種類ごとの、ページに読み込むスクリプトと、CSP で許可する送り元
 * - ウィジェットの要素には、トークンを送る本文の項目の名前（bot_challenge.token_field）を指定する（Turnstile は data-response-field-name）
 */
export const BOT_CHALLENGE_WIDGETS = {
  turnstile: {
    script: 'https://challenges.cloudflare.com/turnstile/v0/api.js',
    csp: { 'script-src': ['https://challenges.cloudflare.com'], 'frame-src': ['https://challenges.cloudflare.com'] },
  },
} as const satisfies Record<FormBotChallenge['provider'], Readonly<{ script: string; csp: Readonly<Record<string, readonly string[]>> }>>;

/** Turnstile のウィジェットが既定で使う本文の項目（data-response-field-name を指定しないとき） */
const TURNSTILE_DEFAULT_FIELD = 'cf-turnstile-response';

/** 送信の指定（botToken はボット対策のトークン、idToken は本人の ID トークン、version は設問のバージョン） */
export type FormSubmitOptions = Readonly<{ botToken?: string; idToken?: string; version?: string }>;

/** 送信の結果（受け付けは作ったレコードの id。業務の失敗は error のコードと応答の状態 status、invalid_input は issues つき） */
export type FormSubmitCall = Readonly<{ ok: true; value: Readonly<{ id: string }> }> | Readonly<{ ok: false; error: string; status: number; issues?: readonly Issue[]; requestId?: string }>;

const pathOf = (collection: string) => `/forms/${encodeURIComponent(collection)}`;

const failureOf = (text: string): Readonly<{ code?: unknown; issues?: readonly Issue[]; request_id?: unknown }> => {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as ReturnType<typeof failureOf>) : {};
  } catch {
    return {};
  }
};

/** フォームの受付の呼び出し（delivery は配信 API への接続、外のサイトは submit の権限の鍵を付けた fetch） */
export function createFormsClient(delivery: Delivery = hostedDelivery()) {
  return {
    /** フォームの定義（定義のないコレクションと権限のない鍵は DeliveryError） */
    definition: async (collection: string): Promise<FormDocument> => {
      const res = await delivery(pathOf(collection));
      if (!res.ok) throw new DeliveryError(pathOf(collection), res.status, await res.text());
      return (await res.json()) as FormDocument;
    },
    /** 送信（値は項目の key ごと、複数選択は配列） */
    submit: async (collection: string, values: Readonly<Record<string, string | readonly string[]>>, { botToken, idToken, version }: FormSubmitOptions = {}): Promise<FormSubmitCall> => {
      const path = `${pathOf(collection)}${version ? `?version=${encodeURIComponent(version)}` : ''}`;
      const body = { ...values, ...(botToken !== undefined && { [FORM_BOT_TOKEN_FIELD]: botToken }), ...(idToken !== undefined && { id_token: idToken }) };
      const res = await delivery(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const text = await res.text();
      if (res.ok) return { ok: true, value: { id: String((failureOf(text) as { id?: unknown }).id ?? '') } };
      if (res.status >= 500) throw new DeliveryError(path, res.status, text);
      const failure = failureOf(text);
      return { ok: false, error: typeof failure.code === 'string' ? failure.code : `status_${res.status}`, status: res.status, ...(failure.issues && { issues: failure.issues }), ...(typeof failure.request_id === 'string' && { requestId: failure.request_id }) };
    },
  };
}

/** フォームの受付の呼び出し */
export type FormsClient = ReturnType<typeof createFormsClient>;

/**
 * 受け取った送信の本文から、ボット対策のトークン（bot_token、なければ Turnstile の既定の項目）
 * - 本文は JSON かフォーム。読めない本文とトークンのない本文は undefined。元のリクエストの本文は読まない（複製を読む）
 */
export async function botTokenOf(request: Request): Promise<string | undefined> {
  const copy = request.clone();
  const type = copy.headers.get('content-type') ?? '';
  const body: unknown = type.includes('json') ? await copy.json().catch(() => null) : await copy.formData().catch(() => null);
  const read = (name: string): unknown => (body instanceof FormData ? body.get(name) : body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined);
  const token = read(FORM_BOT_TOKEN_FIELD) ?? read(TURNSTILE_DEFAULT_FIELD);
  return typeof token === 'string' && token !== '' ? token : undefined;
}

/** 届け先の指定（botToken は botTokenOf で読んだトークン、name は届け先の名前で既定は tunasand） */
export type FormDestinationOptions = FormSubmitOptions & Readonly<{ client?: FormsClient; name?: string }>;

/**
 * Tunasand のフォームの受付への届け先（@ryusenkei/web/form/server の submissionHandler の destinations）
 * - 成功の値は作ったレコードの id（acceptedId で応答に入れられる）、業務の失敗は Tunasand のエラーのコード
 */
export function formDestination(collection: string, { client = createFormsClient(), name = 'tunasand', ...options }: FormDestinationOptions = {}): Destination {
  return {
    name,
    deliver: async (submission) => {
      const sent = await submitSubmission(client, collection, submission, options);
      return sent.ok ? { ok: true, value: sent.value.id } : { ok: false, error: sent.error };
    },
  };
}

/** 受け取った送信の値を Tunasand に送る（未入力の項目は送らない） */
const submitSubmission = (client: FormsClient, collection: string, submission: Parameters<Destination['deliver']>[0], options: FormSubmitOptions): Promise<FormSubmitCall> => {
  const values = Object.fromEntries(Object.entries(submission.values).filter((entry): entry is [string, string | readonly string[]] => entry[1] !== undefined));
  return client.submit(collection, values, options);
};

/** 受け取りの処理の指定（submissionHandler の指定。destinations は Tunasand のほかの届け先、botToken は省略すると受け取った本文から読む） */
export type FormSubmissionHandlerOptions = Omit<SubmissionHandlerOptions, 'destinations' | 'acceptedId'> & FormDestinationOptions & Readonly<{ destinations?: readonly Destination[] }>;

/**
 * Tunasand のフォームの受付に中継する受け取りの処理（web/form の submissionHandler に formDestination を付ける）
 * - 受け付けの応答の id は作ったレコードの id
 * - 届け先がすべて失敗し、Tunasand の失敗が業務の失敗（4xx）の場合は、Tunasand の応答と同じ状態とコードで返す（例: 403の bot_challenge_failed）
 */
export function formSubmissionHandler(collection: string, { destinations = [], client = createFormsClient(), name = 'tunasand', botToken, idToken, version, ...options }: FormSubmissionHandlerOptions) {
  return async (request: Request, ctx?: Parameters<ReturnType<typeof submissionHandler>>[1]): Promise<Response> => {
    // submissionHandler が本文を読む前に、トークンを読む
    const token = botToken ?? (await botTokenOf(request));
    let failure: Readonly<{ error: string; status: number }> | undefined;
    const tunasand: Destination = {
      name,
      deliver: async (submission) => {
        const sent = await submitSubmission(client, collection, submission, { ...(token !== undefined && { botToken: token }), ...(idToken !== undefined && { idToken }), ...(version !== undefined && { version }) });
        if (sent.ok) return { ok: true, value: sent.value.id };
        failure = sent;
        return { ok: false, error: sent.error };
      },
    };
    const res = await submissionHandler({ ...options, destinations: [tunasand, ...destinations], acceptedId: (results) => (results[name]?.ok ? String(results[name].value) : null) })(request, ctx);
    if (res.status !== 502 || !failure || failure.status < 400 || failure.status >= 500) return res;
    const { requestId } = (await res.json().catch(() => ({}))) as { requestId?: unknown };
    return new Response(JSON.stringify({ ok: false, error: failure.error, ...(typeof requestId === 'string' && { requestId }) }), { status: failure.status, headers: res.headers });
  };
}
