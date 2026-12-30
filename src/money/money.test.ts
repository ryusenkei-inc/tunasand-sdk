import { describe, expect, it } from 'vitest';
import { currencyName, formatMoney, formatMoneyCompact, formatUnitPrice, moneyOfMajor, isMoney, minorToDecimalText, parseMoneyInput, parseMoneyText, roundMinor, splitMoney, sumByCurrency } from './index.ts';

describe('金額の値', () => {
  it('額は安全な整数の範囲の整数で、通貨は一覧にあるものだけであること', () => {
    expect([{ amount: 9800, currency: 'jpy' }, { amount: -1, currency: 'usd' }, { amount: Number.MAX_SAFE_INTEGER, currency: 'jpy' }].map(isMoney)).toEqual([true, true, true]);
    expect([{ amount: 1.5, currency: 'jpy' }, { amount: 2 ** 53, currency: 'jpy' }, { amount: 1, currency: 'eur' }, { amount: 1, currency: 'JPY' }, null].map(isMoney)).toEqual([false, false, false, false, false]);
  });
});

describe('10進の文字', () => {
  it('小数の桁が0の通貨と2の通貨で、最小の単位の整数と10進の文字を行き来すること', () => {
    expect(parseMoneyInput('9,800', 'jpy')).toBe(9800);
    expect(parseMoneyInput('98.5', 'usd')).toBe(9850);
    expect(parseMoneyInput('0.05', 'usd')).toBe(5);
    expect(minorToDecimalText(9800, 'jpy')).toBe('9800');
    expect(minorToDecimalText(9850, 'usd')).toBe('98.50');
    expect(minorToDecimalText(5, 'usd')).toBe('0.05');
    expect(minorToDecimalText(-5, 'usd')).toBe('-0.05');
  });

  it('通貨の小数の桁を超える入力は丸めずに拒み、負の値は signed のときだけ受け、上限を超える値は拒むこと', () => {
    expect([parseMoneyInput('9800.5', 'jpy'), parseMoneyInput('98.505', 'usd'), parseMoneyInput('-100', 'jpy'), parseMoneyInput('1e3', 'jpy'), parseMoneyInput('', 'jpy'), parseMoneyInput('9007199254740992', 'jpy')]).toEqual([null, null, null, null, null, null]);
    expect(parseMoneyInput('-100', 'jpy', { signed: true })).toBe(-100);
  });
});

describe('丸めと和', () => {
  it('4つの方式で最小の単位に丸め、負の値は0を中心に対称であること', () => {
    const values = [2.5, 3.5, 2.4, 2.6, -2.5, 2];
    expect(values.map((v) => roundMinor(v, 'half_up'))).toEqual([3, 4, 2, 3, -3, 2]);
    expect(values.map((v) => roundMinor(v, 'down'))).toEqual([2, 3, 2, 2, -2, 2]);
    expect(values.map((v) => roundMinor(v, 'up'))).toEqual([3, 4, 3, 3, -3, 2]);
    expect(values.map((v) => roundMinor(v, 'half_even'))).toEqual([2, 4, 2, 3, -2, 2]);
  });

  it('通貨の違う額は足さず、通貨ごとの行を一覧の順で返すこと', () => {
    expect(sumByCurrency([{ amount: 100, currency: 'usd' }, { amount: 9800, currency: 'jpy' }, { amount: -50, currency: 'usd' }])).toEqual([{ amount: 9800, currency: 'jpy' }, { amount: 50, currency: 'usd' }]);
    expect(sumByCurrency([])).toEqual([]);
  });
});

describe('均等の分割', () => {
  const amounts = (total: number, count: number, remainder: 'first' | 'last') => splitMoney({ amount: total, currency: 'jpy' }, count, remainder).map((m) => m.amount);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  it('割り切れない端数を初回か最終回に寄せ、和が合計に一致すること', () => {
    expect(amounts(100000, 3, 'first')).toEqual([33334, 33333, 33333]);
    expect(amounts(100000, 3, 'last')).toEqual([33333, 33333, 33334]);
    for (const [total, count] of [[100000, 3], [1, 4], [999_999_999, 7], [5, 1]] as const) for (const place of ['first', 'last'] as const) expect(sum(amounts(total, count, place))).toBe(total);
  });

  it('負の額は正の額と同じ回に端数を寄せ、和が合計に一致すること', () => {
    expect(amounts(-100000, 3, 'first')).toEqual([-33334, -33333, -33333]);
    expect(amounts(-100000, 3, 'last')).toEqual([-33333, -33333, -33334]);
    expect(sum(amounts(-7, 4, 'last'))).toBe(-7);
  });

  it('回数は1以上の整数に切り捨て、通貨を保つこと', () => {
    expect(splitMoney({ amount: 1050, currency: 'usd' }, 0, 'first')).toEqual([{ amount: 1050, currency: 'usd' }]);
    expect(amounts(10, 2.9, 'first')).toEqual([5, 5]);
  });
});

