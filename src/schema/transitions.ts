/* 遷移の表: コアの表の状態の列（contract の states/）とレコードの選択と状態の項目（integrity.ts の Transition）で共通の形と判定
   from: 移る前の値の一覧。null は作成で、作成で置ける値は from に null を含む遷移の to だけ（初期値 initial はその中の既定）
   レコードの項目は、移せる者 by と凍結の後の遷移 after_freeze を足す */

/** 1つの遷移（from の null は作成） */
export type StateTransition<S extends string = string> = Readonly<{ from: readonly (S | null)[]; to: S }>;

/** 表の中で from から to へ移る遷移 */
export const transitionsBetween = <T extends StateTransition>(transitions: readonly T[], from: string | null, to: string): T[] => transitions.filter((t) => t.to === to && (t.from as readonly (string | null)[]).includes(from));

/** from から to へ移れるか（同じ値は移動ではないので可。admits は遷移ごとの追加の条件） */
export const transitionListed = <T extends StateTransition>(transitions: readonly T[], from: string | null, to: string, admits: (t: T) => boolean = () => true): boolean =>
  from === to || transitionsBetween(transitions, from, to).some(admits);

/** 作成で置ける値 */
export const createdStates = <S extends string>(transitions: readonly StateTransition<S>[]): S[] => transitions.filter((t) => t.from.includes(null)).map((t) => t.to);

type StoredField = Readonly<{ type?: unknown; initial?: unknown; options?: readonly Readonly<{ value?: unknown }>[]; transitions?: readonly StateTransition[] }>;

/** 作成の遷移のない旧い版の項目に、初期値（なしは先頭の選択肢）への作成の遷移を先頭に足す（読み込みの正規化。足すものがなければ同じ値） */
function withCreateTransition<F extends StoredField>(field: F): F {
  if ((field.type !== 'select' && field.type !== 'status') || !Array.isArray(field.transitions)) return field;
  const initial = typeof field.initial === 'string' ? field.initial : field.options?.[0]?.value;
  if (typeof initial !== 'string' || createdStates(field.transitions).includes(initial)) return field;
  return { ...field, transitions: [{ from: [null], to: initial }, ...field.transitions] };
}

/** 保存した版の遷移の定義を今の形に（作成の遷移が初期値へ移らない項目に作成の遷移を足す。読めない値はそのまま返す） */
export function withCreateTransitions<T>(input: T): T {
  if (typeof input !== 'object' || input === null || !Array.isArray((input as { collections?: unknown }).collections)) return input;
  const collections = (input as unknown as { collections: unknown[] }).collections;
  let changed = false;
  const next = collections.map((c) => {
    if (typeof c !== 'object' || c === null || !Array.isArray((c as { fields?: unknown }).fields)) return c;
    const fields = (c as { fields: StoredField[] }).fields.map((f) => (typeof f === 'object' && f !== null ? withCreateTransition(f) : f));
    if (fields.every((f, i) => f === (c as { fields: StoredField[] }).fields[i])) return c;
    changed = true;
    return { ...c, fields };
  });
  return changed ? ({ ...input, collections: next } as T) : input;
}
