import { describe, expect, it } from 'vitest';
import { ServerErrorCodeSchema } from '../gen/app/schemas.gen.ts';
import { errorStatusOf, isBotRequest, portValue } from './server.ts';

/* 拒否を想定しない処理の口の結果（定期の処理の失敗の記録 job_runs は例外の文を残す） */

describe('portValue', () => {
  it('成功の値を返すこと', () => {
    expect(portValue({ ok: true, value: 3 })).toBe(3);
  });

  it('拒否は拒否のコードを code に持つ例外で投げること', () => {
    expect(() => portValue({ ok: false, error: 'invalid_input' })).toThrow(expect.objectContaining({ message: 'app_port_refused', code: 'invalid_input' }));
  });
});

describe('isBotRequest', () => {
  it('ボットの User-Agent の要求を真とすること', () => {
    expect(isBotRequest(new Request('https://example.jp/', { headers: { 'user-agent': 'Googlebot/2.1' } }))).toBe(true);
  });

  it('ブラウザーの User-Agent の要求を偽とすること', () => {
    expect(isBotRequest(new Request('https://example.jp/', { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' } }))).toBe(false);
  });
});

describe('errorStatusOf', () => {
  it('処理の口の全部のエラーのコードに文書の状態を返すこと', () => {
    expect(ServerErrorCodeSchema.enum.filter((code) => !Number.isInteger(errorStatusOf(code)))).toEqual([]);
    expect(errorStatusOf('not_found')).toBe(404);
  });
});
