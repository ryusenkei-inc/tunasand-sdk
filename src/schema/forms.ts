import { type Collection, END_USER_FIELD_TYPE, endUserFieldsOf, type EndUserField, type FieldDef, initialValueOf, isInputField, isListCollection } from './collection.ts';
import { schemaProblemText as text } from './problems.ts';

/* フォームの宣言 form: 外からの送信を、コレクションの1レコードとして受け付ける
   受付はコアの1つの口（配信 API の /forms/<コレクション>）。送信の閲覧と対応はコレクションの権限で、レコードは配信しない
   - 送信者 submitter: anyone は API キーの操作 submit、end_user は ID トークンで確認した本人（1つのエンドユーザーへの参照のフィールドに入れる）
   - 送信者が書けるのは fields に挙げたフィールドだけ
   - required_when: 同じ送信のほかの選択肢のフィールドが、挙げた値のときだけ必須
   - hosts: URL のホスト。exact は完全一致、subdomains_of はそのホストとサブドメイン、site は導入先のサイト
   - bot_challenge: 匿名の送信（anyone）のボット対策の検証。省略は必須で、false だけが外す。end_user のフォームは ID トークンで本人を確かめるので書かない
   - create_end_user: 匿名の送信から未確認のエンドユーザーを作るか（formLeadOf）。省略は作り、false だけが外す。end_user のフォームは書かない
   - confirm_email: 匿名の送信で作った未確認のエンドユーザーに、回答のアドレスの確認のメールを送るか。true だけが送る。end_user のフォームは書かない
     フォームのアプリの設定 confirmEmail の値は、一度だけの移行が写した（core の forms/confirmEmailMigration.ts）
   - handled: 対応の状態の選択肢のフィールドと対応済みの値、対応済みから残す日数
     過ぎたら通常の削除。ゴミ箱のあるコレクションではゴミ箱へ移り、個人の情報が消えるのはゴミ箱の期間の後
   仕組みが決める値の印 managed（人と AI の入力の対象外）
   - form_version: 設問の版。受付が必ず書き、同じ人と版の送信を1回だけにする。一括の取り込みは入力の値を書き（作成と更新）、ほかの受付の外で作った行は空
   - form_handled_at: 対応済みになった日時。保存のときに対応の状態から決める */

export const FORM_SUBMITTERS = ['anyone', 'end_user'] as const;
export type FormSubmitter = (typeof FORM_SUBMITTERS)[number];

export type FormHosts = Readonly<{ site?: boolean; exact?: readonly string[]; subdomains_of?: readonly string[] }>;

export type FormFieldDef = Readonly<{ key: string; required_when?: Readonly<{ key: string; in: readonly string[] }>; hosts?: FormHosts }>;

export type FormDef = Readonly<{ submitter: FormSubmitter; fields: readonly FormFieldDef[]; bot_challenge?: boolean; create_end_user?: boolean; confirm_email?: boolean; handled?: Readonly<{ field: string; done: readonly string[]; retention_days?: number }> }>;

/** 版の指定のない送信の設問の版 */
export const FORM_DEFAULT_VERSION = 'default';

export const MANAGED_FIELDS = ['form_version', 'form_handled_at'] as const;
export type ManagedField = (typeof MANAGED_FIELDS)[number];

const MANAGED_TYPES = { form_version: 'text', form_handled_at: 'datetime' } as const satisfies Record<ManagedField, FieldDef['type']>;

export const managedFieldOf = (collection: Pick<Collection, 'fields'>, managed: ManagedField): FieldDef | undefined => collection.fields.find((f) => f.managed === managed);

/** 送信者が書けるフィールドの種類か（1つの値の文字、連絡先、選択肢） */
export function isFormInputField(f: FieldDef): boolean {
  if (!isInputField(f) || f.admin_only || f.when) return false;
  if (f.type === 'text' || f.type === 'long_text') return !f.multiple;
  if (f.type === 'email' || f.type === 'phone' || f.type === 'url') return true;
  return f.type === 'select' && !f.derive && !f.fixed_by;
}

