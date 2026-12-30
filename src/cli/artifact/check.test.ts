import { describe, expect, it } from 'vitest';
import { newSecretToken } from './secretTokens.ts';
import { checkCode, moduleTargetOf } from './check-code.ts';
import { checkText, environmentValues } from './check-text.ts';

const problems = (code: string, path = 'chunks/a.mjs') =>
  checkCode(path, code, new Set(['entry.mjs', 'chunks/a.mjs', 'chunks/b.mjs', 'modules/x.wasm']), false).map((f) => f.problem);

describe('import', () => {
  it.each([
    ["import 'cloudflare:workers'", 'platform_import'],
    ["export * from 'cloudflare:sockets'", 'platform_import'],
    ["export { a } from 'cloudflare:workers'", 'platform_import'],
    ["const f = () => import('cloudflare:workers')", 'platform_import'],
    ["import 'node:fs'", 'node_import'],
    ["import('node:dns/promises')", 'node_import'],
    ["import 'node:async_hooks/x'", 'node_import'],
    ["import 'https://example.com/a.js'", 'remote_import'],
    ["import('data:text/javascript,1')", 'remote_import'],
    ["import '//example.com/a.js'", 'remote_import'],
    ["import 'react'", 'bare_import'],
    ["import '/a.mjs'", 'bare_import'],
    ["import 'fs'", 'bare_import'],
    ["import './none.mjs'", 'missing_module'],
    ["import '../../entry.mjs'", 'missing_module'],
    ['import(name)', 'dynamic_import'],
    ['import(`./${name}.mjs`)', 'dynamic_import'],
    ["import('./a' + '.mjs')", 'dynamic_import'],
  ])('%s は %s', (code, problem) => expect(problems(code)).toEqual([problem]));

  it.each(["import './b.mjs'", "import '../entry.mjs'", "import '../modules/x.wasm'", "import('./b.mjs')", 'import(`./b.mjs`)', "import 'node:async_hooks'",
    "export { a } from './b.mjs'", "const s = \"import('cloudflare:workers')\"", '// import("node:fs")', 'const b = 1; export { b }'])('%s は通る', (code) =>
    expect(problems(code)).toEqual([]));

  it('相対の指定の先', () => {
    expect(moduleTargetOf('a/b/c.mjs', '../d.mjs')).toBe('a/d.mjs');
    expect(moduleTargetOf('a.mjs', './b/./c.mjs')).toBe('b/c.mjs');
    expect(moduleTargetOf('a.mjs', '../b.mjs')).toBeNull();
  });
});

describe('実行時のコンパイル', () => {
  it.each(['const f = () => eval(s)', 'function f() { return new Function(s) }', 'const f = () => Function(s)()', 'const f = () => (0, eval)(s)',
    'const f = () => globalThis.eval(s)', "const f = () => self['Function'](s)", 'const f = () => new globalThis.Function(s)', 'class A { m() { eval(s) } }',
    'const f = () => eval?.(s)', 'const f = () => { try { return 1 } catch { return eval(s) } }', 'const f = () => { try { return eval(s) } finally { g() } }',
    'const f = () => { try { return () => eval(s) } catch {} }', '(function () { return () => eval(s) })()', 'g(() => eval(s))'])('%s を拒む', (code) =>
    expect(problems(code)).toEqual(['eval']));

  it.each(['const f = new Function(s)', 'eval(s)', '(() => eval(s))()', '(function () { new Function(s) })()', 'const f = () => { try { new Function("") } catch { return false } }',
    'const f = () => { try { return (() => eval(s))() } catch {} }', 'const s = "eval(x)"', 'const f = () => a.eval(s)', 'class A { static { eval(s) } }'])('%s は通る', (code) =>
    expect(problems(code)).toEqual([]));

  it.each(['const f = () => new WebAssembly.Module(b)', 'const f = () => WebAssembly.compile(b)', 'const f = () => WebAssembly.compileStreaming(r)',
    'const f = () => WebAssembly.instantiateStreaming(r, i)', "const f = () => new globalThis.WebAssembly['Module'](b)",
    'const f = () => { if (x) return WebAssembly.compile(b) }', 'const f = () => { if (WebAssembly.compile(b)) g() }'])('%s を拒む', (code) =>
    expect(problems(code)).toEqual(['wasm_compile']));

  it.each(['const m = new WebAssembly.Module(b)', 'const f = () => WebAssembly.instantiate(m, i)', 'const f = () => new WebAssembly.Instance(m, i)',
    'const f = () => { try { return WebAssembly.instantiateStreaming(r, i) } catch {} }',
    "const f = () => { if (typeof WebAssembly.instantiateStreaming === 'function') return WebAssembly.instantiateStreaming(r, i) }",
    "const f = (m) => { if (typeof Response === 'function' && m instanceof Response) return WebAssembly.compileStreaming(m) }",
    'const f = (m) => m instanceof WebAssembly.Module ? m : new WebAssembly.Module(m)', 'const f = (m) => m instanceof WebAssembly.Module || new WebAssembly.Module(m)'])('%s は通る', (code) =>
    expect(problems(code)).toEqual([]));

  it('enterWith を拒む', () => {
    expect(problems('const f = () => storage.enterWith(1)')).toEqual(['context_enter']);
    expect(problems('const f = () => get().enterWith(1)')).toEqual(['context_enter']);
  });
});

