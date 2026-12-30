import { describe, expect, it } from 'vitest';
import { BRIDGE_DOWNLOAD_LIMIT, BRIDGE_NAMESPACE, isBridgeApiPath, isBridgeDownloadBytes, isBridgeFileName, isBridgeMessage, isEmbedPath } from './protocol.ts';
import { API_BASE } from '../../internal/apiBase.ts';

describe('API の依頼のパス（isBridgeApiPath）', () => {
  it('公開の API の基点からの相対のパスだけ、版の頭と外に出るパスと符号化した区切りは拒む', () => {
    for (const ok of ['/collections/course/records', '/collections/course/records/a1?limit=10', '/embeds/x/display-names']) expect(isBridgeApiPath(ok), ok).toBe(true);
    for (const bad of ['collections/course/records', '/', `${API_BASE}/collections/course/records`, '/v1/records', '/v12', '/../auth/x', '/a/./b', '//evil.example.com/', '/a//x', '/a%2f..%2fauth', '/%2e%2e/x', '/a\\b', '/a\u0008b', '/a\u007fb', '/a b', '/a#b', 'https://evil.example.com/x', `/${'a'.repeat(600)}`, 1]) expect(isBridgeApiPath(bad), String(bad)).toBe(false);
  });
});

describe('深いリンクのパス（isEmbedPath）', () => {
  it('登録の URL の下の相対のパスとクエリだけを通す', () => {
    for (const ok of ['', 'students', 'students/3', 'a/b/', 'list?tab=2', '?tab=2', 'x%20y', 'a/b:c']) expect(isEmbedPath(ok), ok).toBe(true);
  });
  it('先頭の /、..、.、空の区切り、エンコードした区切り、ハッシュ、長すぎるパスを拒む', () => {
    for (const ng of ['/abs', '//evil.example.com/x', '../up', 'a/../b', './a', 'a//b', 'a%2fb', 'a%2E%2E/b', 'a%5cb', 'a\b', 'a#h', 'x'.repeat(513), 'https://evil.example.com', 'https:evil', 'javascript:alert(1)']) expect(isEmbedPath(ng), ng).toBe(false);
  });
});

describe('橋渡しのメッセージ（isBridgeMessage）', () => {
  it('名前の頭と版を持つ値だけ', () => {
    expect(isBridgeMessage({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'hello' })).toBe(true);
    expect(isBridgeMessage({ ns: 'other', v: 1 })).toBe(false);
    expect(isBridgeMessage({ ns: BRIDGE_NAMESPACE })).toBe(false);
    expect(isBridgeMessage(null)).toBe(false);
  });
});

describe('保存させるファイルの名前（isBridgeFileName）', () => {
  it('区切り、予約の文字、制御文字、先頭の .、前後の空白、長すぎる名前を拒むこと', () => {
    for (const ok of ['給与_2026-12.csv', 'payroll 2026-12.csv', 'a.b.txt']) expect(isBridgeFileName(ok), ok).toBe(true);
    for (const ng of ['', '.env', '../a.csv', 'a/b.csv', 'a\\b.csv', 'a:b.csv', 'a*.csv', 'a?.csv', 'a"b.csv', 'a<b>.csv', 'a|b.csv', 'a\u0000.csv', 'a\nb.csv', ' a.csv', 'a.csv ', `${'a'.repeat(BRIDGE_DOWNLOAD_LIMIT.name)}.csv`, 1]) expect(isBridgeFileName(ng), String(ng)).toBe(false);
  });
});

describe('保存させるファイルのバイト列（isBridgeDownloadBytes）', () => {
  it('base64 の形で上限のバイト数までだけを通すこと', () => {
    for (const ok of ['', 'gq6CrQ==', 'YWJj', 'A'.repeat(Math.ceil(BRIDGE_DOWNLOAD_LIMIT.bytes / 3) * 4)]) expect(isBridgeDownloadBytes(ok), ok.slice(0, 16)).toBe(true);
    for (const ng of ['YWJ', 'YW=j', 'a b=', 'YWJj\n', '-_-_', 'A'.repeat(Math.ceil(BRIDGE_DOWNLOAD_LIMIT.bytes / 3) * 4 + 4), 1]) expect(isBridgeDownloadBytes(ng), String(ng).slice(0, 16)).toBe(false);
  });
});
