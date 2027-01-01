import type * as W from '../../gen/workspace/types.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';
import { OfferViewSchema, PaymentCheckoutCapabilitySchema, PaymentCheckoutSchema, PriceViewSchema, SubscriptionStatusSchema } from '../../gen/app/schemas.gen.ts';

/* 決済のポートの値（型は文書 app.json の生成。手数料の率と額はコアが要求と手数料の条件の値で渡す） */

/** 決済のチャネルの能力 */
export const PAYMENT_CHECKOUT_CAPABILITY = PaymentCheckoutCapabilitySchema.const;
/** 申し込みの戻り先の、外部のサービスの申し込みの ID の印 */
export const PAYMENT_CHECKOUT_REF = '{CHECKOUT_REF}';
export const SUBSCRIPTION_STATUSES = SubscriptionStatusSchema.enum;
/** 上限（名前の字数、取引の条件の字数、金額、外部の ID の字数、URL の字数。文書の OfferView、PriceView、PaymentCheckout） */
export const PAYMENT_LIMITS = {
  nameMaxChars: OfferViewSchema.properties.name.maxLength,
  termsMaxChars: OfferViewSchema.properties.delivery_terms.anyOf[0].maxLength,
  amountMax: PriceViewSchema.properties.amount.maximum,
  refMaxChars: PaymentCheckoutSchema.properties.customer_ref.maxLength,
  urlMaxChars: PaymentCheckoutSchema.properties.url.maxLength,
} as const;
/**
 * 本人の購入の状態（subscriptions は公開の API の購読、payments は支払い）
 * - payments の entitlement は支払いの権利の期間で、active は導入先のタイムゾーンの今日に効いているか
 */
export type PaymentAccount = Readonly<{
  subscriptions: readonly Immutable<W.Subscription>[];
  payments: readonly (Immutable<W.Payment> & Readonly<{ entitlement: (Immutable<Pick<W.Entitlement, 'starts_on' | 'ends_on'>> & Readonly<{ active: boolean }>) | null }>)[];
}>;
/** 決済の記録のイベント */
export const PAYMENT_RECORDED = 'payment.recorded';
