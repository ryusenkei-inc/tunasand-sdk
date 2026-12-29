import { z } from 'zod';
import { CORE_COMPONENTS, coreComponentOf } from './library.ts';

/* 本文の画像とファイルの参照の位置: 画像とファイルのブロックの file と、核のコンポーネントの props のファイルの位置
   部品の位置は props の検査（library.ts）から読むため、位置の定義を別に持たない。導入先が宣言した部品の props は参照を持たない */

type Path = readonly string[];

/** 配列の要素を表すパスの段 */
const EACH = '*';

const SENTINEL = z.unknown();

/** 検査の中で media の zod がある位置 */
function mediaPaths(schema: z.core.$ZodType, at: Path = []): Path[] {
  if (schema === SENTINEL) return [at];
  if (schema instanceof z.ZodObject) return Object.entries(schema.shape as Readonly<Record<string, z.core.$ZodType>>).flatMap(([key, inner]) => mediaPaths(inner, [...at, key]));
  if (schema instanceof z.ZodArray) return mediaPaths(schema.element, [...at, EACH]);
  if (schema instanceof z.ZodOptional) return mediaPaths(schema.unwrap(), at);
  if (schema instanceof z.ZodUnion) return schema.options.flatMap((o) => mediaPaths(o, at));
  return [];
}

const COMPONENT_PATHS: ReadonlyMap<string, readonly Path[]> = new Map(CORE_COMPONENTS.map((c) => [c.name, [...new Map(mediaPaths(c.props(SENTINEL)).map((p) => [p.join('.'), p])).values()]]));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function mapAt(value: unknown, path: Path, map: (media: unknown) => unknown): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return map(value);
  if (head === EACH) return Array.isArray(value) ? value.map((v) => mapAt(v, rest, map)) : value;
  return isRecord(value) && Object.hasOwn(value, head) ? { ...value, [head]: mapAt(value[head], rest, map) } : value;
}

/** 本文の画像とファイルの参照を置き換えた値（形の合わないブロックはそのまま） */
export function mapBodyMedia(body: unknown, map: (media: unknown) => unknown): unknown {
  if (!Array.isArray(body)) return body;
  return body.map((block) => {
    if (!isRecord(block)) return block;
    if (block.type === 'image' || block.type === 'file') return mapAt(block, ['file'], map);
    if (block.type !== 'component' || typeof block.name !== 'string' || coreComponentOf(block.name)?.inline) return block;
    return (COMPONENT_PATHS.get(block.name) ?? []).reduce<unknown>((b, path) => mapAt(b, ['props', ...path], map), block);
  });
}
