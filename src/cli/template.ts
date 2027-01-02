import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { CreateOrganizationTemplateData } from '../gen/console/types.gen.ts';
import { documentOf } from './document.ts';

/* テンプレートのディレクトリ（<dir>/template.json があるディレクトリ。tunasand check と tunasand publish が中身から種類を決める）
   - 文書の形は公開の経路 create_organization_template の要求の本文（@tunasand/spec の console.json）。アプリ、権限の対象、設定値の検査は公開の経路が行う
   - check も publish もネットワークの前に形を確かめる */

/** テンプレートの文書のファイルの名前 */
export const TEMPLATE_FILE = 'template.json';

/** テンプレートの文書 */
export type TemplateDocument = CreateOrganizationTemplateData['body'];

/** ディレクトリのテンプレートの文書のファイル（なければ null。あればテンプレートのディレクトリ） */
export function templateFileOf(dir: string): string | null {
  const file = join(dir, TEMPLATE_FILE);
  return existsSync(file) ? file : null;
}

/** 文書の形の検査（コンソールの文書は大きいので、テンプレートのときだけ読む） */
async function templateValidator() {
  const { default: document } = await import('@tunasand/spec/openapi/console.json', { with: { type: 'json' } });
  const schema = document.paths['/v0/organizations/{organization}/templates'].post.requestBody.content['application/json'].schema;
  return new Ajv2020({ allErrors: true, strict: false }).compile<TemplateDocument>(schema);
}

/** ファイルの文書（読めない JSON は unreadable、形に合わなければ problems） */
export async function templateDocumentOf(file: string) {
  return documentOf(file, await templateValidator());
}
