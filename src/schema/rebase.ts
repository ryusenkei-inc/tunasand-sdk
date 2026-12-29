import type { CollectionSchema } from './collection.ts';

/* 申請の基準の版からの差分の適用（承認した保存の申請を、申請の後に進んだ版へ当てる）
   差分の単位: コレクション（id ごと）、コレクションの並び、コレクションのほかの最上位の値（key ごと）
   - 申請が変えた単位が、基準の版から今の版までに変わっていれば、当てずに conflict（target はコレクションの id か `order` か最上位の key）
   - 申請が変えていない単位は今の版の値を残す（申請の後の別の保存を戻さない）
   - 今の版で適用する（prefer が proposed）: 変わった単位も申請の値で置き換え、conflict にしない（承認できる人が確認した後だけ） */

type Json = Readonly<Record<string, unknown>>;
type Item = Readonly<{ id?: unknown }>;

/** 値の比較の形（オブジェクトの key の順をそろえる） */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Json).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v));

const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

const collectionsOf = (schema: Json): readonly Item[] => (Array.isArray(schema.collections) ? (schema.collections as Item[]) : []);
const idOf = (c: Item): string | null => (typeof c.id === 'string' ? c.id : null);
const byId = (items: readonly Item[]) => new Map(items.flatMap((c) => (idOf(c) === null ? [] : [[idOf(c)!, c] as const])));
const orderOf = (items: readonly Item[], kept: ReadonlySet<string>) => items.flatMap((c) => (idOf(c) !== null && kept.has(idOf(c)!) ? [idOf(c)!] : []));

/** 申請の後に変わった単位の扱い（stop は conflict、proposed は申請の値で置き換える） */
export type RebasePreference = 'stop' | 'proposed';

/** 差分を当てた定義、当てられなければ conflict と対象 */
export type RebasedSchema = Readonly<{ ok: true; schema: Json }> | Readonly<{ ok: false; target: string }>;

/**
 * 基準の版 base から申請 proposed への差分を、今の版 current に当てる
 * - id のないコレクションは申請が足したものとして末尾に足す
 */
export function rebasedSchema(base: CollectionSchema, proposed: Json, current: CollectionSchema, prefer: RebasePreference = 'stop'): RebasedSchema {
  const stops = prefer === 'stop';
  const [b, p, c] = [byId(base.collections), byId(collectionsOf(proposed)), byId(current.collections)];
  const touched = [...new Set([...b.keys(), ...p.keys()])].filter((id) => !same(b.get(id), p.get(id)));
  const moved = touched.find((id) => !same(b.get(id), c.get(id)));
  if (moved && stops) return { ok: false, target: moved };

  const common = new Set([...b.keys()].filter((id) => p.has(id) && c.has(id)));
  const [baseOrder, proposedOrder, currentOrder] = [orderOf(base.collections, common), orderOf(collectionsOf(proposed), common), orderOf(current.collections, common)];
  const reordered = !same(baseOrder, proposedOrder);
  if (stops && reordered && !same(baseOrder, currentOrder) && !same(proposedOrder, currentOrder)) return { ok: false, target: 'order' };

  const changed = new Set(touched);
  const take = (id: string): Item | null => (changed.has(id) ? (p.get(id) ?? null) : (c.get(id) ?? null));
  const currentIds = current.collections.map((x) => x.id);
  // 今の版で適用するときは、申請が変えた後に消されたコレクションも申請の値で戻す
  const added = collectionsOf(proposed).filter((x) => idOf(x) === null || (!c.has(idOf(x)!) && (!b.has(idOf(x)!) || (!stops && changed.has(idOf(x)!)))));
  const ordered = reordered ? [...orderOf(collectionsOf(proposed), common), ...currentIds.filter((id) => !common.has(id))] : currentIds;
  const collections = [...ordered.flatMap((id) => take(id) ?? []), ...added];

  const rest: Record<string, unknown> = { ...current };
  const keys = new Set([...Object.keys(base), ...Object.keys(proposed)].filter((k) => k !== 'collections'));
  for (const key of keys) {
    const from = (base as Json)[key];
    if (same(from, proposed[key])) continue;
    if (stops && !same(from, (current as Json)[key])) return { ok: false, target: key };
    if (proposed[key] === undefined) delete rest[key];
    else rest[key] = proposed[key];
  }
  return { ok: true, schema: { ...rest, collections } };
}
