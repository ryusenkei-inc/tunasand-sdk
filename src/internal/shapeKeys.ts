import { isRecord } from './guards.ts';
import { type Shape, componentsOf } from './shape.ts';

/* 項目の名前の、コードの形（camelCase）と線の上の形（snake_case）の変換。行き先の形の宣言に従う
   - 名前を変えるのは、形の properties が宣言する項目だけ（snake_case にして同じになる宣言の名前にする）
   - マップ（additionalProperties、propertyNames）のキーと、形が宣言しない値の中は変えない
   - $ref は形の参照の閉包の部品で解き、allOf、anyOf、oneOf は枝を合わせて読む */

const REF = '#/components/schemas/';

const snakeKeyOf = (key: string): string => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** 位置の形（$ref の先と合成の枝を含む） */
function branchesOf(schema: unknown, components: Readonly<Record<string, object>>, seen = new Set<unknown>()): Readonly<Record<string, unknown>>[] {
  if (!isRecord(schema) || seen.has(schema)) return [];
  seen.add(schema);
  const target = typeof schema.$ref === 'string' && schema.$ref.startsWith(REF) ? components[schema.$ref.slice(REF.length)] : undefined;
  const parts = [target, ...['allOf', 'anyOf', 'oneOf'].flatMap((k) => schema[k])];
  return [schema, ...parts.flatMap((p) => branchesOf(p, components, seen))];
}

const itemOf = (schema: Readonly<Record<string, unknown>>, index: number): unknown =>
  Array.isArray(schema.prefixItems) && index < schema.prefixItems.length ? schema.prefixItems[index] : schema.items;

/** 項目 key の宣言（名前と形。宣言がなければ空） */
const declaredOf = (schema: Readonly<Record<string, unknown>>, key: string): [string, unknown][] =>
  isRecord(schema.properties) ? Object.entries(schema.properties).filter(([name]) => snakeKeyOf(name) === snakeKeyOf(key)) : [];

function renamed(value: unknown, at: readonly unknown[], components: Readonly<Record<string, object>>): unknown {
  const schemas = at.flatMap((s) => branchesOf(s, components));
  if (Array.isArray(value)) return value.map((v, i) => renamed(v, schemas.map((s) => itemOf(s, i)), components));
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => {
      const declared = schemas.flatMap((s) => declaredOf(s, key));
      const [first] = declared;
      return first ? [first[0], renamed(v, declared.map(([, s]) => s), components)] : [key, renamed(v, schemas.map((s) => s.additionalProperties), components)];
    }),
  );
}

/** 値の項目の名前を、形が宣言する項目の名前にした値（コードの形の部品ならコードの形に、線の上の要求の形なら線の上の形に） */
export const shapeKeysOf = (shape: Shape<unknown>, value: unknown): unknown => renamed(value, [shape.schema], componentsOf(shape));
