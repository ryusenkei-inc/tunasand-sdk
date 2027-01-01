import { instantOf, plainDateOf } from '../../internal/temporal.ts';
import { BRIDGE_APP_PAGE_NAME, BRIDGE_CAN_AREAS, BRIDGE_CHANNEL_KIND, BRIDGE_FILE_AUDIENCES, BRIDGE_SETTINGS_AREAS, type EmbedSlot, isEmbedPath } from './protocol.ts';

/* remote DOM の部品の木
   画面のコードは見えない iframe の中で動き、部品の木の変更を橋渡しの依頼 render で送る。ワークスペースはこの一覧の部品と属性だけを描く
   - 要素は部品の名前（remoteElementOf のカスタム要素）、属性、子、文字だけ。属性は JSON の値だけで、関数はイベントの名前（handler）に置き換える
   - 生の HTML、style、class、任意の URL は属性の型にない。要素の HTML の属性とイベントのリスナーは受けない
   - 画像は許すオリジンの URL と data: の画像、行き先は BridgeTarget、外のページは http と https
   - 運びの形（REMOTE_FORMATS）は規約のバージョンに含める。握手の文脈で host が受ける形を示し、画面の側の SDK が形を選ぶ
   - 名前と属性は意図の名前で付ける（部品は内容の意味、置き場所は `<対象>.<場所か操作>`）。並べ方、色、形、大きさ、積み方の語は名前に入れず、見た目はホストが部品の種類と置かれた場所から決める
   - 同じ意味の属性は全部の部品で同じ名前と形にする: 見出し label、説明の文 description、値 value と onChange、並び items と options と groups、項目の識別子 id、状態の意味 tone、人 { kind, id }、ファイルはファイルの ID、行き先 to、外の URL href、操作 ACTION
   - 操作（ACTION）、行、項目、Card の to と onPress はどちらか1つ（to は host がリンクとして描く）
   - ファイルの入力は host がファイルを選ばせて POST /v0/files で作り、イベントでファイルの ID（外したら null）だけを返す。中身は画面のコードを通らない
   - ListScreen の中の Table は一覧の表で描く。collection（行のコレクションの ID。Row の id はレコードの ID）を渡すと、host がほかのアプリの list.column の列と list.action の操作を足す
   - ListScreen の views は表示の切り替えで、host が一覧の表の上に描く。Row の current は選んだ行（明細の表で右の列に出す行）
   - DetailScreen と ListDetailContent の collection（コレクションの ID か @end_users）と record（レコードの ID）を渡すと、host がその場所のほかのアプリの record.panel を本文の後に足す
   - スロット record.edit（レコードの編集の画面）の RecordEditActions は見出しの公開の操作と帯の知らせ、EditContext は横の欄のタブ（count はタブの件数。この根では label が要る）
   - スロット record.editor（コレクションの編集の画面の本文の全体）の EditorScreen は中央の本文で、EditAttributes は左の列（属性）、EditContext は右の列（編集中のレコードの文脈）。
     見出し、公開の帯、保存の状態は host が描き、編集中の値と保存は host が持つ。EditorScreen の中だけに置ける部品:
     RecordField は項目の標準の入力（本文の項目は host が本文のエディタで描く。placeholder は空の欄の文）、SitePreview はサイトの表示のプレビュー。
     host が編集中のレコードのその項目に結んで描き、値は画面のコードを通らない（変わった値は知らせ values で届く）
   - スロット field.aid（項目の入力の補助）の FieldAidNotes は項目ごとの補助の文（items の field は項目の key、tone の warn は目安を外れた値）。
     host が編集の画面の項目の補足に描き、画面のコードは知らせ values の値が変わるたびに木を替える
   - ListScreen と ListDetailScreen の filters は一覧の絞り込みで、host が絞り込みの枠に描く。DetailScreen と ListDetailContent の views は見出しの下の表示の切り替え
   - ListDetailScreen の ListDetailItem はワークスペースの経路のリンク（to は自分の埋め込みの page。path はメニューのページの下のパス）。押すと host がその経路へ移り、知らせ route でパスを返す
     ListDetailScreen の views は見出しの下の表示の切り替え。ListDetailItem の at は題の右の時刻（meta の代わり）、channel と ListDetailContent の channel はチャネルの種類の印、ListDetailContent の person は題の左の相手、status は詳細の読み込みと失敗
   - CalendarView の移動の行の題、今日、前と次は host が描き、日付を onDateChange に返す。今日は host がプロジェクトの時間帯で決める。categories は予定の分類（キー、名前、件数を並びの順に）で、host が分類の並びの順に色を当て、凡例を描く
   - ファイルの ID で指す画像（Card の file、画像の FileField の値）は、host が見ている人の権限で読んで描く。中身は画面のコードを通らない
   - PaperPreview は紙（A4 の縦）の見た目の枠で、子の部品を紙の幅で組んで枠の幅に縮める。PDF は画面のコードが POST /v0/files:render で作る
   - 部品の選び方の規則は host が属性から決める: Select は候補の数と onQuery で Combobox、説明つきの5つ以下の候補はラジオ、BooleanField は設定の画面と行ではスイッチ、フォームでは確認の印、ShareChart は項目の数でドーナツか横棒
   - グラフはデータが何を表すかで部品を分け、色、軸、大きさはホストが決める: 割合 ShareChart、推移 TrendChart、比較 ComparisonChart、段階 StagesChart。additive は値を足せる量か（区間ごとの件数は足せる、水準は足せない）
   - 日時の表示（Time）の書式は host がワークスペースの規則で付ける: date は暦の日、at は時刻（1週間以内は相対）。両方あれば at、どちらもなければ「—」。曜日は host が暦の日に付ける
   - ドラッグは host が画面ごとに1つの範囲にまとめ、id を持つ部品（List、FieldAssignment の group、FieldPicker）の間で項目を動かす。置いた先の部品の onMove を移動の値（RemoteMove）で呼ぶ。項目の ID は画面の中で一意にする
   - DnsRecords は DNS に入れてほしいレコード（name は完全な名前）とドメインだけを受ける。DNS の事業者の選択、事業者の画面の欄の名前と入れ方、手順は host が描く
   - Flow は段（FlowStep）と分岐（FlowBranch、道は FlowPath）の上から下への流れで、図の並べ方と線は host が描く。道の最後の kind terminal の段は道の終わり
     段を押すと onSelect に段の id、線の上の足す操作（insert）は onInsert に足す場所と選んだ候補（RemoteInsert。path は道の id で、一番上の並びは null）
   - SegmentConditionField はエンドユーザーのセグメントの条件の編集で、host が項目、ラベル、セグメントの名前を引いて描き、編集の途中の条件を onChange に返す
   - ReferenceField は名前で選ぶ1件の参照（to の kind が record はコレクションのレコード、channel はチャネル、end_user はエンドユーザー、account はプロジェクトのアカウント）。候補は host が名前で絞り、選んだ ID（外したら null）を返す
   - EventTypeSelect は出来事の種類の選択で、host が出来事の一覧と名前を引き、選んだ種類（RemoteEventType。外したら null）を返す。personal は人の決まる出来事だけを候補にする
   - PublicPreview は Web サイトのチャネル channel の公開の画面の表示で、host が全画面で開き、閉じると onClose を呼ぶ。path はサイトの中の道筋（既定は /）
     person のエンドユーザーとしてサイトの公開中の版を読み取りだけで見せる（person がなければ host が見る人を選ばせる。表示は操作の履歴に残る）。version はサイトのコードの版のプレビュー（アプリのバージョンの ID）で、person と併せない。action は下端の操作
   - ダイアログで開くスロット（list.action、dialog、channel.create、channel.delete、record.create、record.delete と openDialog）の根の Dialog は、host のダイアログの枠の見出し（label）、進み具合（progress）、
     下端の操作（submit、back は前の段へ、actions は副の操作）になる。取り消しと大きさは host が決める（Form だけは小、表、差分、紙を含むと大）。根の Form の submit も下端の実行の操作になり、実行のボタンを本文に置かない。枠の閉じるは host が描き、閉じた値は null
   - SettingsSection の save と status は節の保存と読み込みで、host が節の保存を画面の1つの保存の帯にまとめる。
     設定のページの節（マニフェストの settings の area app）は SettingsSection を根に、host がアプリの設定のページのマニフェストの設定の欄の後に描く
   - 入力の値（TextField、LongTextField、MessageComposer の value）は REMOTE_TREE_LIMIT.input まで。maxLength は入力の字数の上限
   - DetailScreen、EditScreen、SettingsScreen、ListDetailScreen の back は見出しの戻る（親の画面。ListDetailContent の一覧へ戻るは host が描く）。Text の kind code は機械の文字（コマンド、ホスト名、ログ）、note は補足の文
   - record.tab の根の DetailScreen と EditScreen の見出しの戻るとタブは host がレコードの画面の見出しから写し、木の back と views は使わない。
     根の Section は host が登録の表示名の見出しの詳細に包む。エンドユーザーの詳細の見出しは詳細が持ち、DetailScreen の見出しを描かない
   - DescriptionList の行の値は state、日時（at か date）、リンク（to か href の value）、value の順に1つを描き、どれもなければ「—」。copy は host が value を写して知らせる
   - NumberField の値は数（空は value なし、onChange は null）。format の count は整数、money はプロジェクトの通貨の最小の単位の整数（欄は通貨の額）、percent は百分率の数。
     unit は欄の後の単位の文字（money は host が通貨を出す）。min と max は値と同じ単位で、外れた値は error で示す
   - Table の列の sortable は見出しで並べ替えられる列で、host が見出しを押すと onSort を並べ替え（RemoteSort）で呼ぶ。行を並べるのは画面のコードで、sort は今の並べ替え。numeric は数値の列で、host が右に揃えて数値の書式の規則を当てる
   - Section の status は部分の読み込みと失敗で、host が見出しを残して本文の代わりに読み込み中か失敗を描く。Section の actions は見出しの右の操作
   - Identity は人の名前とアバターで、host が person の名前とアイコンを引いて描く（引けない人は name、どちらもなければ名前なし）。link はエンドユーザーの詳細へのリンク。アプリは名前の文字を作らない
     Select の候補の person は候補の人で、host が候補にアバターを付け、検索できる選択で描く
   - TextField と LongTextField の inserts は差し込み（{{key}} など）で、host が欄の横の操作で選んだ value をカーソルの位置へ入れ、onChange で返す
   - Steps の段の state は段ごとの状態（未、今、確認中、済み、要修正）、note は状態の補足。state のない Steps は current の前を済み、後を未にする。Section の state は見出しの横の札
   - ImageRegions は画像（file のファイルの ID）の上の領域で、items の x、y、width、height は画像の幅と高さに対する 0〜1 の割合。押すと onSelect に領域の id、selected は選んだ領域
     file がなければ ratio（既定は 16:9）の空の枠に領域を描く（画像の登録の前）。Select の候補の regions と ratio は候補の領域の図で、host が候補に図を付け、検索できる選択で描く
     画像の FileField は ratio がなければ recommended の縦横の比の枠に画像を出す
   - FileField は大きなファイル、動画（video）、音声（audio）も受ける。送る処理は host の送信の列で、進み、取り消し、再開は host が送信のトレイに描く。maxBytes は受ける大きさの上限（プランの上限の内）
     画面のコードへは、バイトごとの進みを送らず、送信の状態の出来事 onUpload（RemoteUpload）と、送り終えたファイルの ID の onChange だけを返す。multiple は values（今のファイルの ID）と onChange（全部のファイルの ID）で受ける
   - Time の scheduled は予定の時刻で、今日は時刻だけ、ほかの日は日時を描く。Section と ListItem の category は題の左の色の印（CalendarView の categories の分類の id）
     CalendarView の empty は予定のないときの空の状態で、host が本文の代わりに描く（empty がなければ空の暦を描く）
   - DashboardScreen の filters は見出しの下の絞り込み（期間など）、views は見出しの下の表示の切り替え。値は画面のコードが持ち、節の中身を替える
     primary は見出しの主の操作、actions は見出しの副の操作。DashboardSection の wide は節の幅いっぱい（ほかは2列）
   - 大きな一覧は部品の側でページ送り（行は REMOTE_TREE_LIMIT.rows まで）にし、全件を木に入れない */

