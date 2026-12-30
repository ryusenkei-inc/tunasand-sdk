import { describe, expect, it } from 'vitest';
import { portValue } from './server.ts';

/* 拒否を想定しない処理の口の結果（定期の処理の失敗の記録 job_runs は例外の文を残す） */

describe('portValue', () => {
  it('成功の値を返すこと', () => {
    expect(portValue({ ok: true, value: 3 })).toBe(3);
  });

  it('拒否は拒否のコードを code に持つ例外で投げること', () => {
    expect(() => portValue({ ok: false, error: 'invalid_input' })).toThrow(expect.objectContaining({ message: 'app_port_refused', code: 'invalid_input' }));
  });
});
