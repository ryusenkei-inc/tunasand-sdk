import { describe, expect, it } from 'vitest';
import { distProblems, packedProblems } from './dist-rules.ts';
import config from '../dist-rules.config.json' with { type: 'json' };

const API_BASE = '/v0';
/** 設定のドメインの下のホスト（ドメインの名前をテストに文字のまま書かない） */
const [PRODUCT, APP, , , CONTENT] = config.ownDomains as [string, string, string, string, string];
const [CONSOLE, SITE] = config.publicEntryUrls as [string, string];
const pkg = { allowed: new Set(['zod', '@ryusenkei/web']), workspaceScope: '@tunasand/', published: ['sdk', 'astro'] };
const check = (text: string) => distProblems('index.js', text, pkg);

describe('公開するパッケージの dist の検査', () => {
  it('外部のサービスの公開の URL（ボット対策のウィジェット、本文の埋め込み、ID の発行者）は通す', () => {
    expect(check(`const s = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; const e = 'https://www.youtube-nocookie.com/embed/x'; const i = 'https://access.line.me';`)).toEqual([]);
  });

  it('Tunasand のドメインとその下のホストの URL は拒む', () => {
    expect(check(`const a = 'https://admin.${PRODUCT}/login';`)).toEqual([`index.js: 内部のホスト名の URL（https://admin.${PRODUCT}）`]);
    expect(check(`const a = 'https://console.${PRODUCT}.${APP}/';`)).toHaveLength(1);
    expect(check(`const a = 'https://p--api.${APP}${API_BASE}';`)).toHaveLength(1);
    expect(check(`const a = 'https://${CONTENT}/f';`)).toHaveLength(1);
  });

  it('公開の入口のコンソールと公式サイトの URL は通す', () => {
    expect(check(`const a = '${CONSOLE}';`)).toEqual([]);
    expect(check(`const a = \`${CONSOLE}/cli\`;`)).toEqual([]);
    expect(check(`const a = '${SITE}';`)).toEqual([]);
  });

  it('Cloudflare のプラットフォームのホストのサブドメインの URL は拒む', () => {
    const hosts = ['https://api.acct.workers.dev', 'https://site.pages.dev', 'https://pub-0123.r2.dev', 'https://acct.r2.cloudflarestorage.com'];
    for (const host of hosts) expect(check(`const a = '${host}/x';`)).toEqual([`index.js: 内部のホスト名の URL（${host}）`]);
  });

  it('内部のドメインを名前の一部に含むだけの外のホストは通す', () => {
    const text = `'https://${PRODUCT}.example.com/'; 'https://no${APP}/'; 'https://workers.dev.example.com/'; 'https://myr2.dev/'`;
    expect(check(text)).toEqual([]);
  });

  it('dependencies にない import、内部のパッケージ、メールアドレスは拒む', () => {
    expect(check(`import x from 'lodash'; import y from '@tunasand/kernel'; const m = 'a@b.co';`)).toEqual([
      'index.js: dependencies にない import lodash',
      'index.js: dependencies にない import @tunasand/kernel',
      'index.js: メールアドレス（a@b.co）',
      'index.js: リポ内のパッケージ・導入先の名前（@tunasand/）',
    ]);
  });

  it('リポの公開するほかのパッケージの名前は通し、import は dependencies に宣言したものだけを通すこと', () => {
    expect(check(`const name = '@tunasand/astro';`)).toEqual([]);
    expect(check(`import { a } from '@tunasand/astro';`)).toEqual(['index.js: dependencies にない import @tunasand/astro']);
  });

  it('toolkit のパッケージは dependencies に宣言したものだけを通す', () => {
    expect(check(`import { a } from '@ryusenkei/web/forms'; import { b } from '@ryusenkei/web';`)).toEqual([]);
    expect(check(`import { log } from '@ryusenkei/core';`)).toEqual(['index.js: dependencies にない import @ryusenkei/core', 'index.js: リポ内のパッケージ・導入先の名前（@ryusenkei/）']);
    expect(distProblems('index.js', `import { log } from '@ryusenkei/core';`, { ...pkg, allowed: new Set([...pkg.allowed, '@ryusenkei/core']) })).toEqual([]);
  });

  it('ソースマップはパッケージの src の下のソースだけを通し、埋め込みのソースマップは拒むこと', () => {
    expect(distProblems('app/server.js.map', JSON.stringify({ sources: ['../../src/app/server.ts'] }), pkg)).toEqual([]);
    expect(distProblems('server.js.map', JSON.stringify({ sources: ['../../../other/src/bridge.ts'] }), pkg)).toEqual(['server.js.map: src の外のソース（../../../other/src/bridge.ts）']);
    expect(check('//# sourceMappingURL=data:application/json;base64,e30=')).toEqual(['index.js: 埋め込みのソースマップ']);
  });

  it('中の実装だけの依存はJSで通し、公開の型では拒むこと', () => {
    const withQuery = { ...pkg, allowed: new Set([...pkg.allowed, '@tanstack/react-query']) };
    expect(distProblems('app/screen/query.js', "import { useQuery } from '@tanstack/react-query';", withQuery)).toEqual([]);
    expect(distProblems('app/screen/query.d.ts', "import { UseQueryResult } from '@tanstack/react-query';", withQuery)).toEqual(['app/screen/query.d.ts: 公開の型の中の実装の依存 @tanstack/react-query']);
  });

  it('dist の中の相対のパスは通し、dist の外を指すパスは拒むこと', () => {
    expect(distProblems('app/server.d.ts', "import { a } from '../types-x.js'; export * from './server/values.js';", pkg)).toEqual([]);
    expect(distProblems('app/server.d.ts', "import type { B } from '../../../other/src/bridge.js';", pkg)).toEqual(['app/server.d.ts: dist の外のパス ../../../other/src/bridge.js']);
  });

  it('包みは files の下と npm が必ず入れるファイルだけを通し、テストのファイルは拒むこと', () => {
    expect(packedProblems(['package.json', 'LICENSE', 'dist/api.js', 'openapi/app.json'], ['dist', 'openapi'])).toEqual([]);
    expect(packedProblems(['src/api.ts', 'dist/api.test.js'], ['dist'])).toEqual(['src/api.ts: files にないファイル', 'dist/api.test.js: テストか作業のファイル']);
  });
});
