import { CodeSlotSchema, FrameSlotSchema } from '../gen/app/schemas.gen.ts';

/* 画面のコードが描く画面（tunasand build と、画面の確かめ app/screen-test が読む）
   スロットは文書の AppUi の CodeSlot と FrameSlot。url のない画面のうち、collection を持つ page（list が true のものを除く）は本体の標準の画面が描く */

/** マニフェストの画面の宣言 */
export type ManifestUi = Readonly<{ slot: string; key?: string; url?: unknown; collection?: string; frame?: unknown; area?: string; list?: boolean }>;

const CODE_SLOT_SET: ReadonlySet<string> = new Set(CodeSlotSchema.enum);
const FRAME_SLOT_SET: ReadonlySet<string> = new Set(FrameSlotSchema.enum);

/** 画面のコードが部品の木で描く画面か（frame の画面は自分の DOM を描く） */
export const drawsCode = (ui: ManifestUi): boolean => ui.url === undefined && ui.frame !== true && CODE_SLOT_SET.has(ui.slot) && !(ui.slot === 'page' && ui.collection !== undefined && ui.list !== true);

/** 画面のコードが自分の DOM を描く frame の画面か */
export const drawsFrame = (ui: ManifestUi): boolean => ui.url === undefined && ui.frame === true && FRAME_SLOT_SET.has(ui.slot);