/** 運びの形（remote-dom-1 は @remote-dom/core 1.x の変更の記録。host は記録を当てた後の木の全体を検査してから描く） */
export const REMOTE_FORMATS = ['remote-dom-1'] as const;

/** 運びの形 */
export type RemoteFormat = (typeof REMOTE_FORMATS)[number];

/** 属性の値（JSON の値だけ） */
export type RemoteValue = null | boolean | number | string | readonly RemoteValue[] | Readonly<{ [key: string]: RemoteValue }>;

/** 部品の木の要素（type は部品の名前、子は要素か文字） */
export type RemoteNode = Readonly<{ type: string; props: Readonly<Record<string, RemoteValue>>; children: readonly RemoteChild[] }>;

/** 部品の木の子 */
export type RemoteChild = RemoteNode | string;

/** ドラッグの移動（item を list の index の位置へ。index は動かす項目を除いた並びの位置） */
export type RemoteMove = Readonly<{ item: string; list: string; index: number }>;

/** 表の並べ替え（id は列の id、desc は降順） */
export type RemoteSort = Readonly<{ id: string; desc: boolean }>;

/** 流れに足す場所と選んだ候補（path は道の id で、一番上の並びは null。index はその並びの何番目の前か） */
export type RemoteInsert = Readonly<{ option: string; path: string | null; index: number }>;

/** セグメントの条件（op は全部か、どれか。items は条件か条件の組で、形はセグメントの条件と同じ） */
export type RemoteCondition = Readonly<{ op: 'all' | 'any'; items: readonly RemoteValue[] }>;

/** 出来事の種類（activity はアクティビティの記録の種類で、ほかの出来事にはない） */
export type RemoteEventType = Readonly<{ type: string; activity?: string }>;

/** ファイルの入力の送信の状態の出来事（file は送っているファイルで、id は done のときだけ。failure は failed のときの失敗のコード。バイトごとの進みは返さない） */
export type RemoteUpload = Readonly<{ state: 'uploading' | 'processing' | 'done' | 'failed' | 'canceled'; file: Readonly<{ name: string; size: number; id: string | null }>; failure: string | null }>;

/** 部品のイベントで画面のコードに返す値（入力の文字、選んだキー、ドラッグの移動、流れに足す場所、条件、出来事の種類、並べ替え、ファイルの送信の状態、押した操作は null） */
export type RemoteEventValue = null | boolean | number | string | readonly string[] | RemoteMove | RemoteInsert | RemoteCondition | RemoteEventType | RemoteSort | RemoteUpload;

/**
 * 木の上限（超えた木は描かず、依頼を too_large で返す）
 * - bytes は木と1回の依頼の変更の記録の JSON の文字数、text は1つの文字の値の長さ、input は入力の値の文字の長さ（項目と設定の文の上限まで）
 * - rows は表と並びの1つの親の子の数、points はグラフの1つの系列の点の数
 */
