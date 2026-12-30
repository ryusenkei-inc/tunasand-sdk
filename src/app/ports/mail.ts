import type { AppMailDeclaration, AppMailSkipReason } from './types.ts';
import type * as Gen from '../../gen/app/types.gen.ts';
import { allOf } from '../../internal/allOf.ts';
import type { Immutable } from '../../internal/immutable.ts';

/* メールの送信の値（型は文書 app.json の生成。中身に Blob と Uint8Array を持つ型はここで書く） */

/** 能力の要素（送信） */
const MAIL_CAPABILITIES = { send: 'mail:send' } as const satisfies Readonly<Record<keyof AppMailDeclaration, string>>;
/** 上限（1回の送信の添付の数と合計のバイト数、添付の名前の字数） */
const APP_MAIL_LIMITS = { attachmentsMax: 5, attachmentsMaxBytes: 10_485_760, attachmentNameMaxChars: 200 } as const satisfies Readonly<Record<string, number>>;
/** 送らなかった理由（suppressed: 抑止の一覧、no_consent: 同意の目的で送れない、domain_unverified: 差出人のドメインが未検証、test_environment: 送信の方針が live でない） */
const APP_MAIL_SKIP_REASONS = allOf<AppMailSkipReason>()(['suppressed', 'no_consent', 'domain_unverified', 'test_environment']);
/** 送るメールの上限（件名と本文の字数、References の数、アドレスと表示名とドメインの字数） */
export const OUTGOING_MAIL_LIMITS = { subjectMaxChars: 200, textMaxChars: 20_000, referencesMax: 20, addressMaxChars: 254, nameMaxChars: 200, domainMaxChars: 253 } as const satisfies Readonly<Record<string, number>>;
/** メールのドメインの確認の状態 */
export type MailDomainStatus = Immutable<Gen.MailDomainStatus>;
export const MAIL_DOMAIN_STATUSES = ['pending', 'verified', 'failed'] as const satisfies readonly MailDomainStatus[];

const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const DOMAIN = /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MESSAGE_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}@[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/;

/** 送れるアドレスの形か（ASCII のアドレスだけ） */
const isMailAddress = (value: string): boolean => value.length <= OUTGOING_MAIL_LIMITS.addressMaxChars && ADDRESS.test(value);
/** アドレスのドメイン（小文字） */
const mailDomainOf = (address: string): string => address.slice(address.lastIndexOf('@') + 1).toLowerCase();
/** 登録できるドメインの形か（小文字の ASCII。国際化ドメインは Punycode で渡す） */
export const isMailDomain = (value: string): boolean => value.length <= OUTGOING_MAIL_LIMITS.domainMaxChars && DOMAIN.test(value);
/** Message-ID の形か（山括弧つき、`@` を1つ含む） */
const isMessageId = (value: string): boolean => MESSAGE_ID.test(value);

/** 添付（name は受け手に見せるファイルの名前、contentType は MIME の型） */
export type AppMailAttachment = Readonly<{ name: string; contentType: string; content: Blob }>;

/**
 * メールの送信の依頼（テキストと添付）
 * - from: 差出人、replyTo: 返信先（どちらもドメインはプロジェクトの検証済みのドメイン）
 * - inReplyTo、references: 返信の元の Message-ID と、スレッドの Message-ID の連なり（山括弧つき）
 * - purpose: 同意の目的、key: 依頼を見分ける鍵（重複を除くのは呼ぶアプリ）、attachments: 添付（APP_MAIL_LIMITS まで）
 */
export type AppMailSendRequest = Readonly<{
  to: string;
  from: Readonly<{ address: string; name?: string }>;
  replyTo?: string;
  subject: string;
  text: string;
  inReplyTo?: string;
  references?: readonly string[];
  attachments?: readonly AppMailAttachment[];
  purpose: string;
  key: string;
}>;

/** 送る添付（filename は受け手に見せる名前、contentType は MIME の型） */
export type OutgoingMailAttachment = Readonly<{ filename: string; contentType: string; content: Uint8Array }>;

/**
 * コアの関門を通した送るメール（送信の部品に渡す）
 * - inReplyTo、references: 返信の元の Message-ID と、スレッドの Message-ID の連なり（古い順）
 * - key: 送信の依頼の鍵（送信の部品が冪等の鍵に使う）
 */
export type OutgoingMail = Readonly<{
  from: Readonly<{ address: string; name?: string }>;
  to: Readonly<{ address: string }>;
  replyTo?: string;
  subject: string;
  text: string;
  inReplyTo?: string;
  references?: readonly string[];
  attachments?: readonly OutgoingMailAttachment[];
  key: string;
}>;

/** 外への要求の関数（送信の部品に渡す） */
export type MailTransportEgress = (input: string | URL, init?: RequestInit) => Promise<Response>;
