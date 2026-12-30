import { isRecord } from './guards.ts';
import { isSelfField } from './selfOps.ts';
import { audienceOf, AUDIENCES, declaresAudience, innerAudienceOf, withoutAudience, narrower, type Audience, type CollectionSchema, type Collection, type FieldDef, type ResolvedSchema } from './collection.ts';

/* 項目の見える範囲の読み替えとレジストリ（#683、見える範囲）
   読み替え: collection.ts の audienceOf（項目ごと、唯一の関数）。保存の形には書き戻さず、実行の側が使う解決済みの定義 resolvedSchema を作るだけ
   保存の入力: 足す・変える最上位の項目に audience の明示を求める（schema.ts の validateSchemaForSave）
   実際の見える範囲（レジストリと広げる判定）: 非公開のコレクションの項目は none より広くならない、まとまりの中は外側より広くならない
   広げる: 見える範囲を狭い順の前へ移すこと（none → self → entitled → public）。レジストリに記録し、変更の一覧の確認に出す（changes.ts） */

/** a が b より広いか */
const isWider = (a: Audience, b: Audience): boolean => AUDIENCES.indexOf(a) < AUDIENCES.indexOf(b);

/** 機密の見える範囲（本人とスタッフ）: レジストリに載った key は種類を替えて使い直せない */
const isConfidential = (a: Audience): boolean => a === 'self' || a === 'none';

/** レジストリの1件（コレクションの id × 項目の path、path はまとまりの中を `.` で連結、audience は記録の時点の見える範囲、fieldType は記録の時点の種類） */
export type AudienceHistoryEntry = Readonly<{ collection: string; path: string; fieldType: string; audience: Audience }>;

/** まとまりの中の項目の読み替え（不正は none、宣言がなければ宣言なしのまま、形の分からない値はそのまま） */
function resolvedInner(f: FieldDef): FieldDef {
  if (!isRecord(f)) return f;
  const fields = f.type === 'object' && Array.isArray(f.fields) ? { fields: f.fields.map(resolvedInner) } : {};
  return { ...withoutAudience(f), ...(declaresAudience(f) && { audience: innerAudienceOf(f, 'public') }), ...fields } as FieldDef;
}

/** コレクションの最上位の項目に見える範囲を書いたコレクション（アンケートの形の宣言のないエンドユーザーへの参照のフィールドは本人の印: 設問を本人と読むのと揃える） */
function resolvedCollection(collection: Collection): Collection {
  return {
    ...collection,
    fields: collection.fields.map((f) => {
      const self = f.type === 'end_user' && f.self === undefined && isSelfField(f, collection) ? { self: true } : {};
      return { ...resolvedInner(f), audience: audienceOf(f, collection), ...self } as FieldDef;
    }),
  };
}

/**
 * 読み替えた定義（最上位の項目は見える範囲を必ず持つ）
 * - 実行の側（配信、判定、管理の API）と保存の検査が使う。保存の形と GET の応答は読み込んだ値のまま
 */
export const resolvedSchema = (schema: CollectionSchema): ResolvedSchema => ({ ...schema, collections: schema.collections.map(resolvedCollection) }) as ResolvedSchema;

/** コレクションのすべての項目の実際の見える範囲（path → 見える範囲と種類、非公開のコレクションは none より広くならず、まとまりの中は外側より広くならない） */
function audiencesOf(collection: Collection): Map<string, Readonly<{ audience: Audience; fieldType: string }>> {
  const out = new Map<string, Readonly<{ audience: Audience; fieldType: string }>>();
  const walk = (fields: readonly FieldDef[], prefix: string, audienceIn: (f: FieldDef) => Audience) => {
    for (const f of fields) {
      const audience = audienceIn(f);
      out.set(prefix + f.key, { audience, fieldType: f.type });
      if (f.type === 'object') walk(f.fields, `${prefix}${f.key}.`, (c) => innerAudienceOf(c, audience));
    }
  };
  walk(collection.fields, '', (f) => narrower(audienceOf(f, collection), collection.private ? 'none' : 'public'));
  return out;
}

/** レジストリの最も狭い見える範囲（コレクションの id × path、なければ null） */
const recordedAudience = (registry: readonly AudienceHistoryEntry[], collection: string, path: string): Audience | null =>
  registry.filter((e) => e.collection === collection && e.path === path).reduce<Audience | null>((a, e) => (a === null ? e.audience : narrower(a, e.audience)), null);

/** レジストリの最後の種類（コレクションの id × path、機密だった記録だけ、なければ null） */
const confidentialCollectionOf = (registry: readonly AudienceHistoryEntry[], collection: string, path: string): string | null =>
  registry.filter((e) => e.collection === collection && e.path === path && isConfidential(e.audience)).at(-1)?.fieldType ?? null;

/**
 * 保存でレジストリに足す記録（公開でない項目のうち、レジストリにない・レジストリより狭い・機密で種類が替わった項目）
 * - 広げた記録は保存の側が変更の一覧の audience-widened から足す
 */
export function audienceAdditions(schema: CollectionSchema, registry: readonly AudienceHistoryEntry[]): AudienceHistoryEntry[] {
  return schema.collections.flatMap((t) => {
    return [...audiencesOf(t)].flatMap(([path, { audience, fieldType }]) => {
      if (audience === 'public') return [];
      const recorded = recordedAudience(registry, t.id, path);
      const kind = confidentialCollectionOf(registry, t.id, path);
      const changedKind = isConfidential(audience) && kind !== null && kind !== fieldType;
      return recorded === null || isWider(recorded, audience) || changedKind ? [{ collection: t.id, path, fieldType, audience }] : [];
    });
  });
}

/** 広げた項目（from は保存済みの見える範囲か、作り直した key のレジストリの最も狭い見える範囲） */
export type AudienceWidening = AudienceHistoryEntry & Readonly<{ from: Audience }>;

/** 機密だった key を別の種類で作り直した項目（previousType はレジストリの種類） */
export type ConfidentialReuse = Readonly<{ collection: string; path: string; previousType: string }>;

/**
 * 保存済みの定義 prev から next への見える範囲の変更（どちらも読み込んだ形、読み替えは audienceOf）
 * - 保存済みの項目は保存済みの見える範囲と、追加の項目（作り直した key とコレクション）はレジストリと比べる
 */
export function audienceFindings(prev: CollectionSchema, next: CollectionSchema, registry: readonly AudienceHistoryEntry[]): { widened: AudienceWidening[]; reused: ConfidentialReuse[] } {
  const widened: AudienceWidening[] = [];
  const reused: ConfidentialReuse[] = [];
  for (const n of next.collections) {
    const p = prev.collections.find((collection) => collection.id === n.id);
    const before = p ? audiencesOf(p) : new Map<string, Readonly<{ audience: Audience; fieldType: string }>>();
    for (const [path, { audience, fieldType }] of audiencesOf(n)) {
      const saved = before.get(path);
      const strictest = saved ? saved.audience : recordedAudience(registry, n.id, path);
      const previousType = saved ? null : confidentialCollectionOf(registry, n.id, path);
      if (previousType !== null && previousType !== fieldType) reused.push({ collection: n.id, path, previousType });
      if (strictest !== null && isWider(audience, strictest)) widened.push({ collection: n.id, path, fieldType, audience, from: strictest });
    }
  }
  return { widened, reused };
}