export const REMOTE_TREE_LIMIT = { nodes: 3000, depth: 32, bytes: 512_000, text: 4000, input: 20_000, rows: 100, options: 200, points: 400 } as const satisfies Readonly<Record<string, number>>;

/** 画面の側が変更を送る間隔の下限（同じ間隔の変更は1回にまとめる） */
export const REMOTE_FRAME_MS = 16;

const ELEMENT_PREFIX = 'tunasand-';

/** 部品のカスタム要素の名前（ListScreen は tunasand-list-screen） */
export const remoteElementOf = (name: RemoteComponentName): string => `${ELEMENT_PREFIX}${name.replace(/[A-Z]/g, (c, i: number) => `${i ? '-' : ''}${c.toLowerCase()}`)}`;

/** カスタム要素の名前の部品（一覧にない要素は null） */
export const remoteComponentOf = (element: string): RemoteComponentName | null => ELEMENT_NAMES.get(element) ?? null;

/**
 * 属性の型
 * - text: 文字（REMOTE_TREE_LIMIT.text まで）、input: 入力の値の文字（REMOTE_TREE_LIMIT.input まで）、key: 行と選択肢のキー（1〜128字の英数字と - _ . :）
 * - event: イベントの名前（画面の側の SDK が振る。key と同じ形）
 * - image: 画像の URL（host が許すオリジンの http と https か data: の画像）
 * - href: 外のページの URL（http と https、開くのは橋渡しの open と同じ確認の後）
 * - target: ワークスペースの中の行き先（BridgeTarget）
 * - date: 暦の日（YYYY-MM-DD）、instant: UTC の時刻（YYYY-MM-DDTHH:MM[:SS[.sss]]Z）。壁時計との変換は host がプロジェクトの時間帯で行う
 * - time: 壁時計の時刻（HH:MM。日付と時間帯を持たない毎日の時刻）
 * - path: メニューのページの下のパス（isEmbedPath。橋渡しの history と同じ形）
 * - place: パネルの場所（コレクションの ID か @end_users）
 * - shape の exclusive は同時に持てない属性の組（組ごとに1つまで）、oneOf はどれか1つだけを持つ属性の組（組ごとにちょうど1つ）
 * - condition: セグメントの条件（RemoteCondition。条件の中身は保存の時にサーバーが確かめる）
 */
export type RemotePropType =
  | 'text'
  | 'input'
  | 'key'
  | 'number'
  | 'boolean'
  | 'event'
  | 'image'
  | 'href'
  | 'target'
  | 'date'
  | 'instant'
  | 'time'
  | 'path'
  | 'place'
  | 'condition'
  | Readonly<{ enum: readonly string[] }>
  | Readonly<{ list: RemotePropType; max: number }>
  | Readonly<{ shape: Readonly<Record<string, RemotePropType>>; required?: readonly string[]; exclusive?: readonly (readonly string[])[]; oneOf?: readonly (readonly string[])[] }>;

/**
 * 部品の定義
 * - children: none は子なし、text は文字だけ、nodes は部品と文字、配列は子に置ける部品の名前（rows は子の数の上限が REMOTE_TREE_LIMIT.rows）
 * - slots: children のほかに直下だけに置ける部品（Dialog、EditAttributes、EditContext、ListDetailContent、MessageLog、MessageComposer。本文の nodes には置けない）
 */
export type RemoteComponent = Readonly<{
  props: Readonly<Record<string, RemotePropType>>;
  required?: readonly string[];
  children: 'none' | 'text' | 'nodes' | readonly string[];
  slots?: readonly string[];
  rows?: boolean;
  exclusive?: readonly (readonly string[])[];
  oneOf?: readonly (readonly string[])[];
}>;


const TONES = { enum: ['neutral', 'info', 'success', 'warn', 'danger'] } as const;

/** DnsRecords のレコードの種類 */
export const REMOTE_DNS_RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'CAA'] as const;
const STATUS = { enum: ['loading', 'ready', 'error'] } as const;
/**
 * 操作（ボタン、見出しの操作、メニューの項目で共通。danger は危険な操作、reason は無効の理由で、押せない操作の横に出す）
 * - onPress は押したときの処理、to は開く先（host がリンクとして描く）。どちらか1つ
 * - requires は操作に要る領域（橋渡しの can と同じ）。見ている人が持たなければ host が無効にし、reason がなければ標準の理由を出す
 */
const ACTION = { shape: { label: 'text', onPress: 'event', to: 'target', disabled: 'boolean', pending: 'boolean', danger: 'boolean', reason: 'text', requires: { enum: BRIDGE_CAN_AREAS } }, required: ['label'], oneOf: [['onPress', 'to']] } as const;
const OPTION = { shape: { value: 'key', label: 'text', description: 'text' }, required: ['value', 'label'] } as const;
/** 人の参照（host が名前とアバターを描く。end_user はエンドユーザー、account はプロジェクトのアカウント） */
const PERSON = { shape: { kind: { enum: ['end_user', 'account'] }, id: 'key' }, required: ['kind', 'id'] } as const;
/** 画像の入力の比率 */
export const REMOTE_IMAGE_RATIOS = ['1:1', '4:3', '3:2', '16:9', '3:1'] as const;
const list = <const T extends RemotePropType>(of: T, max: number = REMOTE_TREE_LIMIT.options) => ({ list: of, max }) as const;
/** 画像の上の領域の位置と大きさ（画像の幅と高さに対する 0〜1 の割合） */
const REGION_BOX = { x: 'number', y: 'number', width: 'number', height: 'number' } as const;
/** 選択の候補（description は名前の下の補足、group は続く候補の見出し、tone は候補が表す状態で、host が選んだ候補の状態の札を欄に出す。regions は候補の領域の図で、ratio の枠に領域を描く） */
const SELECT_OPTION = { shape: { value: 'key', label: 'text', description: 'text', group: 'text', tone: TONES, person: PERSON, regions: list({ shape: REGION_BOX, required: ['x', 'y', 'width', 'height'] }, 20), ratio: { enum: REMOTE_IMAGE_RATIOS } }, required: ['value', 'label'] } as const;
/** 戻る先（親の画面。to はワークスペースの中の行き先、path はメニューのページの下のパスで、どちらか1つ） */
const BACK = { shape: { label: 'text', to: 'target', path: 'path' }, required: ['label'] } as const;
/** 空の状態（action は空から抜ける操作。チャネルをつなぐなど） */
const EMPTY = { shape: { label: 'text', description: 'text', action: ACTION }, required: ['label'] } as const;
/** 状態の札（中身はシステムが決める状態） */
const STATE = { shape: { label: 'text', tone: TONES }, required: ['label'] } as const;
/** 値のリストの行（value は文字。state は札、at と date は日時、to と href は value のリンク。copy は value を写すボタン） */
const DESCRIPTION_ITEM = { shape: { label: 'text', value: 'text', state: STATE, at: 'instant', date: 'date', to: 'target', href: 'href', copy: 'boolean' }, required: ['label'] } as const;
/** 表示の切り替えの項目（count は件数の札） */
const TAB = { shape: { value: 'key', label: 'text', count: 'number' }, required: ['value', 'label'] } as const;
const PAGING = { shape: { start: 'number', end: 'number', total: 'number', onPrevious: 'event', onNext: 'event' }, required: ['start', 'end'] } as const;
const SAVE = { shape: { dirty: 'boolean', pending: 'boolean', failed: 'boolean', onSave: 'event', onDiscard: 'event' }, required: ['dirty', 'onSave', 'onDiscard'] } as const;
/** ファイルの入力で受ける種類（host が選ぶ画面の候補に写す。中身の判定はサーバー） */
export const REMOTE_FILE_KINDS = ['image', 'pdf', 'csv', 'text', 'zip', 'office', 'video', 'audio'] as const;
/** 数値の書式（host が書式を付ける。money はプロジェクトの通貨） */
const FORMAT = { enum: ['count', 'money', 'percent', 'bytes'] } as const;
/** グラフの項目（割合、段階） */
const ITEM = { shape: { id: 'key', label: 'text', value: 'number' }, required: ['id', 'label', 'value'] } as const;
/** 系列（value のない点は値なしで、推移の折れ線はそこで切れる。x は推移では暦の日か月、比較では分類の名前） */
const SERIES = { shape: { id: 'key', label: 'text', points: { list: { shape: { x: 'text', value: 'number' }, required: ['x'] }, max: REMOTE_TREE_LIMIT.points } }, required: ['id', 'label', 'points'] } as const;
/**
 * 一覧の行の選択（values は選んだ行の ID で、選択の状態は画面のコードが持つ。onChange の値は選んだ行の ID の並び）
 * - actions は選んだ行のまとめての操作。ListScreen の collection の list.action は host が足し、済んだら onActionDone
 * - collection の一覧は、actions も collection の list.action もなければ host が行の選択を出さない（画面のコードはほかのアプリの操作の有無を知らなくてよい）
 */
