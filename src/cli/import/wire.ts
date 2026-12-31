/* 一括のインポートとエクスポートの線の上の値（エクスポートのアーカイブの形、追加の行の数、再送）
   対象、追加の行の数、形の名前が文書（@tunasand/spec）と同じであることは cli/openapi-contract.test.ts が確かめる */

import { ImportSchema } from '../../gen/workspace/schemas.gen.ts';

/** 一括のエクスポートの形（成果物の1行目のマニフェストの format と version） */
export const EXPORT_FORMAT = { name: 'tunasand-export', version: 1 } as const;

/** 全データのエクスポートのアーカイブ（tar）のエントリの名前（jsonl はマニフェストと行、filesDir の後ろは本体の SHA-256） */
export const EXPORT_BUNDLE = { jsonl: 'export.jsonl', filesDir: 'files/' } as const;

/** 1回の追加の行の数（公開の API の上限） */
export const IMPORT_ROWS_PER_APPEND = 50;

/** インポートの対象 */
export const IMPORT_TARGETS = ImportSchema.properties.target.enum;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];

/** 読み取りの再送の回数と、最初の待ち（ミリ秒、回ごとに倍） */
export const READ_RETRY = { attempts: 4, delayMs: 500 } as const;

/** エクスポートの終わりを待つ既定の上限（ミリ秒） */
export const EXPORT_WAIT_MS = 600_000;

/** 成果物の1行目のマニフェスト（parts は部分ごとの対象と行の数） */
export type ExportManifest = Readonly<{ format: typeof EXPORT_FORMAT.name; version: typeof EXPORT_FORMAT.version; target: ImportTarget | 'all'; exported_at: string; parts: readonly Readonly<{ target: ImportTarget | 'files'; rows: number }>[] }>;

/** 部分 files の行（対象 records のインポートにファイルの本体と追加する） */
export type ImportFileRow = Readonly<{
  origin_id: string;
  sha256: string;
  size: number;
  mime_type: string;
  kind: 'image' | 'other';
  name: string | null;
  alt?: string;
  audience: string;
  width: number;
  height: number;
}>;