/** 送信にボット対策の検証が要るか（匿名の送信を受けるフォームは、false と書いたときだけ要らない） */
export const formBotChallengeOf = (collection: Pick<Collection, 'form'>): boolean => collection.form?.submitter === 'anyone' && collection.form.bot_challenge !== false;

/** 未確認のエンドユーザーを作るフォームの、人を入れるフィールドとメールアドレスのフィールド */
export type FormLead = Readonly<{ endUser: EndUserField; email: FieldDef }>;

/**
 * 匿名の送信から未確認のエンドユーザーを作るフォームの項目（作らないフォームは null）
 * - 送信者が anyone で、create_end_user が false でなく、ボット対策の検証が要るフォームだけ
 * - エンドユーザーへの参照のフィールドと、送信者が書けるメールアドレスのフィールドが、どちらもちょうど1つのとき
 */
export function formLeadOf(collection: Collection): FormLead | null {
  if (!formBotChallengeOf(collection) || collection.form?.create_end_user === false) return null;
  const endUsers = endUserFieldsOf(collection);
  const email = formEmailFieldOf(collection);
  return endUsers.length === 1 && email ? { endUser: endUsers[0]!, email } : null;
}

/** 送信者が書くメールアドレスの欄（フォームの欄のメールアドレスの項目が1つのときだけ） */
export function formEmailFieldOf(collection: Collection): FieldDef | null {
  const keys = formFieldKeysOf(collection);
  const emails = collection.fields.filter((f) => f.type === 'email' && keys.includes(f.key));
  return emails.length === 1 ? emails[0]! : null;
}

/** 送信者が書けるフィールドの key */
export const formFieldKeysOf = (collection: Pick<Collection, 'form'>): string[] => (collection.form?.fields ?? []).map((f) => f.key);

/** ID トークンの本人の送信を受けるフォームで、本人を入れるフィールド（ほかは null） */
export const formOwnerOf = (collection: Collection): EndUserField | null => (collection.form?.submitter === 'end_user' ? (endUserFieldsOf(collection)[0] ?? null) : null);

/**
 * 仕組みが決める値（previous は保存済みの値で作成は空、now は ISO 8601）
 * - 設問の版は保存済みのまま（書くのは受付と一括の取り込みだけ）。対応日時は対応済みになった保存の時刻で、対応済みでなくなれば空
 */
export function managedValues(collection: Collection, previous: Readonly<Record<string, unknown>>, next: Readonly<Record<string, unknown>>, now: string): Record<string, unknown> {
  const version = managedFieldOf(collection, 'form_version');
  const handledAt = managedFieldOf(collection, 'form_handled_at');
  const handled = collection.form?.handled;
  const isDone = (values: Readonly<Record<string, unknown>>) => handled !== undefined && handled.done.includes(String(values[handled.field] ?? ''));
  return {
    ...(version && { [version.key]: previous[version.key] ?? null }),
    ...(handledAt && { [handledAt.key]: !isDone(next) ? null : isDone(previous) ? (previous[handledAt.key] ?? now) : now }),
  };
}

const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

/** まとまりの中のフィールド（path は key をドットで連結） */
const nestedFields = (fields: readonly FieldDef[], path = ''): { path: string; field: FieldDef }[] =>
  fields.flatMap((f) => (f.type === 'object' ? f.fields.flatMap((c) => [{ path: `${path}${f.key}.${c.key}`, field: c }, ...nestedFields([c], `${path}${f.key}.`)]) : []));

/** 印 managed の誤り（最上位だけ、印ごとに種類が決まり1つだけ、対応するフォームの宣言が要る） */
function managedProblems(collection: Collection): string[] {
  const { form } = collection;
  const at = collection.slug;
  const nested = nestedFields(collection.fields).flatMap(({ path, field }) => (field.managed ? [text('form_managed_nested', { collection: at, field: path })] : []));
  const declared = { form_version: form?.submitter === 'end_user', form_handled_at: form?.handled !== undefined };
  const top = collection.fields.flatMap((f) => {
    if (!f.managed) return [];
    const plain = f.type === MANAGED_TYPES[f.managed] && !('multiple' in f && f.multiple) && !f.required && !f.when && !f.computed && !f.pending_until;
    return [
      ...(plain ? [] : [text('form_managed_shape', { collection: at, field: f.key, managed: f.managed, type: MANAGED_TYPES[f.managed] })]),
      ...(declared[f.managed] ? [] : [text('form_managed_undeclared', { collection: at, field: f.key, managed: f.managed })]),
      ...(managedFieldOf(collection, f.managed) === f ? [] : [text('form_managed_duplicate', { collection: at, field: f.key, managed: f.managed })]),
    ];
  });
  return [...nested, ...top];
}