const SELECTION = { shape: { values: { list: 'key', max: REMOTE_TREE_LIMIT.options }, onChange: 'event', actions: { list: ACTION, max: 3 }, onActionDone: 'event' }, required: ['values', 'onChange'] } as const;
/** 帯の知らせ（重い順に host が並べる） */
const NOTICE = { shape: { id: 'key', tone: { enum: ['info', 'warn', 'danger'] }, label: 'text', description: 'text' }, required: ['id', 'tone', 'label'] } as const;
/** 検索の欄 */
const SEARCH = { shape: { value: 'text', placeholder: 'text', onChange: 'event' }, required: ['onChange'] } as const;
/** 絞り込みの候補（count は件数） */
const FILTER_OPTION = { shape: { value: 'key', label: 'text', count: 'number' }, required: ['value', 'label'] } as const;
/**
 * 一覧の絞り込み（all はすべての文字）
 * - 1つの選択: 値は value（なしはすべて）、onChange は選んだキーで、すべては空の文字
 * - multiple: 値は values（なしはすべて）、onChange は選んだキーの並びで、すべては空の並び
 */
const FILTER = { shape: { id: 'key', label: 'text', all: 'text', multiple: 'boolean', value: 'key', values: { list: 'key', max: REMOTE_TREE_LIMIT.options }, options: { list: FILTER_OPTION, max: REMOTE_TREE_LIMIT.options }, onChange: 'event' }, required: ['id', 'label', 'options', 'onChange'] } as const;
/** 一覧の絞り込みの並び */
const FILTERS = { list: FILTER, max: 6 } as const;
/** 進捗の印（done は済み、partial は途中、none は未着手） */
export const REMOTE_MARK_STATES = ['done', 'partial', 'none'] as const;
/** カレンダーの表示 */
export const REMOTE_CALENDAR_MODES = ['day', 'week', 'month', 'list'] as const;
/**
 * カレンダーの予定（category は CalendarView の categories の id、description は札の補足で行は改行で区切る、person は右の人、group は日の表示の列のキー、to は押したときの行き先）
 * - 終日の予定は date と endDate（暦の日）、時刻つきの予定は at と endAt（UTC の時刻）。どちらもない予定は描かない
 */
const CALENDAR_EVENT = { shape: { id: 'key', category: 'key', label: 'text', description: 'text', person: PERSON, group: 'key', date: 'date', endDate: 'date', at: 'instant', endAt: 'instant', to: 'target' }, required: ['id', 'label'] } as const;
/** パターンの直下に置ける部品（ダイアログは木に1つまで） */
const OVERLAYS = ['Dialog'] as const;
const FIELD = { label: 'text', description: 'text', error: 'text', required: 'boolean', disabled: 'boolean' } as const;
/** 文字の入力の差し込み（items の value をカーソルの位置へ入れる。label は差し込みの操作の名前） */
const INSERTS = { shape: { label: 'text', items: { list: { shape: { value: 'text', label: 'text' }, required: ['value', 'label'] }, max: 50 } }, required: ['items'] } as const;
/** 記録に添えたファイル（file と poster はファイルの ID。host が画像を拡大し、動画を再生し、スタンプは札にする。status の loading は取り込み中、error は取得の失敗） */
const LOG_FILE = { shape: { kind: { enum: ['image', 'video', 'sticker'] }, status: STATUS, file: 'key', poster: 'key', durationMs: 'number' }, required: ['kind', 'status'] } as const;
/** 記録の本文の下のカード（送ったリンク、フォームの回答。items は問いと答え、link は開く行き先） */
const LOG_CARD = { shape: { label: 'text', description: 'text', items: list({ shape: { label: 'text', value: 'text' }, required: ['label', 'value'] }, 30), link: { shape: { label: 'text', to: 'target' }, required: ['label', 'to'] } } } as const;
/**
 * 記録の行（host が時刻から日付の区切りを出し、同じ人の続きを詰める）
 * - kind: message は送受信の本文、change は状態の変更などの内部の動き、note は内部のメモ
 * - person は書いた人（ない行は name を出す）、auto は自動の送信、meta は時刻の後の補足（送ったチャネル、送信の結果）、text は本文
 * - files は本文の上の画像、動画、スタンプ、card は本文の下のカード
 */
const LOG_ITEM = { shape: { id: 'key', kind: { enum: ['message', 'change', 'note'] }, at: 'instant', person: PERSON, name: 'text', auto: 'boolean', meta: 'text', text: 'text', files: list(LOG_FILE, 4), card: LOG_CARD }, required: ['id', 'kind', 'at'] } as const;
/** 表示の切り替え（部品の ViewSwitch と、一覧と詳細の views） */
const VIEWS = { label: 'text', value: 'key', options: list(TAB, 10), onChange: 'event' } as const;
const VIEWS_PROP = { shape: VIEWS, required: ['label', 'options', 'onChange'] } as const;
/** 項目を押したときのメニュー */
const MENU = list(ACTION, 10);
/** ドラッグで置ける並び（ない項目はどの並びにも置ける） */
const ACCEPTS = list('key', 8);
/** 項目の割り当ての札（reason は外せない理由） */
const CHIP = { shape: { id: 'key', label: 'text', description: 'text', reason: 'text', accepts: ACCEPTS, menu: MENU }, required: ['id', 'label'] } as const;
/** 項目の割り当ての役（id は並びの ID。max に届いた役には置けず、reason の文を出す） */
const SHELF = { shape: { id: 'key', label: 'text', empty: EMPTY, max: 'number', reason: 'text', items: list(CHIP, 50), actions: list(ACTION, 10) }, required: ['id', 'label', 'empty', 'items'] } as const;
/** 項目の一覧の項目（placed は置いた役の名前、reason はドラッグできない理由、group はまとまりの中の小見出し） */
const PICKER_FIELD = { shape: { id: 'key', label: 'text', description: 'text', group: 'text', reason: 'text', placed: list('text', 4), accepts: ACCEPTS, menu: MENU }, required: ['id', 'label'] } as const;
/** 項目の一覧のまとまり（reason はまとまりの項目を使えない理由） */
const PICKER_GROUP = { shape: { id: 'key', label: 'text', description: 'text', reason: 'text', items: list(PICKER_FIELD) }, required: ['id', 'label', 'items'] } as const;
/** 推移と比較の系列の数の上限 */
const SERIES_MAX = 6;

