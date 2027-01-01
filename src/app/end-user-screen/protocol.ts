import { isEmbedPath } from '../bridge/protocol.ts';
import { isRecord, isText, oneOf } from '../../internal/guards.ts';
import { apiPathOf } from '../../internal/apiPath.ts';
import type { ResolvePaymentNavigationsData } from '../../gen/workspace/types.gen.ts';

/* エンドユーザーの画面の橋渡しの規約: 埋め込みの部品（iframe の中の画面）とローダー（サイトのオリジン）の間のメッセージ
   - 握手: 画面が window.parent へ hello を送り（秘密を含まない）、ローダーは埋め込みの部品のオリジンとその iframe からの hello にだけ、
     MessageChannel のポートを付けた init を返す。nonce の扱いはワークスペースの画面の橋渡し（bridge/protocol.ts）と同じ
   - 以降はポートだけ: 依頼は id つきで、ローダーは同じ id で返事（ok と result か error）。知らせは event
   - 名前の頭 END_USER_SCREEN_NAMESPACE と版 END_USER_SCREEN_VERSION を全メッセージに付ける
   製品の改名: 外に見える名前（メッセージの頭）はこのファイルの END_USER_SCREEN_NAMESPACE の1か所 */

/** メッセージの名前の頭（外に見える識別子） */
export const END_USER_SCREEN_NAMESPACE = 'tunasand.end-user-screen';

/** 規約の版 */
export const END_USER_SCREEN_VERSION = 1;

/** ローダーが開く外のページのスキーム */
export const END_USER_SCREEN_OPEN_PROTOCOLS = ['https:', 'mailto:', 'tel:'] as const;

/** ローダーが作る iframe の sandbox（最上位の遷移とポップアップを許可しない。ダウンロードは予約の .ics のような利用者の操作の保存に許可する） */
export const END_USER_SCREEN_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-downloads';

/** 高さの範囲（px、ローダーが丸める） */
export const END_USER_SCREEN_HEIGHT = { min: 40, max: 20_000 } as const satisfies Readonly<{ min: number; max: number }>;

/** 角の丸み */
export const END_USER_SCREEN_RADII = ['none', 'small', 'large'] as const;

/** 角の丸み */
export type EndUserScreenRadius = (typeof END_USER_SCREEN_RADII)[number];

/** 言語 */
export type EndUserScreenLocale = 'ja' | 'en';

/** 導入先がローダーの引数で変えられる見た目（色は `#rrggbb`） */
export type EndUserScreenAppearance = Readonly<{ accent?: string; text?: string; background?: string; radius?: EndUserScreenRadius }>;

/**
 * 握手で画面に渡す文脈
 * - path: 画面のパス（/a/<短い名前> からの相対、先頭の /）
 * - locale: 言語（null はサイトの言語の設定を画面が使う）
 * - closable: 画面の close の依頼でローダーが閉じられるか（LIFF の liff.closeWindow を渡したサイト）。ないときは偽とみなす
 * - site: 画面を置いたページのオリジン（決済の戻り先の URL を作る。コアがプロジェクトのサイトのホストかを確かめる）
 */
export type EndUserScreenContext = Readonly<{ version: typeof END_USER_SCREEN_VERSION; path: string; locale: EndUserScreenLocale | null; appearance: EndUserScreenAppearance; closable?: boolean; site?: string }>;

/** 画面からローダーへの依頼の本文 */
export type EndUserScreenRequests = {
  /** 画面の高さ（px） */
  resize: { height: number };
  /** 本人（エンドユーザーの画面のトークン）の要求 */
  identity: Record<string, never>;
  /** 画面のパスの変更（サイトのページの形はページの URL に反映する） */
  route: { path: string };
  /** 外のページを開く（https:、mailto:、tel: だけ） */
  open: { url: string };
  /** 置いた要素で DOM のイベントを発生させる（end_user_ui で宣言した名前だけ） */
  event: { name: string };
  /** 画面を閉じる（文脈の closable が真のときだけ。偽のローダーは unsupported） */
  close: Record<string, never>;
  /**
   * 同じタブで移る（最上位の遷移はローダーだけが行う）
   * - path: 同じサイトのエンドユーザーの画面のページ（/a/ で始まるパス）
   * - pass: コアが決済の口で発行した印。ローダーがコアで引き換えた決済の画面の URL へ移る
   */
  navigate: { path: string } | { pass: string };
};

/** 依頼ごとの返事の値 */
export type EndUserScreenResults = {
  resize: null;
  /** token: エンドユーザーの画面のトークン、expiresIn: 期限までの秒 */
  identity: { token: string; expiresIn: number };
  route: null;
  open: { opened: boolean };
  event: null;
  close: null;
  navigate: null;
};

/** 依頼の種類 */
export type EndUserScreenRequestKind = keyof EndUserScreenRequests;

