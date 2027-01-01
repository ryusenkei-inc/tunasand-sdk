import { Validator } from '@cfworker/json-schema';
import {
  __schema0Schema,
  rich_text_schema_AlignSchema,
  rich_text_schema_ChartColorSchema,
  rich_text_schema_ChartPropsSchema,
  rich_text_schema_ComponentNameSchema,
  rich_text_schema_DeclaredComponentBlockSchema,
  rich_text_schema_DeclaredPropValueSchema,
  rich_text_schema_DiagramPropsSchema,
  rich_text_schema_EmbedPropsSchema,
  rich_text_schema_EmbedProviderSchema,
  rich_text_schema_FileRefSchema,
  rich_text_schema_GalleryPropsSchema,
  rich_text_schema_ImageAlignSchema,
  rich_text_schema_InlineComponentSchema,
  rich_text_schema_InlineSchema,
  rich_text_schema_LinkCardPropsSchema,
  rich_text_schema_LinkSchema,
  rich_text_schema_LinksPropsSchema,
  rich_text_schema_MarkSchema,
  rich_text_schema_NamedSchema,
  rich_text_schema_SpeechPropsSchema,
  rich_text_schema_TextSchema,
  rich_text_schema_TextStyleSchema,
  rich_text_schemaSchema,
} from '../gen/app/schemas.gen.ts';
import type { Body } from './richTextHtml.ts';

/* 本文の値の検査: 文書の本文の部品（rich-text_schema とその参照）で形を確かめる */

/** 本文の検査が参照を解く部品（文書の本文の部品と同じ数で、参照がこの中で閉じることは bodyShape.test.ts が確かめる） */
export const BODY_SCHEMAS = {
  'rich-text_schema': rich_text_schemaSchema,
  'rich-text_schema_Align': rich_text_schema_AlignSchema,
  'rich-text_schema_ChartColor': rich_text_schema_ChartColorSchema,
  'rich-text_schema_ChartProps': rich_text_schema_ChartPropsSchema,
  'rich-text_schema_ComponentName': rich_text_schema_ComponentNameSchema,
  'rich-text_schema_DeclaredComponentBlock': rich_text_schema_DeclaredComponentBlockSchema,
  'rich-text_schema_DeclaredPropValue': rich_text_schema_DeclaredPropValueSchema,
  'rich-text_schema_DiagramProps': rich_text_schema_DiagramPropsSchema,
  'rich-text_schema_EmbedProps': rich_text_schema_EmbedPropsSchema,
  'rich-text_schema_EmbedProvider': rich_text_schema_EmbedProviderSchema,
  'rich-text_schema_FileRef': rich_text_schema_FileRefSchema,
  'rich-text_schema_GalleryProps': rich_text_schema_GalleryPropsSchema,
  'rich-text_schema_ImageAlign': rich_text_schema_ImageAlignSchema,
  'rich-text_schema_Inline': rich_text_schema_InlineSchema,
  'rich-text_schema_InlineComponent': rich_text_schema_InlineComponentSchema,
  'rich-text_schema_Link': rich_text_schema_LinkSchema,
  'rich-text_schema_LinkCardProps': rich_text_schema_LinkCardPropsSchema,
  'rich-text_schema_LinksProps': rich_text_schema_LinksPropsSchema,
  'rich-text_schema_Mark': rich_text_schema_MarkSchema,
  'rich-text_schema_Named': rich_text_schema_NamedSchema,
  'rich-text_schema_SpeechProps': rich_text_schema_SpeechPropsSchema,
  'rich-text_schema_Text': rich_text_schema_TextSchema,
  'rich-text_schema_TextStyle': rich_text_schema_TextStyleSchema,
  __schema0: __schema0Schema,
};

// 検査器は部品に解いた参照を書き込むため、生成の値の複製を渡す
const BODY_VALIDATOR = new Validator(JSON.parse(JSON.stringify({ $ref: '#/components/schemas/rich-text_schema', components: { schemas: BODY_SCHEMAS } })), '2020-12', true);

/** 値が本文の値（ブロックの並び）の形か */
export const isBody = (value: unknown): value is Body => BODY_VALIDATOR.validate(value).valid;
