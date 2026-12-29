import type * as Gen from '../gen/app/types.gen.ts';
import { allOf } from '../internal/allOf.ts';
import type { Immutable } from '../internal/immutable.ts';
import type { Currency } from './currencies.ts';

/* 事業の国
   国はプロジェクトの設定に1つ。言語、通貨、時間帯は別の設定で、国の行は通貨の省略の既定を導くだけ
   国を足すのは COUNTRIES に1行を足すリリースだけ。税の規則（tax.ts の TAX_RULES）のない国は、税の部分だけ未対応として示す */

/** 使える国（ISO 3166-1 alpha-2） */
export type Country = Immutable<Gen.Country>;
export const COUNTRY_CODES = allOf<Country>()(['JP', 'US']);

/** 国ごとの通貨の既定 */
export const COUNTRIES = {
  JP: { currency: 'jpy' },
  US: { currency: 'usd' },
} as const satisfies Record<Country, Readonly<{ currency: Currency }>>;

/** プロジェクトの国の作成の既定（日本を既定として書くのはここだけ） */
export const DEFAULT_COUNTRY = 'JP' as const satisfies Country;

const isCountry = (value: unknown): value is Country => typeof value === 'string' && (COUNTRY_CODES as readonly string[]).includes(value);

const names = new Map<string, Intl.DisplayNames>();

/** 国の名前（「日本」「United States」。国の選択の欄） */
export function countryName(country: Country, locale: 'ja' | 'en' = 'ja'): string {
  let display = names.get(locale);
  if (!display) names.set(locale, (display = new Intl.DisplayNames(locale === 'ja' ? 'ja-JP' : 'en-US', { type: 'region' })));
  return display.of(country) ?? country;
}
