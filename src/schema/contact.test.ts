import { describe, expect, it } from 'vitest';
import { isEmailText, isUrlText, phoneE164Of, phoneNationalOf } from './contact.ts';

describe('電話番号', () => {
  it('国内の番号は国番号に、+ で始まる番号はそのまま、全角と区切りは読み、読めなければ null', () => {
    expect(phoneE164Of('090-1234-5678')).toBe('+819012345678');
    expect(phoneE164Of('０３（１２３４）５６７８')).toBe('+81312345678');
    expect(phoneE164Of('+44 20 7946 0958')).toBe('+442079460958');
    expect(phoneE164Of('02-312-3456', 'KR')).toBe('+8223123456');
    expect(phoneE164Of('090-abcd')).toBeNull();
    expect(phoneE164Of('12')).toBeNull();
  });

  it('国内の形に戻す（ほかの国と E.164 でない値はそのまま）', () => {
    expect(phoneNationalOf('+819012345678')).toBe('09012345678');
    expect(phoneNationalOf('+442079460958')).toBe('+442079460958');
    expect(phoneNationalOf('090-1')).toBe('090-1');
  });
});

describe('メールアドレスと URL', () => {
  it('メールアドレスは @ とドメイン', () => {
    expect(isEmailText('a@example.com')).toBe(true);
    expect(['a@example', '@example.com', 'a b@example.com', 'a@example..com'].map(isEmailText)).toEqual([false, false, false, false]);
  });

  it('URL は読めて scheme が受け付けるもの', () => {
    expect(isUrlText('https://instagram.com/x')).toBe(true);
    expect(isUrlText('http://a.example', ['https'])).toBe(false);
    expect(isUrlText('javascript:alert(1)')).toBe(false);
    expect(isUrlText('instagram.com/x')).toBe(false);
  });
});
