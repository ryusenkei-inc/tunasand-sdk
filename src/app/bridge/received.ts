/* host から届いた値の形の検査（握手の文脈、知らせ、依頼の返事）。形の違う値は受けない */
import { isRecord, isText, isTextOrNull, isTexts, oneOf } from '../../internal/guards.ts';
import { BRIDGE_CAN_AREAS, BRIDGE_ERRORS, EMBED_SLOTS, type BridgeContext, type BridgeError, type BridgeEventName, type BridgeEvents, type BridgeRecordEdit, type BridgeRequestKind, type BridgeResults, type BridgeTheme } from './protocol.ts';
import { REMOTE_FORMATS, type RemoteEventValue, type RemoteValue } from './remote.ts';

type Guard<T> = (v: unknown) => v is T;

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const isNumber = (v: unknown): v is number => typeof v === 'number';
const optional =
  <T>(is: Guard<T>) =>
  (v: unknown): v is T | undefined =>
    v === undefined || is(v);
const listOf =
  <T>(is: Guard<T>) =>
  (v: unknown): v is readonly T[] =>
    Array.isArray(v) && v.every(is);

const isTheme = (v: unknown): v is BridgeTheme => isRecord(v) && oneOf(['light', 'dark'])(v.scheme) && isRecord(v.tokens) && Object.values(v.tokens).every(isText);

const remoteOf = (v: unknown): NonNullable<BridgeContext['remote']> | null =>
  isRecord(v) && isText(v.screen) && Array.isArray(v.formats) && isTexts(v.images) ? { screen: v.screen, formats: v.formats.filter(oneOf(REMOTE_FORMATS)), images: v.images } : null;

/** 握手の文脈（知らない運びの形は除く） */
export function bridgeContextOf(v: unknown): BridgeContext | null {
  if (!isRecord(v)) return null;
  const { version, project, embed, slot, collection, record, channel, field, path, records, account, locale, region, theme, dialog, remote } = v;
  if (!isNumber(version) || !isText(project) || !isRecord(embed) || !isText(embed.id) || !isText(embed.label) || !oneOf(EMBED_SLOTS)(slot)) return null;
  if (!isTextOrNull(collection) || !isTextOrNull(record) || !optional(isText)(channel) || !optional(isText)(field) || !isText(path) || !isTexts(records)) return null;
  if (!isRecord(account) || !isText(account.id) || !isText(locale) || !isRecord(region) || !isText(region.currency) || !isText(region.timeZone) || !isTheme(theme)) return null;
  const opened = dialog === null ? null : isRecord(dialog) ? { data: dialog.data } : undefined;
  const hosted = remote === undefined ? undefined : remoteOf(remote);
  if (opened === undefined || hosted === null) return null;
  return {
    version,
    project,
    embed: { id: embed.id, label: embed.label },
    slot,
    collection,
    record,
    ...(channel !== undefined && { channel }),
    ...(field !== undefined && { field }),
    path,
    records,
    account: { id: account.id },
    locale,
    region: { currency: region.currency, timeZone: region.timeZone },
    theme,
    dialog: opened,
    ...(hosted && { remote: hosted }),
  };
}

/** 依頼の失敗の理由（知らない理由は failed） */
export const bridgeErrorOf = (v: unknown): BridgeError => BRIDGE_ERRORS.find((e) => e === v) ?? 'failed';

const isRecordEdit = (v: unknown): v is BridgeRecordEdit =>
  isRecord(v) &&
  oneOf(['idle', 'dirty', 'saving', 'waiting', 'saved', 'error'])(v.state) &&
  isTexts(v.actions) &&
  (v.live === null || (isRecord(v.live) && isText(v.live.state))) &&
  ['managed', 'published', 'hasDraft', 'scheduled', 'others', 'canPublish', 'canPublishNow', 'submitter'].every((k) => isBoolean(v[k])) &&
  isText(v.publishedAt);

const isRemoteValue = (v: unknown): v is RemoteValue =>
  v === null || isBoolean(v) || isNumber(v) || isText(v) || (Array.isArray(v) ? v.every(isRemoteValue) : isRecord(v) && Object.values(v).every(isRemoteValue));