function handledProblems(collection: Collection, handled: NonNullable<FormDef['handled']>): string[] {
  const at = { collection: collection.slug, field: handled.field };
  const f = collection.fields.find((g) => g.key === handled.field);
  if (f?.type !== 'select' || f.multiple || !isInputField(f)) return [text('form_handled_field', at)];
  const done = handled.done.every((v) => f.options.some((o) => o.value === v)) && !handled.done.includes(initialValueOf(collection, f.key));
  return [
    ...(done ? [] : [text('form_handled_done', at)]),
    ...(managedFieldOf(collection, 'form_handled_at') ? [] : [text('form_handled_at_missing', at)]),
    ...(formFieldKeysOf(collection).includes(f.key) ? [text('form_handled_writable', at)] : []),
  ];
}

function fieldProblems(collection: Collection, form: FormDef): string[] {
  const keys = formFieldKeysOf(collection);
  return form.fields.flatMap((d, i) => {
    const at = { collection: collection.slug, field: d.key };
    const f = collection.fields.find((g) => g.key === d.key);
    if (!f || !isFormInputField(f)) return [text('form_field_unsupported', at)];
    const on = d.required_when && collection.fields.find((g) => g.key === d.required_when!.key);
    const conditional = !d.required_when || (on?.type === 'select' && d.required_when.key !== d.key && keys.includes(d.required_when.key) && d.required_when.in.every((v) => on.options.some((o) => o.value === v)));
    const hosts = [...(d.hosts?.exact ?? []), ...(d.hosts?.subdomains_of ?? [])];
    const hosted = !d.hosts || (f.type === 'url' && (d.hosts.site === true || hosts.length > 0) && hosts.every((h) => HOST.test(h)));
    return [
      ...(keys.indexOf(d.key) === i ? [] : [text('form_field_duplicate', at)]),
      ...(conditional ? [] : [text('form_required_when', at)]),
      ...(hosted ? [] : [text('form_hosts', at)]),
    ];
  });
}

/** フォームの宣言の誤り */
export function formProblems(collection: Collection): string[] {
  const { form } = collection;
  if (!form) return managedProblems(collection);
  const at = { collection: collection.slug };
  const keys = formFieldKeysOf(collection);
  const decided = (f: FieldDef) => !isInputField(f) || f.key === form.handled?.field || f.key === formOwnerOf(collection)?.key;
  const delivered = [...collection.fields, ...nestedFields(collection.fields).map((n) => n.field)].filter((f) => f.audience === 'public' || f.audience === 'entitled');
  return [
    ...(collection.private === true && isListCollection(collection) ? [] : [text('form_private_list_only', at)]),
    ...(collection.self_ops?.length ? [text('form_with_self_ops', at)] : []),
    ...delivered.map((f) => text('form_delivered_field', { ...at, field: f.key })),
    ...(form.submitter === 'end_user' && form.bot_challenge !== undefined ? [text('form_bot_challenge_end_user', at)] : []),
    ...(form.submitter === 'end_user' && form.create_end_user !== undefined ? [text('form_create_end_user_end_user', at)] : []),
    ...(form.submitter === 'end_user' && form.confirm_email !== undefined ? [text('form_confirm_email_end_user', at)] : []),
    ...(form.submitter === 'end_user' && collection.fields.filter((f) => f.type === END_USER_FIELD_TYPE).length !== 1 ? [text('form_one_end_user', at)] : []),
    ...collection.fields.filter((f) => f.required === 'save' && !keys.includes(f.key) && !decided(f)).map((f) => text('form_required_missing', { ...at, field: f.key })),
    ...fieldProblems(collection, form),
    ...(form.handled ? handledProblems(collection, form.handled) : []),
    ...managedProblems(collection),
  ];
}
