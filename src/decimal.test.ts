import { describe, expect, it } from 'vitest';
import { addDecimal, compareDecimal, DecimalError, divideDecimal, multiplyDecimal, roundDecimal, subtractDecimal, sumDecimal } from './decimal.ts';

describe('十進数の計算', () => {
  it('和と差と積は桁を失わない（倍精度の誤差が入らない）', () => {
    expect(addDecimal('0.1', '0.2')).toBe('0.3');
    expect(subtractDecimal('1.00', '0.015')).toBe('0.985');
    expect(multiplyDecimal('1234', '0.10')).toBe('123.40');
    expect(multiplyDecimal('-2.5', '3')).toBe('-7.5');
    expect(sumDecimal(['1.10', '2.20', '-0.30'])).toBe('3.00');
    expect(sumDecimal([])).toBe('0');
    expect(addDecimal('90071992547409.91', '0.01')).toBe('90071992547409.92');
  });

  it('大小を数の順で比べる', () => {
    expect(compareDecimal('9.5', '10')).toBe(-1);
    expect(compareDecimal('1.50', '1.5')).toBe(0);
    expect(compareDecimal('-1', '-2')).toBe(1);
  });

  it('丸めは指定した方式だけで行い、負の値は0を基準に扱う', () => {
    const cases: [string, Parameters<typeof roundDecimal>[2], string][] = [
      ['2.5', 'down', '2'], ['2.5', 'up', '3'], ['2.5', 'half_up', '3'], ['2.5', 'half_even', '2'],
      ['3.5', 'half_even', '4'], ['2.51', 'half_even', '3'], ['2.4', 'half_up', '2'], ['2.0', 'up', '2'],
      ['-2.5', 'down', '-2'], ['-2.5', 'up', '-3'], ['-2.5', 'half_up', '-3'], ['-2.5', 'half_even', '-2'],
    ];
    for (const [value, mode, expected] of cases) expect(roundDecimal(value, 0, mode)).toBe(expected);
    expect(roundDecimal('1.2', 2, 'down')).toBe('1.20');
    expect(roundDecimal('123.456', 2, 'half_up')).toBe('123.46');
  });

  it('商は指定した桁数と方式で丸める', () => {
    expect(divideDecimal('10', '3', 2, 'half_up')).toBe('3.33');
    expect(divideDecimal('2', '3', 0, 'half_up')).toBe('1');
    expect(divideDecimal('1.00', '-8', 3, 'half_even')).toBe('-0.125');
    expect(divideDecimal('-1', '8', 2, 'half_even')).toBe('-0.12');
    expect(() => divideDecimal('1', '0', 0, 'down')).toThrow(DecimalError);
  });

  it('10進の文字列でない値を拒否する', () => {
    for (const v of ['1e3', '0x10', '', '1.', '+1']) expect(() => addDecimal(v, '0')).toThrow(DecimalError);
  });
});
