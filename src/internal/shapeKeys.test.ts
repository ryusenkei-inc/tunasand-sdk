import { describe, expect, test } from 'vitest';
import { AppMailSendResultShape, PlatformFeeTermsShape, SaleOfferShape } from '../gen/app/shapes.gen.ts';
import { CreateMeRecordRequestShape, EnsureAppChannelSettingsRequestShape, GetPlatformFeeResponseShape, IssueEmailConfirmationsRequestShape, SendAppMailRequestShape } from '../gen/workspace/shapes.gen.ts';
import { shapeKeysOf } from './shapeKeys.ts';

describe('形の宣言に従う項目の名前の変換', () => {
  const methodFees = { card: { rate: 360 }, link: { rate: 360 }, konbini: { rate: 275, minimum: 120 }, paypay: { rate: 360 }, customer_balance: { rate: 150 }, alipay: { rate: 360 }, wechat_pay: { rate: 360 } };

  test('platform-fee の答えを、マップ methodFees のキー（支払い方法）を変えずにコードの形にし、PlatformFeeTermsShape に合うこと', () => {
    const wire = { total_rate: 600, checkout_rate: 240, checkout_method: 'customer_balance', method_fees: methodFees, refund: 'proportional', dispute: 'lost' };
    expect(GetPlatformFeeResponseShape.is(wire)).toBe(true);
    const code = shapeKeysOf(PlatformFeeTermsShape, wire);
    expect(code).toEqual({ totalRate: 600, checkoutRate: 240, checkoutMethod: 'customer_balance', methodFees, refund: 'proportional', dispute: 'lost' });
    expect(PlatformFeeTermsShape.is(code)).toBe(true);
  });

  test('参照の部品の配列の要素（prices の PriceView）と、anyOf の枝の項目をコードの形にすること', () => {
    const price = { id: 'pr-1', offer_id: 'of-1', kind: 'recurring', amount: 1000, currency: 'jpy', tax_behavior: 'inclusive', interval: 'month', entitlement_period: null, state: 'active', lookup_key: 'basic' };
    const offer = shapeKeysOf(SaleOfferShape, { id: 'of-1', name: '講座', target_collection: null, target_id: null, delivery_terms: null, cancellation_terms: null, tax_category: 'standard', state: 'active', version: 1, prices: [price] });
    expect(offer).toEqual({ id: 'of-1', name: '講座', targetCollection: null, targetId: null, deliveryTerms: null, cancellationTerms: null, taxCategory: 'standard', state: 'active', version: 1, prices: [{ id: 'pr-1', offerId: 'of-1', kind: 'recurring', amount: 1000, currency: 'jpy', taxBehavior: 'inclusive', interval: 'month', entitlementPeriod: null, state: 'active', lookupKey: 'basic' }] });
    expect(SaleOfferShape.is(offer)).toBe(true);
    const sent = shapeKeysOf(AppMailSendResultShape, { status: 'sent', message_id: '<m@example>', transport_id: 't1' });
    expect(sent).toEqual({ status: 'sent', messageId: '<m@example>', transportId: 't1' });
    expect(AppMailSendResultShape.is(sent)).toBe(true);
  });

  test('要求の形で、宣言の項目（入れ子と配列の要素と anyOf の枝を含む）を線の上の形にし、宣言のない項目は変えないこと', () => {
    const mail = shapeKeysOf(SendAppMailRequestShape, { to: 'a@example.com', from: { address: 'b@example.com', name: 'B' }, replyTo: 'c@example.com', subject: 's', text: 't', inReplyTo: '<m@example>', references: ['<m@example>'], attachments: [{ name: 'a.txt', contentType: 'text/plain', content: 'YQ==' }], purpose: 'p', key: 'k' });
    expect(mail).toEqual({ to: 'a@example.com', from: { address: 'b@example.com', name: 'B' }, reply_to: 'c@example.com', subject: 's', text: 't', in_reply_to: '<m@example>', references: ['<m@example>'], attachments: [{ name: 'a.txt', content_type: 'text/plain', content: 'YQ==' }], purpose: 'p', key: 'k' });
    expect(SendAppMailRequestShape.is(mail)).toBe(true);
    expect(shapeKeysOf(IssueEmailConfirmationsRequestShape, { endUserId: 'eu-1', requestId: 'rq-1' })).toEqual({ end_user_id: 'eu-1', request_id: 'rq-1' });
    expect(shapeKeysOf(IssueEmailConfirmationsRequestShape, { recordId: 'r1', extraKey: { innerKey: 1 } })).toEqual({ record_id: 'r1', extraKey: { innerKey: 1 } });
  });

  test('レコードの項目のキーと設定のマップのキーは、名前の形によらず変えないこと', () => {
    const values = { titleKey: 'a', body_key: { innerKey: 1 } };
    expect(shapeKeysOf(CreateMeRecordRequestShape, values)).toEqual(values);
    expect(shapeKeysOf(EnsureAppChannelSettingsRequestShape, { settings: values })).toEqual({ settings: values });
  });
});
