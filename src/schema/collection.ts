import type { DeclaredComponent, NamedStyle, StoredRichTextProfile } from '../rich-text/index.ts';
import type { PhoneRegion, UrlScheme } from './contact.ts';
import type { Transition, UniqueDef } from './integrity.ts';
import { isFilesCollection } from './filesCollection.ts';
import type { ImageFrameDef, PageDef } from './page.ts';
import type { AggregateBucket, AggregateMeasure, DeclaredCollectionKind } from './kinds.ts';
import type { FormDef, ManagedField } from './forms.ts';

/* コンテンツスキーマ: 導入先ごとのコレクションと項目の定義（データとして保存し、画面とファイルの両方で編集）
   項目: fields に定義、値はレコードの JSON の列に保存し、この定義で検査（導入先ごとの migration は不要）
   項目の種類: 値の意味の名前（text・long_text・boolean・rich_text・select など）、group は項目のまとまりで multiple は繰り返し
   必須: 保存の時点か、提出の時点（下書きでは空でよい項目は submit）
   条件 when: 同じ階層にある選択肢の値で、項目の対象を限定（企画の種類ごとの項目など）、条件に合わない項目は検査せず保存もしない
   決まる値 derive: 同じ階層の選択肢の値ごとの値（人と AI の入力の対象外）、限定の選択肢 restricted: コレクションの公開が可のアカウントだけが選択
   参照先で固定 fixed_by: 参照の項目が指すレコードの値で固定（企画の種類で記事の種類など）、被参照の件数 counts: コレクションの宣言
   - 適用: rules.ts がフィールドの宣言の形に変換し、アプリの宣言と同じ経路（サーバーの保存の前・ワークスペース・MCP）
   形式 format: リスト形式はレコードを複数（既定）、オブジェクト形式はトップの掲載・方針のページなどレコードを1つだけ
   - オブジェクト形式のレコード: コレクションの表の1行で id がコレクションの id
   公開の管理 publication: なし（既定、保存がそのまま公開）・下書きと公開、公開の状態は表 record_publishing
   参照されるコレクション: トピック・技術・WordPress のカテゴリなども普通のコレクション（専用の分類の種類は持たない）
   保存する表: コレクションごとの表、組み込みのコレクション files は表 files
   計算の項目 computed: 同じコレクションの本文の項目から保存のときに作成（抜粋・読了の分・リンク）、人と AI の入力の対象外
   見える範囲 audience（#683）: public は配信 API、entitled はアクセス権を持つ人（鍵の操作 read_entitled を持つ鍵にだけ配信、隠すのはサイト）、
     self はレコードの本人、none はアカウントだけ（ワークスペースの管理の画面だけで使用し、配信 API で返さない）
   - 保存のときに最上位のすべての項目へ書き込み、読むときに導かない（audience.ts）。まとまりの中の項目は書けばまとまりより狭く、なければまとまりのまま
   エンドユーザーへの参照のフィールド endUser: 値はコアの人の ID（種類の名前は contract の END_USER_REFERENCE_FIELD と同じ）
   - コレクションの最上位の項目だけで、見える範囲は self か none。self の印は、指す人をレコードの本人にする
   - unique: 同じコレクションの2つのレコードが同じ人を指せない（プロフィールのコレクションの結び付き、一意の組の1つ）
   指す先が消えたときの扱い on_delete（エンドユーザーへの参照のフィールドは必須、参照の項目はまとまりの中も任意、レコードの削除と人の削除で効く、
   core の records/deletion.ts）
   - cascade: このレコードも消す、clear: 結び付きを空に、restrict: 指す先を消せない
   - anonymize: 結び付きと anonymize の項目と外部 ID の項目 external_id を空にして残す
   - エンドユーザーへの参照のフィールドに restrict は不可。宣言のない参照の項目と、
     宣言のない旧い版のエンドユーザーへの参照のフィールドは restrict と同じ（指していれば人の削除を止める）
   - 検査（schema.ts）: 必須の項目に clear・anonymize は不可、cascade の循環と深さ、
     人から cascade でたどれるコレクションへの restrict と宣言のない参照を拒む
   一意 unique・連番 sequence・遷移 transitions: integrity.ts
   人の操作 self_ops・本人が書ける self_writable・保持の日数 retention_days（#712）: selfOps.ts の読み替えと schema.ts の検査
   要る権利 entitlement: コレクションの最上位の参照の項目の key。参照先のレコードが、アクセス権の項目を見るのに要る権利の対象（配信の _requires）
   非公開のコレクション private: エンドユーザーのレジストリやアンケートなど個人の情報を持つコレクション。配信 API・型定義・MCP に出さず、
   ロールの既定 * を当てない（公開の管理なしの一覧のコレクションだけ）
   値の条件: 文字数の下限と上限・形式（正規表現）、数値の最小と最大、複数の値の件数
   - 検査: 保存のたびに checkFields（check.ts） */

/** 必須になる時点（page はレコードのページが公開中になるとき、false は任意） */
type Requirement = 'save' | 'submit' | 'page' | false;

