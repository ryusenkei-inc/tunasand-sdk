/* 橋渡しの規約: アプリの画面（iframe）とワークスペース（host）の間のメッセージ
   運び
   - 握手: アプリが window.parent へ hello を送り（相手のオリジンは問わない、秘密を含まない）、host は登録の URL のオリジンと
     その iframe からの hello にだけ、MessageChannel のポートを付けた init を返す
   - 試みの nonce: hello と init に同じ nonce を付ける。アプリは届くまで hello を再送し、host は同じ nonce の再送には返し直さない
     （前のポートを閉じない）。新しい nonce（iframe の読み直し）は新しいポートで返し、前のポートを閉じる。アプリは自分の nonce の init だけを採る
   - 以降はポートだけ: 依頼は id つきで、host は同じ id で返事（ok と result か error）。知らせは event
   - 画面のセッション: hello に sessions: true を付けた iframe（ホスティングする画面）へは、host は同じ nonce の init を画面ごとに送る。
     init のポートと文脈が1つの画面で、知らせ end でその画面を閉じる。sessions のない iframe は1つの画面だけを描く
   - 名前の頭 BRIDGE_NAMESPACE と版 BRIDGE_VERSION を全メッセージに付け、host は知らない種類を unsupported で返す
   - 版が合わない相手とは握手しない（BridgeConnectError）。部品の表と引数の名前を変えるときは BRIDGE_VERSION を上げ、前の版の表は残さない
   - resize と theme は frame と外の画面（自分の DOM を描く iframe）だけの口で、remote DOM の画面のコードからは読まない
   製品の改名: 外に見える名前（メッセージの頭）はこのファイルの BRIDGE_NAMESPACE の1か所 */
import type { RemoteEventValue, RemoteFormat } from './remote.ts';

/** メッセージの名前の頭（外に見える識別子、改名はここだけ） */
export const BRIDGE_NAMESPACE = 'tunasand.bridge';

/** 規約の版（2: 部品と引数を意図の名前に改め、文脈の placement を slot に、id を record と channel に替えた） */
export const BRIDGE_VERSION = 2;

/** 依頼の返事を待つ時間の既定（ミリ秒） */
export const BRIDGE_TIMEOUT_MS = 10_000;

/** 外の画面を置けるスロット（マニフェストの ui の slot のうち、ワークスペースの iframe に描くもの。record.tab はレコードとエンドユーザーの詳細のタブ、record.edit はレコードの編集の画面、record.editor はコレクションの編集の画面の本文の全体、channel.create と channel.detail はチャネルの種類の作成のダイアログと詳細のタブ、channel.tab はチャネルの詳細にほかのアプリが足すタブ、channel.delete はチャネルの詳細の削除の確認のダイアログ、record.create と record.delete はコレクションの一覧の作成と編集、削除の確認のダイアログ、field.aid は編集の画面の項目の入力の補助。本体の contract の EMBED_SLOTS と同じ値） */
export const EMBED_SLOTS = ['record.panel', 'page', 'list.action', 'dashboard', 'record.field', 'settings', 'dialog', 'record.tab', 'record.edit', 'record.editor', 'channel.create', 'channel.detail', 'channel.tab', 'channel.delete', 'record.create', 'record.delete', 'field.aid'] as const;

/** 外の画面を置けるスロット */
export type EmbedSlot = (typeof EMBED_SLOTS)[number];

/** 高さの範囲（px、host が丸める） */
export const BRIDGE_HEIGHT = { min: 80, max: 4000 } as const;

/** 知らせの回数の上限（iframe ごと、windowMs の間に max 件まで） */
export const BRIDGE_TOAST_LIMIT = { max: 3, windowMs: 10_000 } as const;

/** 知らせと確認の文言の長さの上限 */
export const BRIDGE_TEXT_MAX = 200;

/** 深いリンクのパスの長さの上限 */
export const EMBED_PATH_MAX = 512;

/** API の依頼（サーバーのないアプリ）のメソッド */
export const BRIDGE_API_METHODS = ['GET', 'POST', 'PATCH', 'DELETE'] as const;

/** API の依頼のメソッド */
export type BridgeApiMethod = (typeof BRIDGE_API_METHODS)[number];

/**
 * API の依頼のパスか（公開の API の基点からの相対のパス、長さは EMBED_PATH_MAX まで。ホストが基点を前に付ける）
 * - 版の頭（/v<数>）、親や同じ階層への移動、二重のスラッシュ、バックスラッシュ、符号化した区切り、制御文字、空白、シャープを含まない
 */