/** ローダーから画面への知らせ */
export type EndUserScreenEvents = {
  /** ページの戻る、進むで画面のパスが変わった */
  route: { path: string };
};

/** 依頼の失敗のコード（login_required は本人を特定できないこと） */
export const END_USER_SCREEN_ERRORS = ['unsupported', 'invalid', 'login_required', 'failed'] as const;

/** 依頼の失敗のコード */
export type EndUserScreenError = (typeof END_USER_SCREEN_ERRORS)[number];

/** メッセージの頭と版を持つか */
export const isEndUserScreenMessage = (data: unknown): data is Readonly<Record<string, unknown> & { ns: string; v: number }> => isRecord(data) && data.ns === END_USER_SCREEN_NAMESPACE && typeof data.v === 'number';

/** 画面のパスか（先頭の / と、ワークスペースの深いリンクと同じ文字と区切り。クエリは可、ハッシュは不可） */
export const isEndUserScreenPath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/') && isEmbedPath(path.slice(1));

/** 同じタブで移ってよいサイトのページのパスか（エンドユーザーの画面のページの頭 /a/ と画面のパスの文字。オリジンを含めない） */
export const isEndUserScreenPagePath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/a/') && isEndUserScreenPath(path.slice(2));

const EMBED_LABEL_SUFFIX = '--embed';

/** 埋め込みの部品のホスト名の先頭のラベル（`<インストール済みアプリ>--embed`）のインストール済みアプリ（形が違えば null） */
export function endUserScreenHostOf(label: string): Readonly<{ installation: string }> | null {
  if (!label.endsWith(EMBED_LABEL_SUFFIX)) return null;
  const installation = label.slice(0, -EMBED_LABEL_SUFFIX.length);
  return /^[a-z0-9]+$/.test(installation) ? { installation } : null;
}

/** 決済の画面への移動の印の引き換えの経路（配信の API の基点 /v0 からの相対） */
export const PAYMENT_NAVIGATION_RESOLVE_PATH = apiPathOf<ResolvePaymentNavigationsData>('/v0/payment-navigations:resolve');

/** ローダーが開いてよい外のページの URL か（https: はホスト名と、認証情報を含まないこと） */
export function isEndUserScreenOpenUrl(url: unknown): url is string {
  const parsed = typeof url === 'string' ? URL.parse(url) : null;
  if (!parsed || !oneOf(END_USER_SCREEN_OPEN_PROTOCOLS)(parsed.protocol)) return false;
  return parsed.protocol !== 'https:' || (parsed.hostname !== '' && parsed.username === '' && parsed.password === '');
}

const COLOR = /^#[0-9a-f]{6}$/i;

/** 見た目の引数のうち、受ける値だけ（色は `#rrggbb`、角の丸みは END_USER_SCREEN_RADII） */
export function endUserScreenAppearanceOf(value: unknown): EndUserScreenAppearance {
  if (!isRecord(value)) return {};
  const { accent, text, background, radius } = value;
  const color = (v: unknown) => (typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : undefined);
  const out = { accent: color(accent), text: color(text), background: color(background), radius: oneOf(END_USER_SCREEN_RADII)(radius) ? radius : undefined };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** 握手の文脈（版の違う文脈と形の違う文脈は null。見た目は受ける値だけ） */
export function endUserScreenContextOf(value: unknown): EndUserScreenContext | null {
  if (!isRecord(value)) return null;
  const { version, path, locale, appearance, closable, site } = value;
  if (version !== END_USER_SCREEN_VERSION || !isText(path) || !(locale === null || oneOf(['ja', 'en'])(locale)) || !(closable === undefined || typeof closable === 'boolean') || !(site === undefined || isText(site))) return null;
  return { version, path, locale, appearance: endUserScreenAppearanceOf(appearance), ...(closable !== undefined && { closable }), ...(site !== undefined && { site }) };
}

/** 依頼の失敗のコード（知らないコードは failed） */
export const endUserScreenErrorOf = (value: unknown): EndUserScreenError => END_USER_SCREEN_ERRORS.find((e) => e === value) ?? 'failed';

const none = () => null;

/** 依頼の種類ごとの返事（形の違う返事は undefined。値を返さない依頼は null） */
export const END_USER_SCREEN_RESULT_READERS: { readonly [K in EndUserScreenRequestKind]: (value: unknown) => EndUserScreenResults[K] | undefined } = {
  resize: none,
  identity: (v) => (isRecord(v) && isText(v.token) && typeof v.expiresIn === 'number' ? { token: v.token, expiresIn: v.expiresIn } : undefined),
  route: none,
  open: (v) => (isRecord(v) && typeof v.opened === 'boolean' ? { opened: v.opened } : undefined),
  event: none,
  close: none,
  navigate: none,
};