/** 画面の本文に置く部品（パターンと根だけの部品を除く） */
const BODY = 'nodes' as const;

/**
 * 公開の部品の一覧（パターンと、操作と入力、案内と状態、面と枠の部品。上の帯、検索のパレット、トースト、危険の確認は開かない）
 * - 知らせと確認は橋渡しの依頼（toast、confirm）で行う
 * - ListItem の子の List は REMOTE_STACK_DEPTH の段まで
 * - 名前と属性の追加は同じ版で行い、名前、属性、意味の変更と削除は BRIDGE_VERSION を上げる
 */
export const REMOTE_COMPONENTS = {
  ListScreen: { props: { label: 'text', primary: ACTION, status: STATUS, empty: EMPTY, search: SEARCH, filters: FILTERS, paging: PAGING, filtered: 'boolean', onClearFilter: 'event', collection: 'key', selection: SELECTION, actions: list(ACTION, 3), views: VIEWS_PROP }, required: ['label', 'empty'], children: BODY, slots: OVERLAYS },
  DetailScreen: { props: { label: 'text', back: BACK, state: STATE, status: STATUS, primary: ACTION, actions: list(ACTION, 3), views: VIEWS_PROP, collection: 'place', record: 'key' }, required: ['label'], children: BODY, slots: OVERLAYS },
  ListDetailScreen: { props: { label: 'text', back: BACK, primary: ACTION, actions: list(ACTION, 3), status: STATUS, empty: EMPTY, search: SEARCH, filters: FILTERS, paging: PAGING, filtered: 'boolean', onClearFilter: 'event', views: VIEWS_PROP }, required: ['label', 'empty'], children: ['ListDetailItem'], slots: [...OVERLAYS, 'ListDetailContent'], rows: true },
  ListDetailItem: { props: { id: 'key', to: 'target', label: 'text', description: 'text', meta: 'text', state: STATE, current: 'boolean', person: PERSON, unread: 'boolean', at: 'instant', channel: 'key' }, required: ['id', 'to', 'label'], children: 'none' },
  ListDetailContent: { props: { label: 'text', state: STATE, status: STATUS, person: PERSON, channel: 'key', actions: list(ACTION, 3), views: VIEWS_PROP, collection: 'place', record: 'key' }, required: ['label'], children: BODY, slots: ['MessageLog', 'MessageComposer'] },
  MessageLog: { props: { label: 'text', items: list(LOG_ITEM, REMOTE_TREE_LIMIT.rows), empty: EMPTY, onOlder: 'event', onNewer: 'event' }, required: ['label', 'items'], children: 'none' },
  MessageComposer: { props: { label: 'text', value: 'input', placeholder: 'text', maxLength: 'number', onChange: 'event', submit: ACTION, channel: { shape: { label: 'text', value: 'key', options: list(SELECT_OPTION, 20), onChange: 'event' }, required: ['label', 'options', 'onChange'] }, actions: list(ACTION, 3) }, required: ['label', 'onChange', 'submit'], children: 'none' },
  EditScreen: { props: { label: 'text', back: BACK, state: STATE, status: STATUS, primary: ACTION, save: SAVE, actions: list(ACTION, 6), notices: list(NOTICE, 5) }, required: ['label'], children: BODY, slots: [...OVERLAYS, 'EditAttributes', 'EditContext'] },
  EditAttributes: { props: {}, children: BODY },
  EditContext: { props: { label: 'text', count: 'number' }, children: BODY, slots: OVERLAYS },
  SettingsScreen: { props: { label: 'text', back: BACK, status: STATUS, save: SAVE }, required: ['label'], children: ['SettingsSection'], slots: OVERLAYS },
  SettingsSection: { props: { id: 'key', label: 'text', status: STATUS, save: SAVE }, required: ['id', 'label'], children: BODY, slots: OVERLAYS },
  DashboardScreen: { props: { label: 'text', primary: ACTION, actions: list(ACTION, 3), empty: EMPTY, filters: FILTERS, views: VIEWS_PROP }, required: ['label', 'empty'], children: ['DashboardSection'], slots: OVERLAYS },
  DashboardSection: { props: { label: 'text', status: STATUS, wide: 'boolean' }, required: ['label'], children: BODY },
  RecordEditActions: { props: { primary: ACTION, actions: list(ACTION, 6), notices: list(NOTICE, 5) }, children: 'none', slots: OVERLAYS },
  EditorScreen: { props: {}, children: BODY, slots: [...OVERLAYS, 'EditAttributes', 'EditContext'] },
  RecordField: { props: { field: 'key', placeholder: 'text' }, required: ['field'], children: 'none' },
  SitePreview: { props: {}, children: 'none' },
  FieldAidNotes: { props: { items: list({ shape: { field: 'key', description: 'text', tone: { enum: ['warn'] } }, required: ['field', 'description'] }, 100) }, required: ['items'], children: 'none' },
  Dialog: { props: { label: 'text', progress: 'text', submit: ACTION, back: ACTION, actions: list(ACTION, 3), onClose: 'event' }, required: ['label', 'onClose'], children: ['Form'] },

  Button: { props: { label: 'text', to: 'target', onPress: 'event', disabled: 'boolean', pending: 'boolean', danger: 'boolean', reason: 'text', requires: { enum: BRIDGE_CAN_AREAS } }, required: ['label'], children: 'none', oneOf: [['onPress', 'to']] },
  TextField: { props: { ...FIELD, value: 'input', placeholder: 'text', maxLength: 'number', inserts: INSERTS, onChange: 'event' }, required: ['onChange'], children: 'none' },
  LongTextField: { props: { ...FIELD, value: 'input', placeholder: 'text', maxLength: 'number', inserts: INSERTS, readOnly: 'boolean', onChange: 'event' }, required: ['onChange'], children: 'none' },
  DateField: { props: { ...FIELD, value: 'date', min: 'date', max: 'date', onChange: 'event' }, required: ['onChange'], children: 'none' },
  DateTimeField: { props: { ...FIELD, value: 'instant', min: 'instant', max: 'instant', onChange: 'event' }, required: ['onChange'], children: 'none' },
  NumberField: { props: { ...FIELD, value: 'number', min: 'number', max: 'number', unit: 'text', format: { enum: ['count', 'money', 'percent'] }, placeholder: 'text', onChange: 'event' }, required: ['onChange'], children: 'none' },
  TimeField: { props: { ...FIELD, value: 'time', onChange: 'event' }, required: ['onChange'], children: 'none' },
  FileField: { props: { ...FIELD, accept: list({ enum: REMOTE_FILE_KINDS }, REMOTE_FILE_KINDS.length), audience: { enum: BRIDGE_FILE_AUDIENCES }, maxBytes: 'number', multiple: 'boolean', value: 'key', values: list('key', REMOTE_TREE_LIMIT.options), ratio: { enum: REMOTE_IMAGE_RATIOS }, recommended: { shape: { width: 'number', height: 'number' }, required: ['width', 'height'] }, onChange: 'event', onUpload: 'event' }, required: ['accept', 'audience', 'onChange'], children: 'none' },
  Select: { props: { ...FIELD, value: 'key', multiple: 'boolean', values: list('key', REMOTE_TREE_LIMIT.options), options: list(SELECT_OPTION), placeholder: 'text', clearable: 'boolean', onChange: 'event', onQuery: 'event', onMore: 'event' }, required: ['options', 'onChange'], children: 'none' },
  BooleanField: { props: { label: 'text', description: 'text', error: 'text', value: 'boolean', disabled: 'boolean', onChange: 'event' }, required: ['label', 'onChange'], children: 'none' },
  SecretField: { props: { label: 'text', description: 'text', secret: 'key', disabled: 'boolean', onChange: 'event' }, required: ['label', 'secret'], children: 'none' },
  SearchField: { props: { value: 'text', placeholder: 'text', onChange: 'event' }, required: ['onChange'], children: 'none' },
  Form: { props: { submit: ACTION }, children: BODY },

  ViewSwitch: { props: VIEWS, required: ['label', 'options', 'onChange'], children: 'none' },
  State: { props: { label: 'text', tone: TONES }, required: ['label'], children: 'none' },
  Identity: { props: { person: PERSON, name: 'text', description: 'text', link: 'boolean' }, children: 'none' },
  Tag: { props: { label: 'text' }, required: ['label'], children: 'none' },
  Notice: { props: { tone: TONES, label: 'text', description: 'text', action: ACTION }, required: ['description'], children: 'none' },
  Flow: { props: { label: 'text', selected: 'key', onSelect: 'event', insert: { shape: { label: 'text', options: list(OPTION, 12), onInsert: 'event' }, required: ['label', 'options', 'onInsert'] } }, required: ['label', 'onSelect'], children: ['FlowStep', 'FlowBranch'], rows: true },
  FlowStep: { props: { id: 'key', kind: { enum: ['step', 'terminal'] }, label: 'text', summary: 'text', note: 'text', problem: 'text', link: 'text' }, required: ['id', 'label'], children: 'none' },
  FlowBranch: { props: { id: 'key', label: 'text', summary: 'text', note: 'text', problem: 'text', link: 'text' }, required: ['id', 'label'], children: ['FlowPath'] },
  FlowPath: { props: { id: 'key', label: 'text' }, required: ['id', 'label'], children: ['FlowStep', 'FlowBranch'], rows: true },
  SegmentConditionField: { props: { label: 'text', value: 'condition', onChange: 'event' }, required: ['label', 'value', 'onChange'], children: 'none' },
  ReferenceField: { props: { ...FIELD, to: { shape: { kind: { enum: ['record', 'channel', 'end_user', 'account'] }, collection: 'key', channelKind: 'key' }, required: ['kind'] }, value: 'key', except: 'key', placeholder: 'text', onChange: 'event' }, required: ['to', 'onChange'], children: 'none' },
  EventTypeSelect: { props: { ...FIELD, value: { shape: { type: 'key', activity: 'key' }, required: ['type'] }, personal: 'boolean', placeholder: 'text', onChange: 'event' }, required: ['onChange'], children: 'none' },
  PublicPreview: { props: { channel: 'key', path: 'text', person: { shape: { kind: { enum: ['end_user'] }, id: 'key' }, required: ['kind', 'id'] }, version: 'key', action: ACTION, onClose: 'event' }, required: ['channel', 'onClose'], children: 'none' },
  DnsRecords: { props: { domain: 'text', records: list({ shape: { type: { enum: REMOTE_DNS_RECORD_TYPES }, name: 'text', value: 'text' }, required: ['type', 'name', 'value'] }, 20) }, required: ['domain', 'records'], children: 'none' },
  EmptyState: { props: { label: 'text', description: 'text', action: ACTION }, required: ['label'], children: 'none' },
  Disclosure: { props: { label: 'text', open: 'boolean' }, required: ['label'], children: BODY },
  Marks: { props: { label: 'text', items: list({ enum: REMOTE_MARK_STATES }, REMOTE_TREE_LIMIT.rows), legend: list({ shape: { value: { enum: REMOTE_MARK_STATES }, label: 'text' }, required: ['value', 'label'] }, REMOTE_MARK_STATES.length) }, required: ['label', 'items'], children: 'none' },
  Steps: { props: { label: 'text', items: list({ shape: { id: 'key', label: 'text', state: { enum: ['todo', 'current', 'checking', 'done', 'error'] }, note: 'text' }, required: ['id', 'label'] }, 12), current: 'key' }, required: ['label', 'items'], children: 'none' },
  Meter: { props: { label: 'text', value: 'number', max: 'number', warnAt: 'number', format: FORMAT, unit: 'text' }, required: ['label', 'value', 'max'], children: 'none' },
  Link: { props: { label: 'text', to: 'target', href: 'href' }, required: ['label'], children: 'none' },
  Time: { props: { date: 'date', at: 'instant', scheduled: 'boolean' }, children: 'none' },

  Section: { props: { label: 'text', state: STATE, category: 'key', action: ACTION, actions: list(ACTION, 3), status: STATUS }, children: BODY, slots: OVERLAYS },
  Text: { props: { kind: { enum: ['unnamed', 'code', 'note'] } }, children: 'text' },
  Image: { props: { src: 'image', label: 'text' }, required: ['src', 'label'], children: 'none' },
  CardGroup: { props: {}, children: ['Card'], rows: true },
  Card: { props: { label: 'text', description: 'text', state: STATE, meta: 'text', file: 'key', action: ACTION, to: 'target', onPress: 'event' }, required: ['label'], children: 'none', exclusive: [['onPress', 'to']] },
  ImageRegions: { props: { label: 'text', file: 'key', ratio: { enum: REMOTE_IMAGE_RATIOS }, items: list({ shape: { id: 'key', label: 'text', ...REGION_BOX }, required: ['id', 'label', 'x', 'y', 'width', 'height'] }, 20), selected: 'key', onSelect: 'event' }, required: ['label', 'items'], children: 'none' },
  PaperPreview: { props: { label: 'text' }, required: ['label'], children: BODY },
  Stat: { props: { label: 'text', value: 'text', unit: 'text', description: 'text', delta: 'number', deltaFormat: { enum: [...FORMAT.enum, 'ratio'] }, deltaLabel: 'text', better: { enum: ['up', 'down', 'none'] }, trend: list('number', REMOTE_TREE_LIMIT.rows) }, required: ['label', 'value'], children: 'none' },
  StatGroup: { props: {}, children: ['Stat'] },
  ShareChart: { props: { label: 'text', items: list(ITEM, REMOTE_TREE_LIMIT.rows), format: FORMAT, unit: 'text' }, required: ['label', 'items'], children: 'none' },
  TrendChart: { props: { label: 'text', x: { enum: ['day', 'month'] }, series: list(SERIES, SERIES_MAX), compare: SERIES, additive: 'boolean', partialThrough: 'date', format: FORMAT, unit: 'text' }, required: ['label', 'series'], children: 'none' },
  ComparisonChart: { props: { label: 'text', series: list(SERIES, SERIES_MAX), additive: 'boolean', format: FORMAT, unit: 'text' }, required: ['label', 'series'], children: 'none' },
  StagesChart: { props: { label: 'text', items: list(ITEM, 8), format: FORMAT, unit: 'text' }, required: ['label', 'items'], children: 'none' },
  Table: { props: { label: 'text', columns: list({ shape: { id: 'key', label: 'text', numeric: 'boolean', sortable: 'boolean' }, required: ['id', 'label'] }, 20), sort: { shape: { id: 'key', desc: 'boolean' }, required: ['id'] }, onSort: 'event' }, required: ['label', 'columns'], children: ['Row'], rows: true },
  Row: { props: { id: 'key', label: 'text', current: 'boolean', to: 'target', onPress: 'event', menu: list(ACTION, 10) }, required: ['id'], children: ['Cell'], exclusive: [['onPress', 'to']] },
  Cell: { props: {}, children: BODY },
  List: { props: { id: 'key', label: 'text', onMove: 'event' }, children: ['ListItem'], rows: true },
  ListItem: { props: { id: 'key', label: 'text', description: 'text', category: 'key', accepts: ACCEPTS, to: 'target', onPress: 'event', menu: MENU }, required: ['id', 'label'], children: ['List'], exclusive: [['onPress', 'to']] },
  FieldAssignment: { props: { groups: list(SHELF, 4), description: 'text', onMove: 'event', onRemove: 'event' }, required: ['groups', 'onMove', 'onRemove'], children: 'none' },
  FieldPicker: { props: { label: 'text', id: 'key', groups: list(PICKER_GROUP, 20), onMove: 'event' }, required: ['label', 'groups'], children: 'none' },
  DescriptionList: { props: { items: list(DESCRIPTION_ITEM, 50) }, required: ['items'], children: 'none' },
  Diff: { props: { label: 'text', items: list({ shape: { kind: { enum: ['same', 'added', 'removed'] }, text: 'text' }, required: ['kind', 'text'] }, REMOTE_TREE_LIMIT.points) }, required: ['label', 'items'], children: 'none' },
  CalendarView: {
    props: { label: 'text', mode: { enum: REMOTE_CALENDAR_MODES }, modes: list({ enum: REMOTE_CALENDAR_MODES }, REMOTE_CALENDAR_MODES.length), date: 'date', items: list(CALENDAR_EVENT, REMOTE_TREE_LIMIT.points), groups: list({ shape: { id: 'key', label: 'text' }, required: ['id', 'label'] }, 20), categories: list({ shape: { id: 'key', label: 'text', count: 'number' }, required: ['id', 'label'] }, 20), description: 'text', count: 'number', empty: EMPTY, onDateChange: 'event', onModeChange: 'event' },
    required: ['label', 'mode', 'date', 'items', 'onDateChange', 'onModeChange'],
    children: 'none',
  },
  Timeline: { props: { items: list({ shape: { id: 'key', at: 'instant', label: 'text', description: 'text' }, required: ['id', 'at', 'label'] }, REMOTE_TREE_LIMIT.rows) }, required: ['items'], children: 'none' },
} as const satisfies Readonly<Record<string, RemoteComponent>>;