const isRemoteObjectValue = (v: Readonly<Record<string, unknown>>): boolean =>
  (isText(v.item) && isText(v.list) && isNumber(v.index)) ||
  (isText(v.option) && isTextOrNull(v.path) && isNumber(v.index)) ||
  (oneOf(['all', 'any'])(v.op) && listOf(isRemoteValue)(v.items)) ||
  (isText(v.type) && optional(isText)(v.activity)) ||
  (isText(v.id) && isBoolean(v.desc)) ||
  (oneOf(['uploading', 'processing', 'done', 'failed', 'canceled'])(v.state) && isRecord(v.file) && isText(v.file.name) && isNumber(v.file.size) && isTextOrNull(v.file.id) && isTextOrNull(v.failure));

const isRemoteEventValue = (v: unknown): v is RemoteEventValue => v === null || isBoolean(v) || isNumber(v) || isText(v) || isTexts(v) || (isRecord(v) && isRemoteObjectValue(v));

/** 知らせ（種類と、種類の形の data） */
export type BridgeEvent<E extends BridgeEventName = BridgeEventName> = { [K in E]: Readonly<{ name: K; data: BridgeEvents[K] }> }[E];

const EVENT_GUARDS: { readonly [E in BridgeEventName]: Guard<BridgeEvents[E]> } = {
  values: (v): v is BridgeEvents['values'] => isRecord(v) && isRecord(v.values) && optional(isRecordEdit)(v.record),
  theme: isTheme,
  route: (v): v is BridgeEvents['route'] => isRecord(v) && isText(v.path),
  invoke: (v): v is BridgeEvents['invoke'] => isRecord(v) && isText(v.handler) && isRemoteEventValue(v.value),
  end: (v): v is BridgeEvents['end'] => isRecord(v),
};

const EVENT_NAMES = ['values', 'theme', 'route', 'invoke', 'end'] as const satisfies readonly BridgeEventName[];

const eventOf = <E extends BridgeEventName>(name: E, data: unknown): BridgeEvent<E> | null => (EVENT_GUARDS[name](data) ? { name, data } : null);

/** 知らせ（知らない種類と形の違う data は null） */
export const bridgeEventOf = (name: unknown, data: unknown): BridgeEvent | null => {
  const known = EVENT_NAMES.find((key) => key === name);
  return known === undefined ? null : eventOf(known, data);
};

const none = () => null;
const isTextTable = (v: unknown): v is Readonly<Record<string, string>> => isRecord(v) && Object.values(v).every(isText);
const isCanAreas = listOf(oneOf(BRIDGE_CAN_AREAS));

/** 依頼の種類ごとの返事（形の違う返事は undefined。値を返さない依頼は null） */
export const BRIDGE_RESULT_READERS: { readonly [K in BridgeRequestKind]: (v: unknown) => BridgeResults[K] | undefined } = {
  resize: none,
  navigate: none,
  history: none,
  toast: none,
  confirm: (v) => (isRecord(v) && isBoolean(v.confirmed) ? { confirmed: v.confirmed } : undefined),
  open: (v) => (isRecord(v) && isBoolean(v.opened) ? { opened: v.opened } : undefined),
  download: none,
  copy: none,
  upload: (v) => (isRecord(v) && isText(v.id) && isText(v.name) ? { id: v.id, name: v.name } : undefined),
  setValues: (v) => (isRecord(v) && isTexts(v.applied) ? { applied: v.applied } : undefined),
  openDialog: (v) => (isRecord(v) ? { result: v.result } : undefined),
  closeDialog: none,
  openAppDialog: (v) => (isRecord(v) ? { result: v.result } : undefined),
  displayNames: (v) => (isRecord(v) && isTextTable(v.names) ? { names: v.names } : undefined),
  sessionToken: (v) => (isRecord(v) && isText(v.token) ? { token: v.token } : undefined),
  can: (v) => (isRecord(v) && isCanAreas(v.allowed) ? { allowed: v.allowed } : undefined),
  request: (v) => (isRecord(v) && isNumber(v.status) ? { status: v.status, body: v.body } : undefined),
  authorizeConnection: none,
  recordEdit: (v) => (isRecord(v) && isBoolean(v.done) ? { done: v.done } : undefined),
  render: none,
};
