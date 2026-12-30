/* 画面のコードが描く画面（tunasand build と、画面の確かめ app/screen-test が読む）
   規則は本体の contract の hostedCodeScreensOf の写し（照合する試験はなく、本体の規則を変えたらこの写しも直す）: url のない画面のうち、画面のコードが描けるスロット。collection を持つ page（list が true のものを除く）は除く */

/** マニフェストの画面の宣言 */
export type ManifestUi = Readonly<{ slot: string; key?: string; url?: string; collection?: string; frame?: boolean; area?: string; list?: boolean }>;

/** 画面のコードが描けるスロット */
export const CODE_SLOTS: readonly string[] = ['page', 'settings', 'record.panel', 'record.field', 'record.tab', 'record.edit', 'record.create', 'record.delete', 'record.editor', 'field.aid', 'list.action', 'dashboard', 'dialog', 'channel.create', 'channel.detail', 'channel.tab', 'channel.delete'];

/** frame の画面の置けるスロット */
export const FRAME_SLOTS: readonly string[] = ['channel.create', 'channel.detail', 'record.tab'];

/** 画面のコードが部品の木で描く画面か（frame の画面は自分の DOM を描く） */
export const drawsCode = (ui: ManifestUi): boolean => ui.url === undefined && ui.frame !== true && CODE_SLOTS.includes(ui.slot) && !(ui.slot === 'page' && ui.collection !== undefined && ui.list !== true);

/** 画面のコードが自分の DOM を描く frame の画面か */
export const drawsFrame = (ui: ManifestUi): boolean => ui.url === undefined && ui.frame === true && FRAME_SLOTS.includes(ui.slot);
