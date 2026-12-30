import type { PaymentDisputeState, PriceInterval, PriceKind, SubscriptionChangeTiming, SubscriptionStatus } from './types.ts';
import { allOf } from '../../internal/allOf.ts';

/* 決済のポートの値（型は文書 app.json の生成。手数料の率と額はコアが要求と手数料の条件の値で渡す） */

/** 決済のチャネルの能力 */
export const PAYMENT_CHECKOUT_CAPABILITY = 'payment.checkout';
/** 申し込みの戻り先の、外部のサービスの申し込みの ID の印 */
export const PAYMENT_CHECKOUT_REF = '{CHECKOUT_REF}';
const PRICE_KINDS = allOf<PriceKind>()(['one_time', 'recurring']);
const PRICE_INTERVALS = allOf<PriceInterval>()(['month', 'year']);
export const SUBSCRIPTION_STATUSES = allOf<SubscriptionStatus>()(['incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'paused', 'canceled']);
const SUBSCRIPTION_CHANGE_TIMINGS = allOf<SubscriptionChangeTiming>()(['now', 'period_end']);
const PAYMENT_DISPUTE_STATES = allOf<PaymentDisputeState>()(['open', 'won', 'lost']);
/** 上限（名前の字数、取引の条件の字数、金額、外部の ID とイベントの ID の字数、URL の字数） */
export const PAYMENT_LIMITS = { nameMaxChars: 200, termsMaxChars: 2000, amountMax: 99_999_999, refMaxChars: 255, urlMaxChars: 2000 } as const satisfies Readonly<Record<string, number>>;
/** 決済の記録のイベント */
export const PAYMENT_RECORDED = 'payment.recorded';