export const isBridgeApiPath = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= EMBED_PATH_MAX && /^\/[^/]/.test(v) && !/^\/v\d+(\/|$)/.test(v) && !/(^|\/)\.\.?(\/|\?|$)|\/\/|\\|[\u0000- \u007f\s#]|%2e|%2f|%5c/i.test(v);

/**
 * 見た目のトークンの名前（実験的）
 * - ワークスペースの見た目の作り直しで名前と値が変わる。版で固定しないので、アプリは値がないときの既定を持つ
 * - アプリの側では applyTheme が CSS の変数 --theme-<名前> として当てる
 */
export const BRIDGE_THEME_TOKENS = ['accent', 'text', 'muted', 'surface', 'border', 'radius', 'font-family', 'font-size'] as const;

/** 見た目のトークンの名前 */
export type BridgeThemeToken = (typeof BRIDGE_THEME_TOKENS)[number];

/** アプリの側の CSS の変数の頭 */
export const BRIDGE_THEME_VAR_PREFIX = '--theme-';

/** 見た目（scheme は明暗、tokens は名前と CSS の値で、ない名前もある） */
export type BridgeTheme = Readonly<{ scheme: 'light' | 'dark'; tokens: Readonly<Partial<Record<BridgeThemeToken, string>>> }>;

/** プロジェクトの通貨と時間帯 */
export type BridgeRegion = Readonly<{ currency: string; timeZone: string }>;

/**
 * 文脈（表示の補助で、信頼の根拠にしない。サーバーは画面のトークンの slot、collection、records で確かめる）
 * - embed: 登録の ID と表示名（インストールの後はインストール）
 * - slot: 画面を置いたスロット（EmbedSlot）
 * - collection・record: record.panel、record.tab、record.field、record.edit、record.editor、field.aid のコレクションとレコード（新規のレコードは record が null、エンドユーザーの詳細のタブは collection が @end_users）、page と settings は null。
 *   record.create は編集するレコード（作成は null）、record.delete は消すレコードで、dialog.data の label がその表示名
 * - channel: チャネルの種類の詳細（channel.detail、channel.tab、channel.delete）の開いたチャネルの ID（削除の確認は dialog.data の label がチャネルの名前。ほかのスロットにはない）
 * - field: record.field の項目の key（ほかのスロットにはない）
 * - path: メニューのページ、アプリの設定、ダイアログの登録の URL の下のパス（先頭の / なし、なければ空）
 * - dialog: ダイアログとして開いたときの開いた側の値（ダイアログでなければ null）。スロット dialog はほかのアプリの画面が開いた公開のダイアログ
 * - records: まとめての操作の選んだレコードの ID（ほかのスロットは空）
 * - account: 見ている人の ID（名前、メール、ロールは渡さない）
 * - region: プロジェクトの通貨（ISO 4217 の小文字）と時間帯（IANA の名前）。金額と日時の入力と表示に使う
 * - remote: ホスティングする画面（remote DOM）だけ。screen は描く画面（`<スロット>:<key>`）、formats は host が受ける運びの形、
 *   images は画像を許すオリジン
 */
export type BridgeContext = Readonly<{
  version: number;
  project: string;
  embed: Readonly<{ id: string; label: string }>;
  slot: EmbedSlot;
  collection: string | null;
  record: string | null;
  channel?: string;
  field?: string;
  path: string;
  records: readonly string[];
  account: Readonly<{ id: string }>;
  locale: string;
  region: BridgeRegion;
  theme: BridgeTheme;
  dialog: Readonly<{ data: unknown }> | null;
  remote?: Readonly<{ screen: string; formats: readonly RemoteFormat[]; images: readonly string[] }>;
}>;

/** 確認と外のページの回数の上限（iframe ごと、windowMs の間に max 回まで） */
export const BRIDGE_PROMPT_LIMIT = { max: 3, windowMs: 10_000 } as const;

/** ダイアログを開く回数の上限（iframe ごと、windowMs の間に max 回まで）と、人が閉じた後に開き直せるまでの時間 */
export const BRIDGE_DIALOG_LIMIT = { max: 5, windowMs: 60_000, reopenAfterMs: 3_000 } as const;

/** ダイアログに渡す値と返す値の大きさの上限（JSON の文字数） */
export const BRIDGE_DATA_MAX = 16_384;

/** 保存させるファイルの種類（download。text は UTF-8 で保存し、bytes はそのまま保存する。符号の決まった種類と画像は bytes だけ） */
export const BRIDGE_DOWNLOAD_TYPES = ['text/csv', 'text/plain', 'text/csv; charset=shift_jis', 'image/png', 'image/svg+xml'] as const;

/** 保存させるファイルの種類 */
export type BridgeDownloadType = (typeof BRIDGE_DOWNLOAD_TYPES)[number];

/** 保存させるファイルの上限（name はファイルの名前、text は中身の文字数、bytes は base64 を戻したバイト数） */
export const BRIDGE_DOWNLOAD_LIMIT = { name: 128, text: 1_000_000, bytes: 1_000_000 } as const;

/** 保存させるファイルの中身（text は文字、bytes はバイト列の base64。どちらか1つ） */
export type BridgeDownloadBody = Readonly<{ text: string; bytes?: never }> | Readonly<{ bytes: string; text?: never }>;

/** 保存させるライブラリーのファイル（file はファイルの ID。host が見ている人の権限の署名つき URL を添付で開くので、中身は画面のコードを通らず、大きさの上限は BRIDGE_DOWNLOAD_LIMIT でなくサーバーの規則） */
export type BridgeDownloadFile = Readonly<{ file: string }>;

/** 保存させるファイルの中身の base64 か（BRIDGE_DOWNLOAD_LIMIT.bytes まで） */
export const isBridgeDownloadBytes = (v: unknown): v is string => typeof v === 'string' && v.length <= Math.ceil(BRIDGE_DOWNLOAD_LIMIT.bytes / 3) * 4 && v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v);