type FieldBase = Readonly<{
  /** 内部の id（fieldIds.ts、最上位のフィールドだけ。保存したスキーマでは必ず持つ） */
  id?: string;
  key: string;
  label: string;
  /** 書き手と AI への説明（MCP の項目の説明にも使用） */
  description?: string;
  required?: Requirement;
  when?: FieldCondition;
  /** 見える範囲（保存した定義の最上位の項目は必ず持つ、まとまりの中はなければまとまりのまま） */
  audience?: Audience;
  /** レコードのすべてを変更できるアカウントだけが編集（自分のものだけを変更できるアカウントの保存では保存済みの値のまま） */
  admin_only?: boolean;
  /** 本人が書ける（#712、人の操作 create_self・update_self で本人が書ける項目。selfOps.ts） */
  self_writable?: boolean;
  /** 未定の null にできる期限: コレクションの最上位の項目 key に値が入ると未定なし（方針のページの制定日など） */
  pending_until?: string;
  /** 計算の項目（保存のときに本文の項目から作成、入力の対象外） */
  computed?: FieldComputed;
  /** 仕組みが決める値（forms.ts、入力の対象外） */
  managed?: ManagedField;
  /** 識別の値（アプリが書く対象のレコードの ID、日時、理由のコードなど。分類の既定は none で、保護する値に含めず、匿名化のコピーでも残す） */
  identifying?: boolean;
  /** 外部のシステムの識別子（LINE の user ID、移行元の ID など）。値が入った後は変えられない（fixedFieldsOf）。付け替えは ID 連携の付け替えと統合の操作だけ */
  external_id?: boolean;
  /** 機械の識別子（Message-ID、冪等キー、外部のサービスの ID など、人が読む値でない文字）。要約、主な項目、一覧の既定の列に選ばない（display.ts の summaryFieldsOf） */
  machine_id?: boolean;
  /** アプリが書く値（アプリの画面で編集する定義、公開した定義、進行の位置、送った数など）。汎用の入力と作成の欄、一覧の列、要約に出さない。API の書き込みは受ける */
  app_written?: boolean;
  /** 個人の情報の分類（環境のコピーの匿名化。省略は fieldPiiOf の既定） */
  pii?: PiiClass;
  /** 並べ替えと絞り込みの索引（一覧のコレクションの最上位の列のフィールドだけ。省略は indexes.ts の既定） */
  index?: boolean;
  /** 画面の検索の対象（一覧のコレクションの単数の文字の項目とリッチテキスト。暗号化する項目はテキスト、メールアドレス、電話番号だけ。カーネルがインデックスを作る） */
  search?: boolean;
  /** 凍結の後の書き込み（凍結の能力を持つコレクションの最上位の項目だけ。なしは locked、freeze.ts） */
  after_freeze?: AfterFreeze;
}>;

/** 凍結の後の書き込み（locked は拒否、mutable は受け付け、write_once は値が空のときの1回だけ） */
export const AFTER_FREEZE = ['locked', 'mutable', 'write_once'] as const;
export type AfterFreeze = (typeof AFTER_FREEZE)[number];

/** 凍結の保存の期間の上限（年） */
export const FREEZE_RETENTION_YEARS_MAX = 10;

/** 個人の情報の分類（identifier は直接の識別子、contact は連絡先、freetext は自由記述、sensitive は機微、none は対象外） */
export const PII_CLASSES = ['identifier', 'contact', 'freetext', 'sensitive', 'none'] as const;
export type PiiClass = (typeof PII_CLASSES)[number];

