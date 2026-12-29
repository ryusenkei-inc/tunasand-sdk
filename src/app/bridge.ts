/* 公開の SDK のエントリポイント app/bridge: アプリの画面（ワークスペースの iframe の中）からワークスペースとやりとりする橋渡しの SDK
   握手: connectBridge が window.parent へ hello を送り、ワークスペースが返す init のポートで以降をやりとりする
   - hello に試みの nonce を付けて届くまで再送し、同じ nonce の init だけを採る
   - 受ける init: window.parent からだけ（expectedOrigins を渡せばそのオリジンだけ）
   - 画面のサーバーは frame-ancestors でワークスペースのオリジンだけに絞る
   - 文脈 context は表示の補助で、信頼の根拠にしない
   - サーバーへの要求には sessionToken の画面のトークンを付け、サーバーが integrations の verifySessionToken で確かめる
   高さ: 既定で body の大きさを ResizeObserver で見て送る（autoResize: false で止める）
   見た目（実験的）: applyTheme でワークスペースの見た目のトークンを CSS の変数 --theme-<名前> として当て、theme の知らせのたびに当て直す
   規約の型と定数と上限は bridge/protocol.ts、ホスティングする画面の部品の表と木の検査は bridge/remote.ts（ワークスペースも同じ入口を読む。DOM を読み込まない） */
import { type Bridge, type BridgeOptions, connectBridgePort } from './bridge/port.ts';

export {
  BRIDGE_API_METHODS,
  BRIDGE_APP_PAGE_NAME,
  BRIDGE_CHANNEL_KIND,
  BRIDGE_COPY_MAX,
  BRIDGE_DATA_MAX,
  BRIDGE_DIALOG_LIMIT,
  BRIDGE_CAN_AREAS,
  BRIDGE_DISPLAY_NAME_KINDS,
  BRIDGE_DOWNLOAD_LIMIT,
  BRIDGE_DOWNLOAD_TYPES,
  BRIDGE_FILE_AUDIENCES,
  BRIDGE_HEIGHT,
  BRIDGE_NAMESPACE,
  BRIDGE_PROMPT_LIMIT,
  BRIDGE_RECORD_EDIT_ACTIONS,
  BRIDGE_RECORD_EDIT_NOTE_MAX,
  BRIDGE_REQUESTS,
  BRIDGE_SETTINGS_AREAS,
  BRIDGE_TEXT_MAX,
  BRIDGE_THEME_TOKENS,
  BRIDGE_TOAST_LIMIT,
  BRIDGE_UPLOAD_LIMIT,
  BRIDGE_VERSION,
  EMBED_DISPLAY_NAMES_MAX,
  EMBED_SLOTS,
  isBridgeApiPath,
  isBridgeDownloadBytes,
  isBridgeFileName,
  isBridgeMessage,
  isBridgeNonce,
  isEmbedPath,
} from './bridge/protocol.ts';
export { REMOTE_COMPONENT_NAMES, REMOTE_COMPONENTS, REMOTE_FILE_KINDS, REMOTE_FORMATS, REMOTE_TREE_LIMIT, remoteComponentOf, remoteRootsOf, remoteTreeProblem } from './bridge/remote.ts';
export type { RemoteChild, RemoteComponentName, RemoteCondition, RemoteEventType, RemoteEventValue, RemoteFormat, RemoteMove, RemoteNode, RemoteSort, RemoteTreeRules, RemoteValue } from './bridge/remote.ts';
export type { BridgeApiMethod, BridgeCanArea, BridgeContext, BridgeDisplayNameKind, BridgeDownloadType, BridgeError, BridgeEventName, BridgeEvents, BridgeFileAudience, BridgeRecordEdit, BridgeRecordEditAction, BridgeRequestKind, BridgeRequests, BridgeResults, BridgeSettingsArea, BridgeTarget, BridgeTheme, BridgeThemeToken, EmbedSlot } from './bridge/protocol.ts';

export { type Bridge, BridgeConnectError, type BridgeOptions, BridgeRequestError, type BridgeWindow } from './bridge/port.ts';

/** ワークスペースとつなぐ（iframe の外、時間切れは BridgeConnectError） */
export const connectBridge = (options: BridgeOptions = {}): Promise<Bridge> => connectBridgePort(options);
