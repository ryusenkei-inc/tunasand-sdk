import type * as gen from '../../gen/app/types.gen.ts';
import { MessageAddressSchema, MessageReadRequestSchema, MessageReceivedInputSchema, MessageSenderSchema, MessageSendRequestSchema, PortMessageSchema, ReceivedItemSchema } from '../../gen/app/schemas.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';
import type { MessageRecipient } from './types.ts';

/* メッセージの送受信のポートの値（型は文書 app.json の生成）
   - 中身に Blob を持つ型は、文書の型のファイルの項目を Blob にする */

/** 受信のイベント */
export const MESSAGE_RECEIVED = 'message.received';
/** 画像と動画の取り込みの済んだイベント */
export const MESSAGE_MEDIA_READY = 'message.media_ready';

/**
 * 上限（文書の部品から。1回の送信のメッセージの数、テキストの字数、URL の字数、受信の操作のデータの字数、
 * イベントの ID の字数、既読の値の字数、返信の値の字数、アドレスの字数、名前の字数、件名の字数、送信の上限のキーの字数）
 */
export const MESSAGE_LIMITS = {
  perSend: MessageSendRequestSchema.properties.messages.maxItems,
  textMaxChars: PortMessageSchema.anyOf[0].properties.text.maxLength,
  urlMaxChars: PortMessageSchema.anyOf[1].properties.url.maxLength,
  actionDataMaxChars: ReceivedItemSchema.anyOf[6].properties.data.maxLength,
  eventIdMaxChars: MessageReceivedInputSchema.properties.event_id.maxLength,
  readMarkMaxChars: MessageReadRequestSchema.properties.read_mark.maxLength,
  replyMarkMaxChars: MessageReceivedInputSchema.properties.reply_mark.anyOf[0].maxLength,
  addressMaxChars: MessageAddressSchema.properties.address.maxLength,
  nameMaxChars: MessageSenderSchema.anyOf[1].properties.name.maxLength,
  subjectMaxChars: MessageSendRequestSchema.properties.subject.maxLength,
  throttleKeyMaxChars: MessageSendRequestSchema.properties.throttle.maxLength,
} as const;

/** メッセージ（kind は能力） */
export type PortMessage = Immutable<gen.PortMessage>;

/** 送信のメッセージ */
export type OutgoingMessage = Immutable<gen.OutgoingMessage>;

/** 受信の1件（action は操作の受け取りのデータ） */
export type ReceivedItem = Immutable<gen.ReceivedItem>;

/** 送信の依頼 */
export type MessageSendRequest = Immutable<gen.MessageSendRequest>;
/** 受信のイベント */
export type MessageReceived = Immutable<gen.MessageReceived>;
/** アプリの on が受ける受信の data */
export type MessageReceivedData = Immutable<gen.MessageReceivedData>;
/** プロバイダーが出す受信 */
export type MessageReceivedInput = Immutable<gen.MessageReceivedInput>;

/** 中身に解いた添付（プロバイダーが受ける） */
export type MessageAttachment = Omit<Immutable<gen.MessageAttachment>, 'content'> & Readonly<{ content: Blob }>;

/** プロバイダーが受けるメッセージ（添付は中身に解いたもの） */
export type ProviderMessage = PortMessage | Readonly<{ kind: 'file'; attachment: MessageAttachment }>;

/** プロバイダーが受ける送信の依頼（相手はコアが解いた宛先） */
export type ProviderSendRequest = Omit<MessageSendRequest, 'messages' | 'to' | 'throttle'> & Readonly<{ to: MessageRecipient; messages: readonly ProviderMessage[] }>;

/** 受信の本文の読み取りの結果（processing は取り込み中、gone は消えた本文） */
export type MessageContentResult =
  | (Omit<Extract<Immutable<gen.MessageContentResult>, Readonly<{ status: 'ready' }>>, 'body'> & Readonly<{ body: Blob }>)
  | Exclude<Immutable<gen.MessageContentResult>, Readonly<{ status: 'ready' }>>;
