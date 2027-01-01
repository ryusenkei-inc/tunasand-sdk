import { Validator } from '@cfworker/json-schema';
import {
  ActivityEventDataSchema,
  AddressChannelSchema,
  AppRecordSavedSchema,
  CalendarChannelStateChangedSchema,
  CalendarEventChangedSchema,
  CalendarMeetingStateSchema,
  CurrencySchema,
  EmailConfirmationRequestedDataSchema,
  EndUserMergedDataSchema,
  EndUserStatusSchema,
  EndUserStatusDataSchema,
  EntitlementSavedDataSchema,
  EventEndUserSchema,
  EventSubjectSchema,
  FinishedMediaStateSchema,
  FormSubmittedDataSchema,
  ImportCompletedDataSchema,
  LabelEventDataSchema,
  MediaCompletedSchema,
  MediaFailureCodeSchema,
  MediaKindSchema,
  MessageMediaReadySchema,
  MessageMediaStateSchema,
  MessageReceivedDataSchema,
  PaymentDisputeStateSchema,
  PaymentRecordedDataSchema,
  PriceKindSchema,
  ReceivedItemSchema,
  SearchChannelStateChangedSchema,
  WebhookChangeActionSchema,
} from '../../gen/app/schemas.gen.ts';
import type { AppHeldEvent } from './declarations.ts';
import type { AppEventName } from './types.ts';

/* 照らすイベントの値の解釈: 種類ごとの data を文書の部品で確かめる（種類と data の部品の対応は AppEventDataMap と同じ） */

/** 照らすイベントの検査が参照を解く部品（文書の参照の閉包と同じことは heldEvent.test.ts が確かめる） */
export const HELD_EVENT_SCHEMAS = {
  ActivityEventData: ActivityEventDataSchema,
  AddressChannel: AddressChannelSchema,
  AppRecordSaved: AppRecordSavedSchema,
  CalendarChannelStateChanged: CalendarChannelStateChangedSchema,
  CalendarEventChanged: CalendarEventChangedSchema,
  CalendarMeetingState: CalendarMeetingStateSchema,
  Currency: CurrencySchema,
  EmailConfirmationRequestedData: EmailConfirmationRequestedDataSchema,
  EndUserMergedData: EndUserMergedDataSchema,
  EndUserStatus: EndUserStatusSchema,
  EndUserStatusData: EndUserStatusDataSchema,
  EntitlementSavedData: EntitlementSavedDataSchema,
  EventEndUser: EventEndUserSchema,
  EventSubject: EventSubjectSchema,
  FinishedMediaState: FinishedMediaStateSchema,
  FormSubmittedData: FormSubmittedDataSchema,
  ImportCompletedData: ImportCompletedDataSchema,
  LabelEventData: LabelEventDataSchema,
  MediaCompleted: MediaCompletedSchema,
  MediaFailureCode: MediaFailureCodeSchema,
  MediaKind: MediaKindSchema,
  MessageMediaReady: MessageMediaReadySchema,
  MessageMediaState: MessageMediaStateSchema,
  MessageReceivedData: MessageReceivedDataSchema,
  PaymentDisputeState: PaymentDisputeStateSchema,
  PaymentRecordedData: PaymentRecordedDataSchema,
  PriceKind: PriceKindSchema,
  ReceivedItem: ReceivedItemSchema,
  SearchChannelStateChanged: SearchChannelStateChangedSchema,
  WebhookChangeAction: WebhookChangeActionSchema,
};

const ref = (name: keyof typeof HELD_EVENT_SCHEMAS) => ({ $ref: `#/components/schemas/${name}` });

/** 種類ごとの data の形（end_user.created の data は空のオブジェクト） */
export const HELD_EVENT_DATA = {
  'record.saved': ref('AppRecordSaved'),
  'form.submitted': ref('FormSubmittedData'),
  'end_user.created': { type: 'object', maxProperties: 0 },
  'end_user.status_changed': ref('EndUserStatusData'),
  'end_user.deleted': ref('EndUserStatusData'),
  'end_user.merged': ref('EndUserMergedData'),
  'end_user.email_confirmation_requested': ref('EmailConfirmationRequestedData'),
  'import.completed': ref('ImportCompletedData'),
  'label.attached': ref('LabelEventData'),
  'label.detached': ref('LabelEventData'),
  'activity.occurred': ref('ActivityEventData'),
  'activity.rescheduled': ref('ActivityEventData'),
  'activity.retracted': ref('ActivityEventData'),
  'message.received': ref('MessageReceivedData'),
  'message.media_ready': ref('MessageMediaReady'),
  'calendar.event_changed': ref('CalendarEventChanged'),
  'calendar.channel_state_changed': ref('CalendarChannelStateChanged'),
  'search.channel_state_changed': ref('SearchChannelStateChanged'),
  'transcription.completed': ref('MediaCompleted'),
  'image_generation.completed': ref('MediaCompleted'),
  'speech_synthesis.completed': ref('MediaCompleted'),
  'payment.recorded': ref('PaymentRecordedData'),
  'entitlement.saved': ref('EntitlementSavedData'),
} satisfies Readonly<Record<AppEventName, object>>;

const HELD_EVENT_SCHEMA = {
  type: 'object',
  required: ['type', 'subject', 'end_user', 'data'],
  properties: { subject: ref('EventSubject'), end_user: ref('EventEndUser') },
  anyOf: Object.entries(HELD_EVENT_DATA).map(([type, data]) => ({ properties: { type: { const: type }, data } })),
  components: { schemas: HELD_EVENT_SCHEMAS },
};

// 検査器は部品に解いた参照を書き込むため、値の複製を渡す
const HELD_EVENT_VALIDATOR = new Validator(JSON.parse(JSON.stringify(HELD_EVENT_SCHEMA)), '2020-12', true);

const isHeldEvent = (value: unknown): value is AppHeldEvent => HELD_EVENT_VALIDATOR.validate(value).valid;

/** 値を照らすイベントとして読む（受けたイベントか、覚えた起点の JSON。種類、対象、人、種類ごとの data の形が合わなければ null） */
export const heldEventOf = (value: unknown): AppHeldEvent | null => (isHeldEvent(value) ? value : null);
