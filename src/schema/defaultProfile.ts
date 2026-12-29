import type { StoredRichTextProfile } from '../rich-text/index.ts';

/** 既定の本文の設定（本文の項目 profile と同じ値。画像とプロジェクトの名前のついた装飾を使える） */
export const DEFAULT_RICH_TEXT_PROFILE: StoredRichTextProfile = {
  headings: [2, 3, 4],
  marks: ['strong', 'em', 'code', 'strike'],
  list: { ordered: true, nested: true },
  quote: { multiple: true, cite: true },
  code: { caption: false },
  table: { head: 'optional', caption: 'optional' },
  divider: true,
  image: {},
  text_style: { styles: true },
  components: ['gallery', 'link-card'],
};