describe('形', () => {
  it('構文の誤り、source map、行の番号', () => {
    expect(checkCode('a.mjs', 'const a =\n;', new Set(), false)).toMatchObject([{ problem: 'syntax', line: 2 }]);
    expect(problems('a()\n//# sourceMappingURL=a.mjs.map')).toEqual(['source_map']);
    expect(checkCode('a.mjs', '//# sourceMappingURL=data:application/json;base64,AAAA', new Set(), false)[0]!.detail).toBe('data:');
    expect(problems('const s = "//# sourceMappingURL=a.map"')).toEqual([]);
    expect(checkCode('a.mjs', 'a();\n\nconst f = () => eval(x);', new Set(), false)).toMatchObject([{ line: 3, detail: 'eval', code: 'eval(x)' }]);
  });

  it('入口には default の export が要る', () => {
    const entry = (code: string) => checkCode('entry.mjs', code, new Set(['entry.mjs', 'b.mjs']), true).map((f) => f.problem);
    expect(entry('export const a = 1')).toEqual(['no_default_export']);
    for (const code of ['export default 1', 'const a = 1; export { a as default }', "export { default } from './b.mjs'", 'const a = 1; export { a as "default" }']) {
      expect(entry(code)).toEqual([]);
    }
  });
});

const none = { values: [], origins: [], localPaths: [] };
const texts = (text: string, over: Partial<Parameters<typeof checkText>[1]> = {}, isPage = false) =>
  checkText(text, { ...none, ...over }, isPage).map(({ problem, detail }) => `${problem} ${detail}`);
const key = (kind: string) => `-----BEGIN ${kind}PRIVATE KEY-----`;

describe('秘密値', () => {
  it.each([
    [`${key('')}\nMIIEvQIBADANBgkqhkiG`, 'private_key PRIVATE KEY'],
    [`"${key('RSA ')}\\nMIIEvQIBADANBgkqhkiG"`, 'private_key PRIVATE KEY'],
    [`${key('OPENSSH ')}\r\nb3BlbnNzaC1rZXktdjEA`, 'private_key PRIVATE KEY'],
    [`ghp_${'a'.repeat(36)}`, 'token GitHub'],
    [`github_pat_${'a'.repeat(60)}`, 'token GitHub'],
    [`npm_${'a'.repeat(36)}`, 'token npm'],
    [`AKIA${'A'.repeat(16)}`, 'token AWS'],
    [`sk_live_${'a'.repeat(16)}`, 'token Stripe'],
    [`xoxb-${'1'.repeat(20)}`, 'token Slack'],
    [`AIza${'a'.repeat(35)}`, 'token Google'],
    [`sk-ant-${'a'.repeat(20)}`, 'token Anthropic'],
    [newSecretToken('secret'), 'token Tunasand secret'],
    [newSecretToken('readToken'), 'token Tunasand readToken'],
  ])('%s を拒む', (text, problem) => expect(texts(`const a = "${text}";`)).toEqual([problem]));

  it.each([`text.startsWith('${key('')}')`, `pem.replace('${key('')}', '')`, newSecretToken('publishable'), `tns_sk_${'a'.repeat(49)}`, 'sk_live_short'])('%s は通る', (text) =>
    expect(texts(text)).toEqual([]));

  it('環境の値を、書き方によらず見つけ、値を文に出さない', () => {
    const values = [{ name: 'A_KEY', value: 'pa"ss<word>&1' }];
    for (const text of ['x = pa"ss<word>&1', JSON.stringify({ a: 'pa"ss<word>&1' }), '<p>pa&quot;ss&lt;word&gt;&amp;1</p>']) {
      const found = checkText(`\n${text}`, { ...none, values }, false);
      expect(found).toEqual([{ problem: 'environment_value', line: 2, detail: 'A_KEY' }]);
    }
    expect(texts('pass', { values })).toEqual([]);
  });

  it('.env の全部と、秘密値の名前の環境変数を探す（公開すると宣言したもの、短いものを除く）', () => {
    const names = (dotenv: Record<string, string>, env: Record<string, string | undefined>) => environmentValues(dotenv, env).map((v) => v.name);
    const long = 'x'.repeat(8);
    expect(names({ ANY: long, PUBLIC_SITE_KEY: long, SHORT: 'x'.repeat(7) }, {})).toEqual(['ANY']);
    expect(names({}, { API_KEY: long, TOKEN: long, MY_SECRET_2: long, DB_PASSWORD: long, MONKEY: long, PATH: long, PUBLIC_KEY: long, EMPTY_KEY: undefined }))
      .toEqual(['API_KEY', 'TOKEN', 'MY_SECRET_2', 'DB_PASSWORD']);
  });
});

describe('場所に固有の値', () => {
  it('オリジン', () => {
    const origins = ['https://www.example.com'];
    expect(texts('const a = "https://www.example.com/x"', { origins })).toEqual(['origin https://www.example.com']);
    expect(texts('https://example.com', { origins })).toEqual([]);
  });

  it('ビルドした PC のパス', () => {
    const localPaths = ['C:\\Users\\someone'];
    for (const text of ['C:\\Users\\someone\\a', 'file:///C:/Users/someone/a', JSON.stringify('C:\\Users\\someone')]) expect(texts(text, { localPaths })).toEqual(['local_path home']);
    expect(texts('C:/Users/other', { localPaths })).toEqual([]);
  });

  it('開発のオリジンは、静的な文書だけで拒む', () => {
    for (const text of ['http://localhost:4321/a', 'https://127.0.0.1/']) {
      expect(texts(text, {}, true)).toHaveLength(1);
      expect(texts(text)).toEqual([]);
    }
  });
});