/** 見える範囲（狭い順は public → entitled → self → none） */
export const AUDIENCES = ['public', 'entitled', 'self', 'none'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** 見える範囲の値か */
export const isAudience = (v: unknown): v is Audience => typeof v === 'string' && (AUDIENCES as readonly string[]).includes(v);

/** 狭いほうの見える範囲 */
export const narrower = (a: Audience, b: Audience): Audience => (AUDIENCES.indexOf(a) >= AUDIENCES.indexOf(b) ? a : b);

/** 項目が宣言した見える範囲（なければ undefined） */
export function declaredAudienceOf(f: Readonly<{ audience?: unknown }>): Audience | undefined {
  return isAudience(f.audience) ? f.audience : undefined;
}

/** 計算の項目の種類（excerpt は導入の段落・read_min は読了の分・links はサイト内へのリンク先） */
export type ComputedKind = 'excerpt' | 'read_min' | 'links';

/** 計算の項目の宣言（from は同じコレクションの最上位にある本文の項目の key） */
export type FieldComputed = Readonly<{ kind: ComputedKind; from: string }>;

/** 項目の対象の条件（同じ階層にある選択肢の項目 key の値が in のいずれか） */
export type FieldCondition = Readonly<{ key: string; in: readonly string[] }>;

/** 選択肢の値の調子（画面の札の色、positive は進行中・提供中、caution は途中・注意、neutral は終了・既定） */
export type OptionTone = 'positive' | 'caution' | 'neutral';

/** セレクトの選択肢（tone は札の色、なしは neutral、restricted はコレクションの公開が可のアカウントだけが選択し AI は選択不可） */
export type SelectOption = Readonly<{ value: string; label: string; tone?: OptionTone; restricted?: boolean }>;

/** 状態の分類（カーネルとコアは状態の値と分類を権限・公開・承認・配信に使わない） */
export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done', 'canceled'] as const;

/** 状態の分類 */
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** 状態の選択肢（category は必須） */
export type StatusOption = Readonly<{ value: string; label: string; category: StatusCategory; tone?: OptionTone }>;

/** ほかの項目の値で決まる値（同じ階層の選択肢の項目 from の値ごとの値、表にない値は otherwise） */
export type FieldDerive = Readonly<{ from: string; map: Readonly<Record<string, string>>; otherwise: string }>;

/** 参照先の値で固定する値（同じ階層の参照の項目 ref が指すレコードの項目 key の値ごとの値、表にない値は固定なし） */
export type FieldFixedBy = Readonly<{ ref: string; key: string; map: Readonly<Record<string, string>> }>;

/**
 * 被参照の件数: コレクション from で公開中のレコードのうち、参照の項目 field でこのレコードを指す数
 * - key: 値の名前（ページの公開中の条件などで使用）
 */
export type CountDef = Readonly<{ key: string; from: string; field: string }>;

/** 値の件数の下限と上限（multiple の項目だけ、空は必須の判定に任せる） */
export type Counts = Readonly<{ min_items?: number; max_items?: number }>;

/**
 * 参照の項目で保存できる条件（参照先のレコードが満たす条件、DB を参照するため API のサーバーが保存のときに検査）
 * - unique: 同じレコードを重ねて選択できない（checkFields で検査）
 * - published: 参照先は公開中のレコードだけ
 * - linked_by: 参照先の項目 key がこのレコードを指すレコードだけ（本人の記事など、参照先の複数の参照は含むかで判定、作成のときは選択不可）
 */
export type ReferenceRules = Readonly<{ unique?: boolean; published?: boolean; linked_by?: string }>;

/** 指す先が消えたときの扱い（cascade は一緒に消す、anonymize は結び付きと宣言した項目を空にして残す、clear は結び付きを空に、restrict は指す先を消せない） */
export const ON_DELETE = ['cascade', 'anonymize', 'clear', 'restrict'] as const;
export type OnDelete = (typeof ON_DELETE)[number];

/** エンドユーザーへの参照のフィールドの指す人が消えたときの扱い（restrict は不可、人の削除の求めを止めないため） */
export type EndUserOnDelete = Exclude<OnDelete, 'restrict'>;

/** フィールドの種類 file が受け付けるファイルの種類（表 files の kind） */
export type FileAcceptKind = 'image' | 'video';

/** 採番の時点（create はレコードの作成、explicit は書き込みの入力の採番の指定 { assign: true }） */
export const SEQUENCE_ASSIGNS = ['create', 'explicit'] as const;
export type SequenceAssign = (typeof SEQUENCE_ASSIGNS)[number];

/**
 * 欠番のない連番の指定（gapless の連番だけが持つ、integrity.ts）
 * - gapless: 番号の取得を確定と同じトランザクションに入れ、確定しなかった操作で番号を進めない
 * - assign: 採番の時点（なしは create）、partition_by: 番号を別々に数える最上位のテキストか選択の項目の key、start: 区分ごとの最初の番号（なしは1）
 */
export type SequenceOptions = Readonly<{ gapless?: boolean; assign?: SequenceAssign; partition_by?: string; start?: number }>;

/** 項目の定義 */
export type FieldDef = FieldBase &
  Readonly<
    | { type: 'text' | 'long_text'; /** 外部 ID（Stripe のエンドユーザーの ID など、指す人の anonymize で必ず空に） */ external_id?: boolean; max_length?: number; min_length?: number; /** 形式（正規表現、空でない値が全体で一致） */ pattern?: string; /** 文字数の目安（超えても保存可、画面で表示） */ guide_length?: number; /** 文字の配列（段落の並びなど） */ multiple?: boolean } & Counts
    | ({ type: 'number'; min?: number; max?: number; /** 連番（作成のときに振る、入力の対象外、integrity.ts） */ sequence?: boolean } & SequenceOptions)
    | { type: 'decimal'; /** 小数の桁数（0〜DECIMAL_SCALE_MAX、decimal.ts） */ scale: number }
    | { type: 'money'; /** 負の値を許す（返金の行のように意味が負の額） */ signed?: boolean }
    | { type: 'boolean' }
    | { type: 'email' }
    | { type: 'phone'; /** 国内の番号として読む国（なしは JP、保存は E.164） */ region?: PhoneRegion }
    | { type: 'url'; /** 受け付ける scheme（なしは https・http） */ schemes?: readonly UrlScheme[] }
    | { type: 'date' | 'datetime' }
    | ({ type: 'select'; options: readonly SelectOption[]; /** 新しいレコードの初期値（なしは先頭の選択肢） */ initial?: string; multiple?: boolean; derive?: FieldDerive; fixed_by?: FieldFixedBy; /** 移れる先と移せる者（integrity.ts） */ transitions?: readonly Transition[] } & Counts)
    | { type: 'status'; options: readonly StatusOption[]; /** 新しいレコードの初期値（なしは先頭の選択肢） */ initial?: string; /** 移れる先（integrity.ts、なしはどの遷移も可） */ transitions?: readonly Transition[] }
    | ({ type: 'reference'; to: string; /** 参照先が消えたときの扱い（まとまりの中も、なしは restrict と同じ） */ on_delete?: OnDelete; /** anonymize で空にする同じコレクションの最上位の項目の key */ anonymize?: readonly string[]; multiple?: boolean; /** 候補の絞り込み（参照先の項目の key と値、例: 企画の種類が特集） */ where?: Readonly<Record<string, string>>; /** 候補にない名前を追加の依頼で付けられる（参照先は一覧で管理する汎用のコレクション、承認でレコードを作成） */ requests?: boolean; /** 値が空のときの表示名（持ち主のいないレコードの名義など） */ empty_label?: string } & ReferenceRules & Counts)
    | ({ type: 'file'; /** 受け付けるファイルの種類（なしはすべて） */ accept?: readonly FileAcceptKind[]; multiple?: boolean; /** 画像の枠（先頭から条件に合うもの、page.ts） */ frames?: readonly ImageFrameDef[]; /** 提供の範囲を限ったファイルだけ（アップロードと取り込みは entitled、全員に提供するファイルは保存で拒否） */ restricted_files?: true } & Counts)
    | { type: 'rich_text'; profile: StoredRichTextProfile; /** 本文の画像とファイルは提供の範囲を限ったファイルだけ */ restricted_files?: true }
    | ({ type: 'object'; /** まとまりの中の項目（Sanity の object、microCMS のカスタムフィールド） */ fields: readonly FieldDef[]; multiple?: boolean } & Counts)
    | ({ type: 'channel'; /** 指すチャネルの種類（なしはすべての種類） */ kind?: string; /** 指すチャネルが持つ能力（calendar など、なしは問わない。ポートで使うアプリは種類でなくこちら） */ capability?: string; multiple?: boolean; /** 値が空のときの表示名（既定のチャネルを使うなど） */ empty_label?: string } & Counts)
    | ({ type: 'account'; multiple?: boolean } & Counts)
    | ({ type: 'label'; multiple?: boolean } & Counts)
    | ({ type: 'segment'; multiple?: boolean } & Counts)
    | { type: 'end_user'; /** 同じコレクションの2つのレコードが同じ人を指せない */ unique?: boolean; /** 指す人をレコードの本人にする */ self?: boolean; /** 指す人が消えたときの扱い（保存では必須、restrict は不可。宣言のない旧い版は指す人の削除を止める） */ on_delete?: EndUserOnDelete; /** anonymize で空にする同じコレクションの最上位の項目の key */ anonymize?: readonly string[] }
  >;

/** コレクションの形式（リスト形式はレコードを複数、オブジェクト形式はレコードを1つだけ） */
export type ContentFormat = 'list' | 'object';

/** レコードのスラッグの決め方 */
export const SLUG_MODES = ['auto', 'editor'] as const;
export type SlugMode = (typeof SLUG_MODES)[number];

/** 自動のスラッグの文字の集まり（lower_digits は 0-9a-z の36文字、lower_digits_symbols はそれに - と _ を足した38文字） */
export const AUTO_SLUG_CHARS = ['lower_digits', 'lower_digits_symbols'] as const;
export type AutoSlugChars = (typeof AUTO_SLUG_CHARS)[number];

/** 自動のスラッグの長さの範囲（32以下ならUUIDの形にならず、8以上ならぶつかる見込みが小さい） */
export const AUTO_SLUG_LENGTH_MIN = 8;
export const AUTO_SLUG_LENGTH_MAX = 32;

/** 自動のスラッグの形 */
export type AutoSlug = Readonly<{ length: number; chars: AutoSlugChars }>;

/** 宣言のないコレクションの自動のスラッグの形 */
export const DEFAULT_AUTO_SLUG: AutoSlug = { length: 10, chars: 'lower_digits' };

/**
 * コレクション
 * - id: コレクションの ID（UUID、組み込みの files は filesCollection.ts）
 * - format: 形式（なしはリスト形式）
 * - publication: 公開の管理（true は下書きと公開、なしは保存がそのまま公開）
 * - pages: サイトのページの URL と公開中の条件（なしはページのないコレクション、page.ts）
 * - counts: 被参照の件数（ページの公開中の条件・ページの公開で必須の判定に使用）
 * - og: サイトの OG 画像のパスの雛形（{key} はレコードの値、ワークスペースの OG 画像のプレビュー）
 * - slug_mode: レコードのスラッグの決め方（auto は自動で付け、editor は編集者が入力して変更でき、空欄は自動。ページのあるコレクションは常に editor）
 * - auto_slug: 自動のスラッグの長さと文字の集まり（なしは DEFAULT_AUTO_SLUG、autoSlugOf。新しく付ける値にだけ効く）
 * - title_field: 表示名のフィールドの key（最上位の入力する1つの文字の項目、titleFieldOf）。定義のときに1回だけ決めて保存し、表示のときに推測しない
 * - image_field: サムネイルのフィールドの key（最上位の単数の画像の項目、imageFieldOf）。title_field と同じく定義のときに1回だけ決め、なしは宣言を持たない
 */
export type Collection = Readonly<{
  /** 内部のキー（不変、参照の to・権限・DB が指す） */
  id: string;
  /** 人が見る識別子（プロジェクトで一意、変更できる。API とワークスペースの経路） */
  slug: string;
  label: string;
  description?: string;
  format?: ContentFormat;
  publication?: boolean;
  fields: readonly FieldDef[];
  pages?: readonly PageDef[];
  counts?: readonly CountDef[];
  og?: string;
  /** レコードの表示名の雛形（{key} は最上位の項目の値。題の項目の値がないレコードの表示名、display.ts） */
  label_template?: string;
  slug_mode?: SlugMode;
  auto_slug?: AutoSlug;
  title_field?: string;
  image_field?: string;
  /** 要る権利を決める最上位の参照の項目の key（参照先のレコードが権利の対象） */
  entitlement?: string;
  /** 非公開のコレクション（配信 API・型定義・MCP に出さず、ロールの既定 * を当てない） */
  private?: boolean;
  /** 一意の組（integrity.ts） */
  unique?: readonly UniqueDef[];
  /** コレクションが受ける人の操作（#712、selfOps.ts。サイトが本人の代わりに呼ぶ） */
  self_ops?: readonly SelfOp[];
  /** フォームの宣言（forms.ts） */
  form?: FormDef;
  /** 保持の日数（#683の5、人の操作 self_ops を足す・変える保存と時系列で必須、集計は省略で期限なし） */
  retention_days?: number;
  /** 種類（kinds.ts、なしは standard） */
  kind?: DeclaredCollectionKind;
  /** 時系列と集計の時刻のフィールドの key */
  time?: string;
  /** 時系列と集計の次元のフィールドの key */
  dimensions?: readonly string[];
  /** 時系列の本人を指すフィールドの key */
  subject?: string;
  /** 集計の元のコレクションの id（なしはアプリの処理が書く集計） */
  source?: string;
  /** 集計の時間の区切り */
  bucket?: AggregateBucket;
  /** 集計の値 */
  measures?: readonly AggregateMeasure[];
  /** 公開と予約の前に要る検査の id（提供するアプリがオンでなければ公開を拒む） */
  publish_checks?: readonly string[];
  /** 凍結の能力と、凍結から削除を拒否する保存の期間（1〜FREEZE_RETENTION_YEARS_MAX の年、freeze.ts） */
  freeze?: Readonly<{ retention_years: number }>;
}>;

/** コレクションが宣言で受ける人の操作（#712） */
export const SELF_OPS = ['read_self', 'create_self', 'update_self', 'delete_self'] as const;

/** コレクションが宣言で受ける人の操作 */
export type SelfOp = (typeof SELF_OPS)[number];

/** コンテンツスキーマ（導入先ごとに1つ、読み込みの結果: 宣言のない見える範囲と on_delete は任意で、読むときは audienceOf・onDeleteOf が狭い側に読み替える） */
/** 本文の項目が使う、プロジェクトで1つの宣言（コンポーネントと名前のついた装飾） */
export type SchemaDeclarations = Pick<CollectionSchema, 'components' | 'text_styles'>;

/** コレクションの定義の全体（components はプロジェクトのコンポーネントの宣言、text_styles はすべての本文の項目が使う名前のついた装飾の一覧） */
export type CollectionSchema = Readonly<{ collections: readonly Collection[]; components?: readonly DeclaredComponent[]; text_styles?: readonly NamedStyle[] }>;

/**
 * 読み替えた項目（最上位: 見える範囲は必須、audience.ts の resolvedSchema）
 * - エンドユーザーへの参照のフィールドの on_delete: 足すか変える項目は validateSchemaForSave が宣言を求める。変わらない旧い項目は宣言なしのまま（読みは
 *   restrict）
 */
type Resolved<F> = F extends unknown ? Omit<F, 'audience'> & Readonly<{ audience: Audience }> : never;

/** 読み替えた最上位の項目（まとまりの中の項目は見える範囲が任意で、なければまとまりのまま） */
export type ResolvedField = Resolved<FieldDef>;

/** 読み替えたコレクション */
export type ResolvedCollection = Omit<Collection, 'fields'> & Readonly<{ fields: readonly ResolvedField[] }>;

/** 読み替えたコンテンツスキーマ（実行の側と保存の検査の規則が使う値、CollectionSchema としても読める。保存するのは入力の形のまま） */
export type ResolvedSchema = Omit<CollectionSchema, 'collections'> & Readonly<{ collections: readonly ResolvedCollection[] }>;

/** 項目の値の問題（path は項目の key） */
export type FieldProblem = Readonly<{ path: string; message: string }>;

/** 編集者がレコードのスラッグを入力・変更できるコレクションか（files のコレクションを除き、slug_mode が editor かページを持つコレクション） */
export const editsSlug = (collection: Collection): boolean => !isFilesCollection(collection) && (collection.slug_mode === 'editor' || Boolean(collection.pages?.length));

/** コレクションの自動のスラッグの形（宣言がなければ既定） */
export const autoSlugOf = (collection: Pick<Collection, 'auto_slug'>): AutoSlug => collection.auto_slug ?? DEFAULT_AUTO_SLUG;

/** オブジェクト形式のコレクションか（レコードは表 records の id がコレクションの id の1行、一覧・作成の対象外） */
export const isSingleton = (collection: Collection): boolean => collection.format === 'object' && !isFilesCollection(collection);

/** 公開の管理（なしは none） */
export const hasPublication = (collection: Pick<Collection, 'publication'>): boolean => collection.publication === true;

/** 公開の管理がないコレクションの公開の項目（チェックボックスの published） */
export const hasPublishedFlag = (collection: Collection): boolean => !hasPublication(collection) && collection.fields.some((f) => f.key === 'published' && f.type === 'boolean');

/** エンドユーザーへの参照の項目の種類（contract の END_USER_REFERENCE_FIELD と同じ値） */
export const END_USER_FIELD_TYPE = 'end_user';

/** エンドユーザーへの参照の項目 */
export type EndUserField = Extract<FieldDef, { type: 'end_user' }>;
/** 参照の項目 */
export type ReferenceField = Extract<FieldDef, { type: 'reference' }>;

/** コレクションの外の実体の ID を持つ項目の種類（値は ID の文字、選択肢は実体の名前の一覧、保存で実体があるかを検証する） */
export const LINKED_FIELD_TYPES = ['channel', 'account', 'label', 'segment'] as const;
export type LinkedFieldType = (typeof LINKED_FIELD_TYPES)[number];
export const isLinkedType = (type: string): type is LinkedFieldType => (LINKED_FIELD_TYPES as readonly string[]).includes(type);

/** コレクションのエンドユーザーへの参照の項目（最上位） */
export const endUserFieldsOf = (collection: Collection): EndUserField[] => collection.fields.filter((f): f is EndUserField => f.type === END_USER_FIELD_TYPE);

/** コレクションのただ1つのエンドユーザーへの参照の項目（最上位の項目が1つだけのとき。なしか2つ以上なら null） */
export const soleEndUserFieldOf = (collection: Collection): EndUserField | null => {
  const fields = endUserFieldsOf(collection);
  return fields.length === 1 ? fields[0]! : null;
};

/**
 * 配信しない一覧のコレクションのアンケートの形か（endUsers/survey.ts のエンドポイントの対象。オブジェクト形式は除く）
 * - エンドユーザーへの参照のフィールドが1つで、それが本人の印を持つか、見える範囲の宣言のない旧い形
 * - 見える範囲か本人の印を宣言したスタッフだけの人の項目（フォームのアプリが匿名のフォームに足す回答者など）は、ほかの項目を本人に見せない
 */
export const isSurveyShape = (collection: Pick<Collection, 'private' | 'fields'> & Partial<Pick<Collection, 'format'>>): boolean => {
  const [person, ...more] = collection.fields.filter((f) => f.type === END_USER_FIELD_TYPE);
  return collection.private === true && collection.format !== 'object' && person !== undefined && !more.length && (person.self === true || (person.self === undefined && declaredAudienceOf(person) === undefined));
};

/** 項目自身の見える範囲（audience が不正なら none、なければ宣言、宣言がなければ undefined） */
const selfAudienceOf = (f: FieldDef): Audience | undefined => (f.audience !== undefined && !isAudience(f.audience) ? 'none' : declaredAudienceOf(f));

/**
 * 最上位の項目の見える範囲（読み替えの唯一の関数: 配信、判定、スキーマの読み込みと保存の検査が使う、保存の形には書き戻さない）
 * - 項目自身の見える範囲（不正は none）があればそれ
 * - 宣言なし（旧い形）: エンドユーザーへの参照のフィールドは none、非公開のコレクションはアンケートの形なら本人 self・ほかは none、配信するコレクションは public
 */
export function audienceOf(f: FieldDef, collection: Pick<Collection, 'private' | 'fields'>): Audience {
  const own = selfAudienceOf(f);
  if (own) return own;
  if (f.type === END_USER_FIELD_TYPE) return 'none';
  return collection.private ? addedFieldAudienceOf(collection) : 'public';
}

/** まとまりの中の項目の見える範囲（項目自身の見える範囲か外側の狭いほう） */
export const innerAudienceOf = (f: FieldDef, outer: Audience): Audience => narrower(selfAudienceOf(f) ?? outer, outer);

/** 個人の情報を持つコレクションか（エンドユーザーへの参照のフィールドを持つコレクション、送信者が end_user のフォームもこの形）: 足す項目に見える範囲の明示を求め、既定は狭い側 */
export const isPiiCollection = (collection: Pick<Collection, 'fields'>): boolean => collection.fields.some((f) => f.type === END_USER_FIELD_TYPE);

/** 人に結び付くコレクションか（個人の情報を持つコレクションと、非公開のコレクション。環境のコピーで項目の既定を PII にし、exclude でレコードを空にする） */
export const isEndUserLinkedCollection = (collection: Collection): boolean => isPiiCollection(collection) || collection.private === true;

/**
 * 項目の個人の情報の分類（宣言 pii、なければ外の値 outer、なければ項目の種類の既定）
 * - 組織の項目は既定で PII として扱う（決定）
 * - 既定: text・url は identifier、email・phone は contact
 * - 既定の freetext（値を空にする）: ほかの値（long_text、本文、日付、数値、選択、チェック、ファイル）
 * - 既定の none: 値でない項目（人と参照と実体の ID はレコードの結び付き、まとまりは中の項目ごと、
 *   連番はシステムが振る番号、識別の値 identifying）。それ以外の none は宣言だけで付く
 */
export function fieldPiiOf(_type: Collection, f: FieldDef, outer?: PiiClass): PiiClass {
  if (f.pii) return f.pii;
  if (outer) return outer;
  return defaultPiiOf(f);
}

/** 項目の種類の既定の分類（宣言と外の値を見ない） */
export function defaultPiiOf(f: FieldDef): PiiClass {
  if (f.type === 'end_user' || f.type === 'reference' || isLinkedType(f.type) || f.type === 'object' || isSequenceField(f) || f.managed || f.identifying) return 'none';
  if (f.type === 'email' || f.type === 'phone') return 'contact';
  return f.type === 'text' || f.type === 'url' ? 'identifier' : 'freetext';
}

/** 分類の強さ（大きいほど値を残さない。弱める差はスキーマの変更 pii-narrowed） */
export const PII_STRENGTH = { none: 0, identifier: 1, contact: 1, freetext: 2, sensitive: 3 } as const satisfies Record<PiiClass, number>;

/** 足す項目の既定の見える範囲（非公開のコレクションは宣言なしの読み、個人の情報を持つコレクションは none、ほかは public。ワークスペースの既定と保存の規則が共有） */
export function addedFieldAudienceOf(collection: Pick<Collection, 'private' | 'fields'>): Audience {
  if (collection.private) return isSurveyShape(collection) ? 'self' : 'none';
  return isPiiCollection(collection) ? 'none' : 'public';
}

/** 見える範囲の宣言を外した項目 */
export const withoutAudience = <F extends FieldDef>(f: F): Omit<F, 'audience'> => {
  const { audience: _a, ...rest } = f;
  return rest;
};

/** 項目自身が見える範囲を宣言したか（不正な値も宣言とみなす） */
export const declaresAudience = (f: FieldDef): boolean => selfAudienceOf(f) !== undefined;

/** 結び付きの項目（エンドユーザーへの参照のフィールドと参照の項目） */
type LinkField = Extract<FieldDef, { type: 'end_user' | 'reference' }>;

/** 結び付きの項目の指す先が消えたときの扱い（宣言がなければ restrict） */
export const onDeleteOf = (f: LinkField): OnDelete => f.on_delete ?? 'restrict';

/**
 * anonymize で空にする最上位の項目の key（結び付きの項目そのもの、宣言 anonymize の項目、外部 ID の項目）
 * - 外部 ID の項目 external_id: コレクションのどの結び付きの anonymize でも必ず空に
 */
export const anonymizedKeysOf = (collection: Collection, f: LinkField): string[] => [...new Set([f.key, ...(f.anonymize ?? []), ...collection.fields.filter((g) => (g.type === 'text' || g.type === 'long_text') && g.external_id).map((g) => g.key)])];

/** cascade をたどる計算の項目の形（まとまりは fields に内側の項目） */
type CascadeField = Readonly<{ type: string; to?: string; on_delete?: string; fields?: readonly CascadeField[] }>;

/** cascade をたどる計算のコレクションの形（コレクションと、検査の前の定義の両方が当てはまる） */
export type CascadeCollection = Readonly<{ id: string; fields: readonly CascadeField[] }>;

const cascadeTargetsIn = (fields: readonly CascadeField[]): string[] => fields.flatMap((f) => (f.type === 'object' ? cascadeTargetsIn(f.fields ?? []) : f.type === 'reference' && f.on_delete === 'cascade' && f.to ? [f.to] : []));

/** コレクションの参照の項目（まとまりの中も）で cascade のものが指すコレクションの id */
export const cascadeTargetsOf = (collection: CascadeCollection): string[] => cascadeTargetsIn(collection.fields);

/**
 * 人から cascade でたどれるコレクションと最も浅い深さ（エンドユーザーへの参照のフィールドの cascade のコレクションを1、参照の cascade を1段ごとに足す）
 * - 循環はコレクションの数で打ち切る（循環の検査は schema.ts）
 */
export function cascadeDepths(collections: readonly CascadeCollection[]): Map<string, number> {
  const depth = new Map<string, number>();
  const visit = (id: string, d: number) => {
    if (d > collections.length || (depth.get(id) ?? Infinity) <= d) return;
    depth.set(id, d);
    for (const h of collections.filter((collection) => cascadeTargetsOf(collection).includes(id))) visit(h.id, d + 1);
  };
  for (const collection of collections) if (collection.fields.some((f) => f.type === END_USER_FIELD_TYPE && f.on_delete === 'cascade')) visit(collection.id, 1);
  return depth;
}

/** 配信 API に出す見える範囲か（公開とアクセス権） */
export const isDeliveredAudience = (a: Audience): boolean => a === 'public' || a === 'entitled';

/** 配信しない項目か（本人とスタッフの項目、エンドユーザーへの参照のフィールドは常に） */
export const isUndeliveredField = (f: FieldDef, collection: Pick<Collection, 'private' | 'fields'>): boolean => !isDeliveredAudience(audienceOf(f, collection));

/** アクセス権の項目の key（コレクションの最上位） */
export const entitledKeysOf = (collection: Collection): string[] => collection.fields.filter((f) => audienceOf(f, collection) === 'entitled').map((f) => f.key);

/** エンドユーザーの出し分けの宣言を持つコレクションか（アクセス権の項目か、要る権利の宣言） */
export const hasEndUserRules = (collection: Collection): boolean => collection.entitlement !== undefined || entitledKeysOf(collection).length > 0;

/** 一覧でレコードを追加・管理するコレクションか（オブジェクト形式のコレクション・files のコレクションを除く） */
export const isListCollection = (collection: Collection): boolean => !isFilesCollection(collection) && !isSingleton(collection);

/**
 * 編集の機能を持つコレクションか（公開の管理がある一覧のコレクション）
 * - 機能: 版・楽観ロック・編集中のリース・コメント・公開の前の点検
 */
export const isPublishable = (collection: Collection): boolean => hasPublication(collection) && isListCollection(collection);

/** コレクションのレコードをコレクションの表に保存するか（files のコレクションを除くすべて） */
export const isStoredCollection = (collection: Collection): boolean => !isFilesCollection(collection);

/** 非公開のコレクションか（エンドユーザーのレジストリ・アンケートなど） */
export const isPrivateCollection = (collection: Collection): boolean => collection.private === true;

/** 配信するコレクションか（files、非公開のコレクション、通常でない種類（時系列・集計）、配信する項目を1つも持たないコレクションを除く） */
export const isDeliveredCollection = (collection: Collection): boolean =>
  isStoredCollection(collection) && !isPrivateCollection(collection) && (collection.kind ?? 'standard') === 'standard' && collection.fields.some((f) => !isUndeliveredField(f, collection));

/** コンテンツスキーマのコレクション（id から、なければ例外: 導入先の設定の誤り） */
export function collectionOf(collectionSchema: CollectionSchema, id: string): Collection {
  const collection = collectionSchema.collections.find((t) => t.id === id);
  if (!collection) throw Object.assign(new Error('collection_not_in_schema'), { code: id });
  return collection;
}

/** UUID の形（経路の値が id かスラッグかの引き分け。スラッグはハイフンを持てないので UUID の形にならない） */
export const isUuidShape = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

/** 経路・入力の値のコレクション（UUID の形なら id、ほかはスラッグで引く。なければ undefined） */
export const collectionByRef = (schema: CollectionSchema, ref: string): Collection | undefined => schema.collections.find(isUuidShape(ref) ? (c) => c.id === ref : (c) => c.slug === ref);

/** 入力と保存の参照の最上位の項目（UUID の形なら内部の id、ほかは key で引く。key はハイフンを持てないので UUID の形にならない） */
export const fieldByRef = (collection: Collection, ref: string): FieldDef | undefined => collection.fields.find(isUuidShape(ref) ? (f) => f.id === ref : (f) => f.key === ref);

/** 選択肢の値を持つ項目（セレクトとステータス） */
export type OptionField = Extract<FieldDef, { type: 'select' | 'status' }>;

export const isOptionField = (f: FieldDef | null | undefined): f is OptionField => f?.type === 'select' || f?.type === 'status';

/** 選択肢の項目の選択肢（まとまりの中の項目は `links.kind` の形、選択肢の項目でなければ空） */
export function optionsOf(collection: Collection, key: string): readonly (SelectOption | StatusOption)[] {
  const [head, ...rest] = key.split('.');
  let field = collection.fields.find((f) => f.key === head);
  for (const k of rest) field = field?.type === 'object' ? field.fields.find((f) => f.key === k) : undefined;
  return isOptionField(field) ? field.options : [];
}

/** 選択肢の項目の定義（なければ null） */
const selectOf = (collection: Collection, key: string) => {
  const field = collection.fields.find((f) => f.key === key);
  return isOptionField(field) ? field : null;
};

/** 新しいレコードの初期値（選択肢の項目は initial、なければ先頭の選択肢、選択肢の項目でなければ空文字） */
export const initialValueOf = (collection: Collection, key: string): string => {
  const field = selectOf(collection, key);
  return field ? (field.initial ?? field.options[0]?.value ?? '') : '';
};

/** 選択肢の値の調子（指定のない値は neutral） */
export const toneOf = (collection: Collection, key: string, value: string): OptionTone => selectOf(collection, key)?.options.find((o) => o.value === value)?.tone ?? 'neutral';

/** 選択肢の表示名（なければ値のまま） */
export const optionLabelOf = (collection: Collection, key: string, value: string): string => optionsOf(collection, key).find((o) => o.value === value)?.label ?? value;

/** 連番の項目か（integrity.ts） */
export const isSequenceField = (f: FieldDef): boolean => f.type === 'number' && f.sequence === true;

/** 欠番のない連番の項目 */
export const isGaplessSequence = (f: FieldDef): boolean => f.type === 'number' && f.sequence === true && f.gapless === true;

/** 入力する項目か（計算の項目、連番、仕組みが決める値を除く） */
export const isInputField = (f: FieldDef): boolean => !f.computed && !isSequenceField(f) && !f.managed;

/** 値が入った後は変えられない項目の理由（external_id: 外部のシステムの識別子、owner: レコードの持ち主を決める一意のエンドユーザーの参照） */
export const FIXED_FIELD_REASONS = ['external_id', 'owner'] as const;
export type FixedFieldReason = (typeof FIXED_FIELD_REASONS)[number];

/** 項目の定義から導く、値が入った後は変えられない理由（変えられる項目は null） */
export const fixedReasonOf = (f: FieldDef): FixedFieldReason | null => (f.external_id ? 'external_id' : f.type === 'end_user' && f.unique ? 'owner' : null);

/** 変えられない項目の key と理由（保存済みの値が空でないもの。サーバーの拒否と画面の読み取り専用が同じ判定を使う。付け替えは ID 連携の付け替えと統合の操作だけ） */
export const fixedFieldsOf = (collection: Pick<Collection, 'fields'>, stored: Readonly<Record<string, unknown>>): ReadonlyMap<string, FixedFieldReason> =>
  new Map(
    collection.fields.flatMap((f) => {
      const reason = fixedReasonOf(f);
      return reason && stored[f.key] !== undefined && stored[f.key] !== null && stored[f.key] !== '' ? [[f.key, reason] as const] : [];
    }),
  );

type RichTextField = Extract<FieldDef, { type: 'rich_text' }>;

/** 表示名のフィールドにできる項目（入力する1つの文字の項目） */
export const acceptsTitle = (f: FieldDef): boolean => (f.type === 'text' || f.type === 'long_text') && !f.multiple && isInputField(f);

/** 表示名のフィールド（title_field の項目。なければ null。表示のときに推測しない） */
export function titleFieldOf(collection: Collection): FieldDef | null {
  const f = collection.title_field === undefined ? undefined : collection.fields.find((g) => g.key === collection.title_field);
  return f && acceptsTitle(f) ? f : null;
}

/** 表示名のフィールドの推測（機械の識別子とアプリが書く項目を除いた、最初の入力する1行の文字の項目。コレクションを作るときと、アプリのコレクションを作るときに1回だけ使う） */
export const titleFieldGuessOf = (collection: Pick<Collection, 'fields'>): FieldDef | null => collection.fields.find((f) => f.type === 'text' && acceptsTitle(f) && f.machine_id !== true && f.external_id !== true && !f.app_written) ?? null;

/** サムネイルのフィールドにできる項目（単数の画像の項目） */
export const acceptsImage = (f: FieldDef): f is Extract<FieldDef, { type: 'file' }> => f.type === 'file' && !f.multiple && (!f.accept || f.accept.includes('image'));

/** 一覧、参照の候補、カード、顔の画像に使うサムネイルのフィールド（image_field の項目。なければ null。表示のときに推測しない） */
export function imageFieldOf(collection: Collection): Extract<FieldDef, { type: 'file' }> | null {
  const f = collection.image_field === undefined ? undefined : collection.fields.find((g) => g.key === collection.image_field);
  return f && acceptsImage(f) ? f : null;
}

/** サムネイルのフィールドの推測（最初の単数の画像の項目。表示名のフィールドの推測と同じ時に1回だけ使う） */
export const imageFieldGuessOf = (collection: Pick<Collection, 'fields'>): Extract<FieldDef, { type: 'file' }> | null => collection.fields.find(acceptsImage) ?? null;

/**
 * 表示名とサムネイルのフィールドの推測を書いた定義（宣言のあるもの、推測が当たらないものはそのまま。files は推測しない）
 * - 表示名: リスト形式で、表示名の雛形 label_template の定義のないものだけ（オブジェクト形式は推測しない）
 * - サムネイル: オブジェクト形式も推測する（プレビューが画像の項目を Media にするため）
 */
export function withDisplayFields<T extends Collection>(collection: T): T {
  if (isFilesCollection(collection)) return collection;
  const title = collection.title_field === undefined && collection.label_template === undefined && collection.format !== 'object' ? titleFieldGuessOf(collection) : null;
  const image = collection.image_field === undefined ? imageFieldGuessOf(collection) : null;
  return title || image ? { ...collection, ...(title && { title_field: title.key }), ...(image && { image_field: image.key }) } : collection;
}

/** 本文の項目（最初の本文の種類の項目、なければ null。Markdown、点検、制作の案内、文書の形の編集が読む） */
export const bodyFieldOf = (collection: Collection): RichTextField | null => collection.fields.find((f): f is RichTextField => f.type === 'rich_text') ?? null;

/** 最上位で本文の種類の項目（一覧では取得しない） */
export const richTextFieldsOf = (collection: Collection): RichTextField[] => collection.fields.filter((f): f is RichTextField => f.type === 'rich_text');

/** コレクションの計算の項目（最上位） */
export const computedFieldsOf = (collection: Collection): FieldDef[] => collection.fields.filter((f) => f.computed !== undefined);

/** 追加の依頼ができる参照の項目（参照先が一覧で管理するコレクションで requests の指定があるもの、タグ・分類など） */
export function requestReferencesOf(schema: CollectionSchema, collection: Collection): Extract<FieldDef, { type: 'reference' }>[] {
  const listIds = new Set(schema.collections.filter(isListCollection).map((t) => t.id));
  return collection.fields.filter((f): f is Extract<FieldDef, { type: 'reference' }> => f.type === 'reference' && Boolean(f.requests) && listIds.has(f.to));
}
