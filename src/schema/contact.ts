/* 連絡先の種類の値（email・phone・url）の検査と保存の形 */

/** 電話番号の国と国番号（国内の番号は先頭の0を国番号に替える） */
export const PHONE_REGIONS = { JP: '81', KR: '82', TW: '886', CN: '86', GB: '44' } as const satisfies Record<string, string>;
export type PhoneRegion = keyof typeof PHONE_REGIONS;
export const PHONE_REGION_IDS = Object.keys(PHONE_REGIONS) as [PhoneRegion, ...PhoneRegion[]];
export const DEFAULT_PHONE_REGION: PhoneRegion = 'JP';

/** URL の項目が受け付ける scheme */
export const URL_SCHEMES = ['https', 'http'] as const;
export type UrlScheme = (typeof URL_SCHEMES)[number];

const E164 = /^\+[1-9]\d{6,14}$/;
const PHONE_INPUT = /^\+?[\d\s().-]+$/;
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** 入力の電話番号を E.164 に（+ で始まれば国番号つき、ほかは region の国内の番号。全角は半角に読む。読めなければ null） */
export function phoneE164Of(input: string, region: PhoneRegion = DEFAULT_PHONE_REGION): string | null {
  const text = input.normalize('NFKC').trim();
  if (!PHONE_INPUT.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  const e164 = text.startsWith('+') ? `+${digits}` : `+${PHONE_REGIONS[region]}${digits.replace(/^0/, '')}`;
  return E164.test(e164) ? e164 : null;
}

/** E.164 の番号を region の国内の形に（ほかの国の番号と E.164 でない値はそのまま） */
export function phoneNationalOf(value: string, region: PhoneRegion = DEFAULT_PHONE_REGION): string {
  const prefix = `+${PHONE_REGIONS[region]}`;
  return E164.test(value) && value.startsWith(prefix) ? `0${value.slice(prefix.length)}` : value;
}

/** メールアドレスの形（@ とドメイン、保存は小文字） */
export const isEmailText = (v: string): boolean => EMAIL.test(v);

/** URL として読めて scheme が schemes にあるか */
export function isUrlText(v: string, schemes: readonly UrlScheme[] = URL_SCHEMES): boolean {
  try {
    return (schemes as readonly string[]).includes(new URL(v).protocol.slice(0, -1));
  } catch {
    return false;
  }
}
