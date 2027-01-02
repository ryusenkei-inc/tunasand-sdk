import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { CreateOrganizationPortData } from '../gen/console/types.gen.ts';
import { documentOf } from './document.ts';

/* ポートのディレクトリ（<dir>/port.json があるディレクトリ。tunasand check と tunasand publish が中身から種類を決める）
   - 文書の形は公開の経路 create_organization_port の要求の本文 PortDocument（@tunasand/spec の console.json。usage と meters を含む）
   - 同じメジャーの追加だけの規則と、IDとslugの衝突は公開の経路が確かめる
   - check も publish もネットワークの前に形を確かめる */

/** ポートの文書のファイルの名前 */
export const PORT_FILE = 'port.json';

/** ポートの文書 */
export type PortDocument = CreateOrganizationPortData['body'];

/** ディレクトリのポートの文書のファイル（なければ null。あればポートのディレクトリ） */
export function portFileOf(dir: string): string | null {
  const file = join(dir, PORT_FILE);
  return existsSync(file) ? file : null;
}

/** 文書の形の検査（コンソールの文書は大きいので、ポートのときだけ読む。$ref は文書の components から引く） */
async function portValidator() {
  const { default: document } = await import('@tunasand/spec/openapi/console.json', { with: { type: 'json' } });
  const schema = { ...document.paths['/v0/organizations/{organization}/ports'].post.requestBody.content['application/json'].schema, components: document.components };
  return new Ajv2020({ allErrors: true, strict: false }).compile<PortDocument>(schema);
}

/** ファイルの文書（読めない JSON は unreadable、形に合わなければ problems） */
export async function portDocumentOf(file: string) {
  return documentOf(file, await portValidator());
}
