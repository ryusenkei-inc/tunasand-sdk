import { Validator } from '@cfworker/json-schema';

/* 文書の部品と応答の形の検査（@cfworker/json-schema）。形は scripts/generate-shapes.ts が src/gen/<文書>/shapes.gen.ts に生成する
   - 部品の形は文書の部品の名前と JSON Schema、応答の形は名前のない JSON Schema。refs は参照する部品の形（循環の参照のため関数で渡す）
   - 検査器は初めて検査するときに、参照の閉包の部品から組む
   - format は 2020-12 の既定と同じく注記として扱い、検査しない */

/** 値が T か */
export type Guard<T> = (value: unknown) => value is T;

/** 値の形（is は文書の生成の型 T の値か） */
export type Shape<T> = Readonly<{ name: string | null; schema: object; refs: () => readonly Shape<unknown>[]; is: Guard<T> }>;

/** 参照の閉包の部品（自身を含む。名前 → JSON Schema） */
export function componentsOf(root: Shape<unknown>): Record<string, object> {
  const found = new Map<string, object>();
  const pending = [root];
  for (let shape = pending.pop(); shape; shape = pending.pop()) {
    if (shape.name !== null) {
      if (found.has(shape.name)) continue;
      found.set(shape.name, shape.schema);
    }
    pending.push(...shape.refs());
  }
  return Object.fromEntries(found);
}

/** format を除いた複製（検査器は部品に解いた参照を書き込むので、生成の値を複製して渡す） */
const withoutFormats = (schema: object): unknown => JSON.parse(JSON.stringify(schema), (key, value: unknown) => (key === 'format' && typeof value === 'string' ? undefined : value));

export function shapeOf<T>(name: string | null, schema: object, refs: () => readonly Shape<unknown>[]): Shape<T> {
  let validator: Validator | null = null;
  const self: Shape<T> = {
    name,
    schema,
    refs,
    is: (value: unknown): value is T => {
      validator ??= new Validator(
        { ...(name === null ? schema : { $ref: `#/components/schemas/${name}` }), components: { schemas: withoutFormats(componentsOf(self)) } },
        '2020-12',
        true,
      );
      return validator.validate(value).valid;
    },
  };
  return self;
}

/** 形に合う値（合わなければ例外 error） */
export function shapedOf<T>(shape: Shape<T> | Guard<T>, value: unknown, error: () => Error): T {
  const is = typeof shape === 'function' ? shape : shape.is;
  if (is(value)) return value;
  throw error();
}
