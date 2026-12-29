/** レコードのシステムの値のキー（フィールドの値と同じ階層に並び、フィールドのキーは_で始められないため重ならない） */
export const RECORD_SYSTEM_KEYS = [
  '_id',
  '_slug',
  '_label',
  '_created_at',
  '_updated_at',
  '_created_by',
  '_uses',
  '_owned',
  '_status',
  '_published_at',
  '_scheduled_at',
  '_visibility',
  '_version',
  '_transition_id',
  '_has_draft',
  '_viewer_can',
  '_requires',
  '_deleted_at',
  '_review',
  '_email',
  '_account_role',
  '_labels',
] as const satisfies readonly `_${string}`[];

/** レコードのシステムの値のキー */
export type RecordSystemKey = (typeof RECORD_SYSTEM_KEYS)[number];

/** システムの値のキーか（_で始まるキー。フィールドのキーは英小文字で始まる） */
export const isSystemKey = (key: string): boolean => key.startsWith('_');