/** 渡すファイルの見せる範囲（self は作った人と管理者、entitled は権利のあるエンドユーザー、public は公開） */
export const BRIDGE_FILE_AUDIENCES = ['self', 'entitled', 'public'] as const;

/** 渡すファイルの見せる範囲 */
export type BridgeFileAudience = (typeof BRIDGE_FILE_AUDIENCES)[number];

/** 渡すファイルの上限（bytes はバイト数、max は windowMs の間の回数） */
export const BRIDGE_UPLOAD_LIMIT = { bytes: 10 * 1024 * 1024, max: 10, windowMs: 60_000 } as const;

/** 写す文字の長さの上限（copy） */
export const BRIDGE_COPY_MAX = 4000;

/** 表示名を引く ID の種類（end_user はエンドユーザー、account は見ている人が読めるアカウント） */
export const BRIDGE_DISPLAY_NAME_KINDS = ['end_user', 'account'] as const;

/** 表示名を引く ID の種類 */
export type BridgeDisplayNameKind = (typeof BRIDGE_DISPLAY_NAME_KINDS)[number];

/** 保存させるファイルの名前か（区切り、予約の文字、制御文字、先頭の . を含まない） */
export const isBridgeFileName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= BRIDGE_DOWNLOAD_LIMIT.name && v.trim() === v && !v.startsWith('.') && !/[\\/:*?"<>|\u0000-\u001f\u007f]/.test(v);

/**
 * ワークスペースの中の行き先（URL の文字列では頼まない）
 * - page は埋め込みの ID で指すメニューのページ、app_page はアプリの短い名前とマニフェストのページの key で指すページ（ほかのアプリのページも指せる）
 * - path はページの下のパス
 * - record の tab はレコードの画面のアプリのタブ（アプリの短い名前とマニフェストの record.tab の key。ほかのアプリのタブも指せる）
 * - channel_create はチャネルの種類 channel_kind の作成（種類を定義したアプリの作成のダイアログ）
 * - settings は設定の領域 area の画面、installation はアプリの短い名前 app のインストールの詳細（設定のインストール済みのアプリ）
 */
export type BridgeTarget =
  | Readonly<{ kind: 'list'; collection: string }>
  | Readonly<{ kind: 'record'; collection: string; id: string | null; tab?: Readonly<{ app: string; key: string }> }>
  | Readonly<{ kind: 'page'; embed: string; path?: string }>
  | Readonly<{ kind: 'app_page'; app: string; page: string; path?: string }>
  | Readonly<{ kind: 'end_user'; id: string }>
  | Readonly<{ kind: 'channel_create'; channel_kind: string }>
  | Readonly<{ kind: 'settings'; area: BridgeSettingsArea }>
  | Readonly<{ kind: 'installation'; app: string }>;

/** 行き先 settings の設定の領域 */
export const BRIDGE_SETTINGS_AREAS = ['general', 'content', 'apps', 'integrations', 'data', 'end_users', 'kpi'] as const;

/** 行き先 settings の設定の領域 */
export type BridgeSettingsArea = (typeof BRIDGE_SETTINGS_AREAS)[number];

/** 行き先 app_page と installation のアプリの短い名前、app_page のページの key、record のタブのアプリの短い名前と key の形 */
export const BRIDGE_APP_PAGE_NAME = /^[a-z][a-z0-9-]{0,63}$/;

/** 行き先 channel_create のチャネルの種類の形 */
export const BRIDGE_CHANNEL_KIND = /^[a-z][a-z0-9_]{0,31}$/;

/** 見ている人が操作できるかを引く領域（アプリの経路の area と同じ。admin は管理者、project はプロジェクトのアカウント、settings:<領域> は設定の領域、manage:<チェック> は管理の権限。権限の表の対象と同じ語） */
export const BRIDGE_CAN_AREAS = ['admin', 'project', 'settings:general', 'settings:content', 'settings:apps', 'settings:integrations', 'settings:data', 'settings:end_users', 'settings:kpi', 'manage:schema', 'manage:sandboxes', 'manage:request_production', 'manage:api_keys', 'manage:secrets', 'manage:memberships', 'manage:deployments', 'manage:activations', 'manage:graphql_documents'] as const;

/** 見ている人が操作できるかを引く領域 */
export type BridgeCanArea = (typeof BRIDGE_CAN_AREAS)[number];

/** 編集の画面の操作（load は版の値を入力に読み込む、setPublished は公開の管理のないコレクションの公開の項目の切り替え） */
export const BRIDGE_RECORD_EDIT_ACTIONS = ['submit', 'publish', 'reject', 'unpublish', 'discard', 'load', 'setPublished'] as const;

/** 編集の画面の操作 */
export type BridgeRecordEditAction = (typeof BRIDGE_RECORD_EDIT_ACTIONS)[number];

/** 差し戻しと公開の取り消しのメモの長さの上限 */
export const BRIDGE_RECORD_EDIT_NOTE_MAX = 2000;

/**
 * 編集中のレコードの状態（知らせ values の record。編集の画面と、その画面の項目の入力と、本文の全体だけ）
 * - state は保存の状態（waiting は書き込みの停止の間で保存を待たせている）、managed は公開の管理があるコレクション、actions はレコードに許す操作
 * - live は公開の管理の今の状態（scheduled は予約）、published は公開中、hasDraft は未公開の変更、scheduled は公開日時が先
 * - others はほかの人のレコード、submitter は提出できる人、publishedAt は公開日時の項目の値（ISO の日時、空は公開した時刻）
 */
export type BridgeRecordEdit = Readonly<{
  state: 'idle' | 'dirty' | 'saving' | 'waiting' | 'saved' | 'error';
  managed: boolean;
  actions: readonly string[];
  live: Readonly<{ state: string }> | null;
  published: boolean;
  hasDraft: boolean;
  scheduled: boolean;
  others: boolean;
  canPublish: boolean;
  canPublishNow: boolean;
  submitter: boolean;
  publishedAt: string;
}>;

/** 知らせの種類 */
export type BridgeToastTone = 'success' | 'danger';

/** アプリ → host の依頼（payload ごと、戻り値は BridgeResults） */
export type BridgeRequests = {
  /** 高さ（px。frame と外の画面だけ） */
  resize: Readonly<{ height: number }>;
  /** ワークスペースの中の遷移 */
  navigate: Readonly<{ to: BridgeTarget }>;
  /** メニューのページとアプリの設定の中の遷移をワークスペースの URL に写す（再読み込みと共有で同じ場所が開く） */
  history: Readonly<{ path: string }>;
  /** 知らせ（host のトースト、頭にアプリ名） */
  toast: Readonly<{ text: string; tone?: BridgeToastTone }>;
  /** 確認のダイアログ（host が描く。description は本文、label は見出しでなければアプリ名、confirmLabel は押す文字、danger は削除などの取り返せない操作） */
  confirm: Readonly<{ description: string; danger?: boolean; label?: string; confirmLabel?: string }>;
  /** 外のページを新しいタブで開く（http と https。host が行き先のドメインを出して確認する）。mailto: はメールのソフトで下書きを開く（host が宛先を出して確認する） */
  open: Readonly<{ url: string }>;
  /** ファイルを保存させる（host が保存の操作をする。画面のコードは Blob と URL を作らない。回数の上限は確認と同じ。file はライブラリーのファイルの ID で、大きなファイルもこれで保存する） */
  download: (Readonly<{ name: string; mediaType: BridgeDownloadType }> & BridgeDownloadBody) | BridgeDownloadFile;
  /** 文字をクリップボードに写す（host が写して知らせる。回数の上限は確認と同じ） */
  copy: Readonly<{ text: string }>;
  /**
   * ファイルを渡す（host がファイルの作成の流れで POST /v0/files に作り、ファイルの ID を返す。中身の判定はサーバー）
   * - file は Blob か File（ポートで渡す）、name はファイルの名前（isBridgeFileName）、audience は見せる範囲。大きさと回数は BRIDGE_UPLOAD_LIMIT まで
   * - マニフェストに file.create の能力が要る
   */
  upload: Readonly<{ file: Blob; name: string; audience: BridgeFileAudience }>;
  /** 編集中のレコードの値の変更（record.panel と record.editor はコレクションの項目だけ、record.field はその項目だけを反映） */
  setValues: Readonly<{ values: Readonly<Record<string, unknown>> }>;
  /** 同じ登録の画面をダイアログで開く（枠と閉じるボタンと大きさは host が描く、ダイアログの中からは開けない） */
  openDialog: Readonly<{ path?: string; data?: unknown }>;
  /** ダイアログを閉じて、開いた側へ値を返す（ダイアログの中だけ） */
  closeDialog: Readonly<{ result?: unknown }>;
  /** ほかのアプリの公開のダイアログを開く（app はアプリの ID、key はダイアログの key。入っていないときと権限がないときは forbidden） */
  openAppDialog: Readonly<{ app: string; key: string; data?: unknown }>;
  /**
   * ID の表示名（EMBED_DISPLAY_NAMES_MAX 件まで。kind の既定は end_user）
   * - end_user: 見ている人 ∩ アプリの能力 `op:@end_users:read_display_name` が許すときだけ返る
   * - account: 見ている人が読めるアカウントだけ返る
   */
  displayNames: Readonly<{ ids: readonly string[]; kind?: BridgeDisplayNameKind }>;
  /** 画面のトークン（寿命は60秒。records は host が開いているレコードか選んだレコードを載せる。サーバーへの要求ごとに付ける） */
  sessionToken: Readonly<Record<string, never>>;
  /** 見ている人が領域の操作をできるか（表示の出し分けだけで、操作の判定はサーバーの経路。管理者だけの保存の帯など） */
  can: Readonly<{ areas: readonly BridgeCanArea[] }>;
  /** 管理の API の依頼（サーバーのないアプリ）。host が人 ∩ インストールの能力の主体で実行する（host の側では絞らない） */
  request: Readonly<{ method: BridgeApiMethod; path: string; body?: unknown }>;
  /**
   * 外部のアカウントの接続の認可を最上位の新しいタブで始める（kind は接続の種類の完全な名前、channel_kinds はスコープを求めるチャネルの種類）
   * - host が見ている人のログインで始め、サーバーが人と画面のインストールの同意（settings:integrations の update）の両方を確かめる
   * - 人の押した操作の中で頼む（新しいタブを開くため）
   */
  authorizeConnection: Readonly<{ kind: string; channel_kinds: readonly string[] }>;
  /**
   * 編集の画面の操作（スロット record.edit だけ。host が編集の画面の同じ操作を行う）
   * - note は reject と unpublish のメモ、snapshot は load の版の値、published は setPublished の値
   */
  recordEdit: Readonly<{ action: BridgeRecordEditAction; note?: string; snapshot?: Readonly<Record<string, unknown>>; published?: boolean }>;
  /** 部品の木の変更の記録（ホスティングする画面だけ。記録の形は format。上限を超えた木は描かずに too_large、形の誤りは invalid） */
  render: Readonly<{ format: RemoteFormat; records: readonly unknown[] }>;
};

/** 依頼の戻り値 */
export type BridgeResults = {
  resize: null;
  navigate: null;
  history: null;
  toast: null;
  confirm: Readonly<{ confirmed: boolean }>;
  open: Readonly<{ opened: boolean }>;
  download: null;
  copy: null;
  /** 作ったファイルの ID と名前 */
  upload: Readonly<{ id: string; name: string }>;
  setValues: Readonly<{ applied: readonly string[] }>;
  /** 閉じたときの値（人が閉じたときは null） */
  openDialog: Readonly<{ result: unknown }>;
  closeDialog: null;
  /** 閉じたときの値（人が閉じたときは null） */
  openAppDialog: Readonly<{ result: unknown }>;
  /** ID から表示名（許されないときは空、プロフィールのないエンドユーザーは入らない） */
  displayNames: Readonly<{ names: Readonly<Record<string, string>> }>;
  sessionToken: Readonly<{ token: string }>;
  /** 見ている人が操作できる領域（頼んだ領域のうち） */
  can: Readonly<{ allowed: readonly BridgeCanArea[] }>;
  /** API の応答の状態の符号と本文（JSON でなければ null） */
  request: Readonly<{ status: number; body: unknown }>;
  authorizeConnection: null;
  /** 操作が済んだか（入力の検査や権限で止まったときは false） */
  recordEdit: Readonly<{ done: boolean }>;
  render: null;
};

/** 依頼の種類 */
export type BridgeRequestKind = keyof BridgeRequests;

/** 依頼の種類の一覧 */
export const BRIDGE_REQUESTS = ['resize', 'navigate', 'history', 'toast', 'confirm', 'open', 'download', 'copy', 'upload', 'setValues', 'openDialog', 'closeDialog', 'openAppDialog', 'displayNames', 'sessionToken', 'can', 'request', 'authorizeConnection', 'recordEdit', 'render'] as const satisfies readonly BridgeRequestKind[];

/** host → アプリの知らせ（data ごと） */
export type BridgeEvents = {
  /** 編集中のレコードの値（record.panel と record.editor はコレクションの項目、record.field はその項目だけ。握手と値の変更のたび）。record は編集の画面と本文の全体の状態（BridgeRecordEdit） */
  values: Readonly<{ values: Readonly<Record<string, unknown>>; record?: BridgeRecordEdit }>;
  /** 見た目の変更（frame と外の画面だけ） */
  theme: BridgeTheme;
  /** ワークスペースの側の遷移（戻るなど）で、メニューのページとアプリの設定の下のパスが変わった */
  route: Readonly<{ path: string }>;
  /** 部品のイベント（ホスティングする画面だけ。handler は木の属性のイベントの名前、value は入力の文字、選んだキー、押した操作は null） */
  invoke: Readonly<{ handler: string; value: RemoteEventValue }>;
  /** 画面のセッションの終わり（hello に sessions を付けた iframe だけ。アプリは画面を外し、host はこの後にポートを閉じる） */
  end: Readonly<Record<string, never>>;
};

/** 知らせの種類 */
export type BridgeEventName = keyof BridgeEvents;

/** 表示名の依頼の ID の数の上限 */
export const EMBED_DISPLAY_NAMES_MAX = 100;

/** 依頼の失敗の理由 */
export const BRIDGE_ERRORS = ['unsupported', 'invalid', 'forbidden', 'rate_limited', 'too_large', 'failed'] as const;

/** 依頼の失敗の理由 */
export type BridgeError = (typeof BRIDGE_ERRORS)[number];

/** 試みの nonce の形（16〜128字の英数字と - _） */
export const isBridgeNonce = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(v);

/** 名前の頭と版を持つ値か */
export const isBridgeMessage = (data: unknown): data is Readonly<{ ns: string; v: number }> =>
  !!data && typeof data === 'object' && (data as { ns?: unknown }).ns === BRIDGE_NAMESPACE && typeof (data as { v?: unknown }).v === 'number';

/* 深いリンクのパス: メニューのページの登録の URL の下だけ（先頭の /、..、\、空の区切り、スキームを許さない、クエリは可、ハッシュは不可） */
const PATH_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/%?]*$/;

/** 深いリンクのパスとして正しいか（空は登録の URL そのもの） */
export function isEmbedPath(path: string): boolean {
  if (path.length > EMBED_PATH_MAX || !PATH_CHARS.test(path)) return false;
  const pathname = path.split('?')[0]!;
  if (pathname.startsWith('/')) return false;
  const segments = pathname.split('/');
  // 1つ目の区切りのコロンはスキームと読まれる（https:x、javascript:x）
  if (segments[0]!.includes(':')) return false;
  return segments.every((s, i) => s !== '..' && s !== '.' && (s !== '' || i === segments.length - 1)) && !/%2f|%5c|%2e/i.test(pathname);
}