/** 公開の部品の名前 */
export type RemoteComponentName = keyof typeof REMOTE_COMPONENTS;

/** 部品の名前の一覧 */
export const REMOTE_COMPONENT_NAMES: readonly RemoteComponentName[] = Object.keys(REMOTE_COMPONENTS).filter((n): n is RemoteComponentName => Object.hasOwn(REMOTE_COMPONENTS, n));

const COMPONENT_SPECS: ReadonlyMap<string, RemoteComponent> = new Map(Object.entries(REMOTE_COMPONENTS));

const ELEMENT_NAMES: ReadonlyMap<string, RemoteComponentName> = new Map(REMOTE_COMPONENT_NAMES.map((n) => [remoteElementOf(n), n]));

/** 入れ子の List の段の上限 */
export const REMOTE_STACK_DEPTH = 3;

const PATTERN_ROOTS = ['ListScreen', 'DetailScreen', 'ListDetailScreen', 'EditScreen', 'SettingsScreen', 'DashboardScreen'] as const satisfies readonly RemoteComponentName[];
const INPUT_ROOTS = ['TextField', 'LongTextField', 'DateField', 'DateTimeField', 'FileField', 'Select', 'BooleanField', 'ViewSwitch'] as const satisfies readonly RemoteComponentName[];

/** ダイアログで開く置き場所の根（Dialog は host のダイアログの枠の題と下端の操作になる） */
const DIALOG_ROOTS = ['Form', 'Dialog'] as const satisfies readonly RemoteComponentName[];