describe('表示', () => {
  it('既定は日本語でも記号で、円は半角の「¥」、負の値は「−」を前に付けること', () => {
    expect(formatMoney({ amount: 9800, currency: 'jpy' })).toBe('¥9,800');
    expect(formatMoney({ amount: 9850, currency: 'usd' })).toBe('$98.50');
    expect(formatMoney({ amount: -9800, currency: 'jpy' })).toBe('−¥9,800');
    expect(formatMoney({ amount: 9850, currency: 'usd' }, { locale: 'en' })).toBe('$98.50');
  });

  it('名前の形を選べ、空の値は「—」であること', () => {
    expect(formatMoney({ amount: 9800, currency: 'jpy' }, { style: 'name' })).toBe('9,800円');
    expect(formatMoney({ amount: 9850, currency: 'usd' }, { style: 'name' })).toBe('98.50米ドル');
    expect(formatMoney(null)).toBe('—');
  });

  it('通貨の名前は言語ごとの名前であること', () => {
    expect([currencyName('jpy'), currencyName('usd'), currencyName('usd', 'en')]).toEqual(['日本円', '米ドル', 'US Dollar']);
  });
});

describe('表のセルの金額の文字', () => {
  it('記号、通貨の符号、「円」から通貨を決め、なければ既定の通貨にすること', () => {
    expect(parseMoneyText('¥9,800', 'usd')).toEqual({ amount: 9800, currency: 'jpy' });
    expect(parseMoneyText('9,800円', 'usd')).toEqual({ amount: 9800, currency: 'jpy' });
    expect(parseMoneyText('98.50 usd', 'jpy')).toEqual({ amount: 9850, currency: 'usd' });
    expect(parseMoneyText('9800', 'jpy')).toEqual({ amount: 9800, currency: 'jpy' });
  });

  it('表示の書式の負の額を読み戻せること', () => {
    expect(parseMoneyText(formatMoney({ amount: -9800, currency: 'jpy' }), 'usd', { signed: true })).toEqual({ amount: -9800, currency: 'jpy' });
    expect(parseMoneyText('¥-9,800', 'usd', { signed: true })).toEqual({ amount: -9800, currency: 'jpy' });
    expect(parseMoneyText('−¥-9,800', 'jpy', { signed: true })).toBeNull();
  });

  it('一覧にない通貨、記号と符号の食い違い、桁の超過、許さない負の値は null にすること', () => {
    expect(parseMoneyText('100 EUR', 'jpy')).toBeNull();
    expect(parseMoneyText('$100 JPY', 'jpy')).toBeNull();
    expect(parseMoneyText('¥98.5', 'jpy')).toBeNull();
    expect(parseMoneyText('-100', 'jpy')).toBeNull();
    expect(parseMoneyText('-100', 'jpy', { signed: true })).toEqual({ amount: -100, currency: 'jpy' });
  });
});

describe('短い表示と単位の大きさの数', () => {
  it('短い表示は記号を半角の「¥」にそろえ、負の値にマイナスの記号を付けること', () => {
    expect(formatMoneyCompact({ amount: 125_000, currency: 'jpy' })).toBe('¥12.5万');
    expect(formatMoneyCompact({ amount: -120_000_000, currency: 'jpy' }, { fractionDigits: 0 })).toBe('−¥1億');
    expect(formatMoneyCompact({ amount: 123_400, currency: 'usd' }, { locale: 'en' })).toBe('$1.2K');
  });

  it('単価は最小の単位より細かい桁を末尾の0なしで示し、記号を半角の「¥」にそろえること', () => {
    expect(formatUnitPrice(0.15, 'jpy', { style: 'name' })).toBe('0.15円');
    expect(formatUnitPrice(1500, 'jpy', { style: 'name' })).toBe('1,500円');
    expect(formatUnitPrice(0.1234, 'jpy', { maxFractionDigits: 4 })).toBe('¥0.1234');
    expect(formatUnitPrice(0.0049, 'usd', { locale: 'en' })).toBe('$0.0049');
  });

  it('通貨の単位の大きさの数は最小の単位に四捨五入した金額にすること', () => {
    expect(moneyOfMajor(98.5, 'usd')).toEqual({ amount: 9850, currency: 'usd' });
    expect(moneyOfMajor(9800, 'jpy')).toEqual({ amount: 9800, currency: 'jpy' });
  });
});