/** 置き場所ごとの木の根に置ける部品（ダイアログはパターンとダイアログの外の部品を除く本文の部品） */
const ROOTS: Readonly<Record<EmbedSlot, readonly RemoteComponentName[]>> = {
  page: PATTERN_ROOTS,
  settings: ['SettingsScreen'],
  'record.panel': ['Section'],
  'record.field': INPUT_ROOTS,
  dashboard: ['Stat', 'StatGroup', 'ShareChart', 'TrendChart', 'ComparisonChart', 'StagesChart'],
  'list.action': DIALOG_ROOTS,
  'summary.action': DIALOG_ROOTS,
  dialog: DIALOG_ROOTS,
  'record.tab': ['Section', 'DetailScreen', 'EditScreen'],
  'record.edit': ['RecordEditActions', 'EditContext'],
  'record.editor': ['EditorScreen'],
  'channel.create': DIALOG_ROOTS,
  'channel.detail': ['Section'],
  'channel.tab': ['Section'],
  'channel.delete': DIALOG_ROOTS,
  'record.create': DIALOG_ROOTS,
  'record.delete': DIALOG_ROOTS,
  'field.aid': ['FieldAidNotes'],
};

/** 設定のページの節（settings の area app）の木の根に置ける部品 */
const SECTION_ROOTS: readonly RemoteComponentName[] = ['SettingsSection'];

/** 置き場所の木の根に置ける部品（section は設定のページの節） */
export const remoteRootsOf = (slot: EmbedSlot, dialog: boolean, section = false): readonly RemoteComponentName[] => (section && !dialog ? SECTION_ROOTS : ROOTS[dialog ? 'dialog' : slot]);

/** 根だけに置ける部品（本文の子に置けない） */
const ROOT_ONLY: ReadonlySet<string> = new Set([...PATTERN_ROOTS, 'SettingsSection', 'DashboardSection', 'Dialog', 'EditAttributes', 'EditContext', 'ListDetailItem', 'ListDetailContent', 'MessageLog', 'MessageComposer', 'RecordEditActions', 'EditorScreen', 'FieldAidNotes', 'FlowStep', 'FlowBranch', 'FlowPath']);

/** EditorScreen の中だけに置ける部品（host が編集中のレコードに結んで描く） */
const EDITOR_ONLY: ReadonlySet<string> = new Set(['RecordField', 'SitePreview']);

/** 秘密値の口のある置き場所だけに置ける部品（host が値を受けて秘密値の口へ直に送る） */
const SECRETS_ONLY: ReadonlySet<string> = new Set(['SecretField']);

/** 木の検査の失敗（too_large は上限、invalid は形。path は失敗した場所で、画面の開発者の手がかり） */
export type RemoteTreeProblem = Readonly<{ code: 'too_large' | 'invalid'; path: string }>;

/** 木の検査の条件（images は画像を許すオリジン、roots は根に置ける部品、secrets は秘密値の口のある置き場所か） */
export type RemoteTreeRules = Readonly<{ images: readonly string[]; roots: readonly RemoteComponentName[]; secrets?: boolean }>;

const KEY = /^[A-Za-z0-9_.:-]{1,128}$/;
const END_USERS_PLACE = '@end_users';
const DATA_IMAGE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= REMOTE_TREE_LIMIT.text;

/** URL が http か https で、許すオリジンのどれかか（オリジンの一覧が null は http と https のどれでも） */
function webUrlOf(v: unknown, origins: readonly string[] | null): boolean {
  if (typeof v !== 'string' || v.length > 2048) return false;
  try {
    const url = new URL(v);
    return (url.protocol === 'https:' || url.protocol === 'http:') && (origins === null || origins.includes(url.origin));
  } catch {
    return false;
  }
}

/** 暦にある日か（YYYY-MM-DD） */
const isDate = (v: unknown): v is string => typeof v === 'string' && plainDateOf(v) !== null;
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** UTC の時刻か（日は暦にある日） */
const isInstant = (v: unknown): boolean => typeof v === 'string' && v.endsWith('Z') && instantOf(v) !== null;

/** ワークスペースの中の行き先の形か（bridge/protocol.ts の BridgeTarget） */
function isTarget(v: unknown): boolean {
  if (!isRecord(v)) return false;
  const id = (x: unknown) => typeof x === 'string' && ID.test(x);
  const name = (x: unknown) => typeof x === 'string' && BRIDGE_APP_PAGE_NAME.test(x);
  const path = (p: unknown) => p === undefined || (typeof p === 'string' && p.length <= 512 && !p.startsWith('/') && !/[\\#\s]|\.\./.test(p));
  if (v.kind === 'list') return Object.keys(v).length === 2 && id(v.collection);
  if (v.kind === 'record') return id(v.collection) && (v.id === null || id(v.id)) && (v.tab === undefined || (isRecord(v.tab) && name(v.tab.app) && name(v.tab.key)));
  if (v.kind === 'page') return id(v.embed) && path(v.path);
  if (v.kind === 'app_page') return name(v.app) && name(v.page) && path(v.path);
  if (v.kind === 'end_user') return Object.keys(v).length === 2 && id(v.id);
  if (v.kind === 'channel_create') return Object.keys(v).length === 2 && typeof v.channel_kind === 'string' && BRIDGE_CHANNEL_KIND.test(v.channel_kind);
  if (v.kind === 'settings') return Object.keys(v).length === 2 && (BRIDGE_SETTINGS_AREAS as readonly unknown[]).includes(v.area);
  if (v.kind === 'installation') return Object.keys(v).length === 2 && name(v.app);
  return false;
}

/** 属性の組の規則に合うか（exclusive は組ごとに1つまで、oneOf は組ごとにちょうど1つ） */
const groupsFit = (has: (key: string) => boolean, rules: Readonly<{ exclusive?: readonly (readonly string[])[]; oneOf?: readonly (readonly string[])[] }>): boolean =>
  (rules.exclusive ?? []).every((group) => group.filter(has).length <= 1) && (rules.oneOf ?? []).every((group) => group.filter(has).length === 1);

/** 属性の値が型に合うか */
function valueFits(type: RemotePropType, v: unknown, rules: RemoteTreeRules): boolean {
  if (typeof type === 'string') {
    switch (type) {
      case 'text':
        return isText(v);
      case 'input':
        return typeof v === 'string' && v.length <= REMOTE_TREE_LIMIT.input;
      case 'key':
      case 'event':
        return typeof v === 'string' && KEY.test(v);
      case 'number':
        return typeof v === 'number' && Number.isFinite(v);
      case 'boolean':
        return typeof v === 'boolean';
      case 'image':
        return (typeof v === 'string' && v.length <= REMOTE_TREE_LIMIT.bytes && DATA_IMAGE.test(v)) || webUrlOf(v, rules.images);
      case 'href':
        return webUrlOf(v, null);
      case 'target':
        return isTarget(v);
      case 'date':
        return isDate(v);
      case 'time':
        return isTime(v);
      case 'instant':
        return isInstant(v);
      case 'path':
        return typeof v === 'string' && isEmbedPath(v);
      case 'place':
        return typeof v === 'string' && (v === END_USERS_PLACE || KEY.test(v));
      case 'condition':
        return isRecord(v) && Object.keys(v).every((k) => k === 'op' || k === 'items') && (v.op === 'all' || v.op === 'any') && Array.isArray(v.items) && v.items.length <= REMOTE_TREE_LIMIT.rows;
    }
  }
  if ('enum' in type) return typeof v === 'string' && type.enum.includes(v);
  if ('list' in type) return Array.isArray(v) && v.length <= type.max && v.every((x) => valueFits(type.list, x, rules));
  return isRecord(v) && Object.entries(v).every(([k, x]) => Object.hasOwn(type.shape, k) && valueFits(type.shape[k]!, x, rules)) && (type.required ?? []).every((k) => v[k] !== undefined) && groupsFit((k) => v[k] !== undefined, type);
}

/**
 * 部品の木の検査（変更の記録を当てた後、描く前に host が呼ぶ。最初の失敗だけを返し、なければ null）
 * - 一覧にない部品、定義にない属性、型の合わない値、置けない子、根に置けない部品、2つ目のダイアログは invalid
 * - 要素の数、深さ、JSON の文字数、子の数、入れ子の List の段の上限は too_large
 */
export function remoteTreeProblem(root: unknown, rules: RemoteTreeRules): RemoteTreeProblem | null {
  let json: string | undefined;
  try {
    json = JSON.stringify(root);
  } catch {
    return { code: 'invalid', path: '' };
  }
  if (json === undefined) return { code: 'invalid', path: '' };
  if (json.length > REMOTE_TREE_LIMIT.bytes) return { code: 'too_large', path: '' };
  if (!isRecord(root) || !(rules.roots as readonly unknown[]).includes(root.type)) return { code: 'invalid', path: 'type' };
  let nodes = 0;
  let dialogs = 0;
  const walk = (node: unknown, path: string, depth: number, parent: RemoteComponent | null, stacks = 0, editor = false): RemoteTreeProblem | null => {
    if (++nodes > REMOTE_TREE_LIMIT.nodes || depth > REMOTE_TREE_LIMIT.depth) return { code: 'too_large', path };
    if (typeof node === 'string') return parent && parent.children !== 'none' && isText(node) ? null : { code: 'invalid', path };
    const spec = isRecord(node) && typeof node.type === 'string' ? COMPONENT_SPECS.get(node.type) : undefined;
    if (!spec || !isRecord(node) || typeof node.type !== 'string' || !isRecord(node.props) || !Array.isArray(node.children)) return { code: 'invalid', path };
    if (Object.keys(node).some((k) => k !== 'type' && k !== 'props' && k !== 'children')) return { code: 'invalid', path };
    if (parent && !parent.slots?.includes(node.type)) {
      const allowed = parent.children;
      if (allowed === 'none' || allowed === 'text' || (allowed === 'nodes' ? ROOT_ONLY.has(node.type) : !allowed.includes(node.type))) return { code: 'invalid', path };
    }
    if (node.type === 'Dialog' && ++dialogs > 1) return { code: 'invalid', path };
    if (EDITOR_ONLY.has(node.type) && !editor) return { code: 'invalid', path };
    if (SECRETS_ONLY.has(node.type) && !rules.secrets) return { code: 'invalid', path };
    const stacked = stacks + (node.type === 'List' ? 1 : 0);
    if (stacked > REMOTE_STACK_DEPTH) return { code: 'too_large', path };
    const props = node.props;
    for (const [key, value] of Object.entries(props)) {
      const type = spec.props[key];
      if (type === undefined || (value !== undefined && !valueFits(type, value, rules))) return { code: 'invalid', path: `${path}.props.${key}` };
    }
    if ((spec.required ?? []).some((key) => props[key] === undefined)) return { code: 'invalid', path: `${path}.props` };
    if (!groupsFit((key) => props[key] !== undefined, spec)) return { code: 'invalid', path: `${path}.props` };
    if (node.children.length > (spec.rows ? REMOTE_TREE_LIMIT.rows : REMOTE_TREE_LIMIT.nodes)) return { code: 'too_large', path: `${path}.children` };
    for (const [i, child] of node.children.entries()) {
      const problem = walk(child, `${path}.children.${i}`, depth + 1, spec, stacked, editor || node.type === 'EditorScreen');
      if (problem) return problem;
    }
    return null;
  };
  return walk(root, '', 0, null);
}
